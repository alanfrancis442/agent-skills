---
name: webgpu-particle-effects
description: Standalone guide for Three.js WebGPURenderer, TSL compute shaders, and high-count GPU particle effects. Includes WebGPU setup, TSL syntax, WGSL/GLSL dual-backend shaders, compute pitfalls, RenderPipeline post-processing, WebGL-to-WebGPU migration, performance budgets, shadow maps, and velocity motion blur. Use when building curl-noise particles, porting GPUComputationRenderer demos, writing TSL node materials, or fixing WebGPU performance.
---

# WebGPU Particle Effects (Standalone)

Complete guide: **WebGPU + TSL foundations** → **GPU particle pipeline** → **performance**. No other skill required.

## Skill map

| Topic | File |
|-------|------|
| TSL cheatsheet (types, ops, materials) | [tsl-reference.md](tsl-reference.md) |
| Compute shaders + gotchas | [tsl-compute.md](tsl-compute.md) |
| wgslFn / glslFn dual backend | [tsl-wgsl.md](tsl-wgsl.md) |
| RenderPipeline + motion blur | [tsl-post-processing.md](tsl-post-processing.md) |
| WebGL→WebGPU port table | [reference.md](reference.md) |
| Copy-paste examples | [examples.md](examples.md) |
| Starter templates | [templates/webgpu-project.js](templates/webgpu-project.js), [templates/compute-shader.js](templates/compute-shader.js) |

---

# Part 1 — WebGPU + TSL foundations

## Quick start

```javascript
import * as THREE from 'three/webgpu'
import { color, float, time } from 'three/tsl'

const renderer = new THREE.WebGPURenderer({ antialias: false })
await renderer.init() // REQUIRED before compute or RenderPipeline

const material = new THREE.MeshStandardNodeMaterial()
material.colorNode = color(0xff0000).mul(time.sin().mul(0.5).add(0.5))
```

**Import rule:** always `three/webgpu` + `three/tsl` — not `three` alone.

## WebGPURenderer lifecycle

```javascript
// 1. Create renderer with canvas
const renderer = new THREE.WebGPURenderer({ canvas, antialias: false })
await renderer.init()

// 2. Size after init (or via ResizeObserver)
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.setSize(w, h)

// 3. Compute (particles)
await renderer.computeAsync(initCompute)  // once
renderer.compute(updateCompute)           // each frame

// 4. Render — either direct OR RenderPipeline, not both
renderer.render(scene, camera)          // simple
// OR
pipeline.render()                       // post-processing
```

**WebGL fallback:** if WebGPU unavailable, renderer uses WebGL2 backend. Always provide GLSL paths for native shader code ([tsl-wgsl.md](tsl-wgsl.md)).

**Canvas HMR:** replace `<canvas>` on remount — a stuck GPU context breaks fallback init.

## TSL core patterns

### Method chaining (not GLSL operators)

```javascript
// sin(time * 2.0 + offset) * 0.5 + 0.5
time.mul(2.0).add(offset).sin().mul(0.5).add(0.5)
```

### Node materials

Replace standard material props with TSL nodes:

```javascript
material.colorNode = texture(map)
material.roughnessNode = float(0.5)
material.positionNode = displaced   // vertex displacement
material.scaleNode = particleScale  // sprites / instancing
```

Particle-relevant materials: `SpriteNodeMaterial`, `PointsNodeMaterial`.

### Fn() — reusable shader logic

```javascript
const fresnel = Fn(([power = 2.0]) => {
  const nDotV = normalWorld.dot(viewDir).saturate()
  return float(1.0).sub(nDotV).pow(power)
})
material.emissiveNode = fresnel(3.0)
```

### Control flow

```javascript
import { If, select, Loop } from 'three/tsl'

If(life.lessThan(0), () => { /* respawn */ }).Else(() => { /* integrate */ })
const v = select(cond, a, b)  // ternary — use in compute for scalars
```

### Uniforms

```javascript
import { uniform, frameGroup } from 'three/tsl'

const speed = uniform(0.42)                        // static
const simTime = uniform(0).setGroup(frameGroup)      // per-frame compute
simTime.value = elapsed  // update from JS before compute()
```

## RenderPipeline (post-processing)

```javascript
import { pass } from 'three/tsl'

const pipeline = new THREE.RenderPipeline(renderer)
const scenePass = pass(scene, camera)
pipeline.outputNode = scenePass.getTextureNode('output')
pipeline.render()  // replaces renderer.render()
```

Details + motion blur MRT: [tsl-post-processing.md](tsl-post-processing.md).

---

# Part 2 — GPU particle effects

## Golden rules

1. **Profile at low count first** — 4k–16k particles, then scale to 262k.
2. **Assume WebGL fallback** — dual `wgslFn` + `glslFn` for native noise.
3. **One fresh canvas per mount** — HMR stuck context → `getSupportedExtensions` on null.
4. **Init order** — `await renderer.init()` → Resizer → scene → post → loop.
5. **Drive sim time from JS** — `frameGroup` uniforms, not TSL `time` / `deltaTime`.
6. **Layer expensive effects last** — shadows, blur, max count one at a time.

## WebGL → WebGPU port map

| WebGL reference | WebGPU / TSL |
|---------------|--------------|
| `GPUComputationRenderer` + texture | `instancedArray` + `renderer.compute()` |
| `Points` + GLSL | `Sprite` + `SpriteNodeMaterial` |
| `uTime` / `uDeltaFrames` | JS uniforms on `frameGroup` |
| `EffectComposer` | `RenderPipeline` + TSL passes |
| Cast + receive one material | Dual sprites: shadow layer + beauty |
| Prev/curr textures | `prevPositionBuffer` + copy compute |
| GLSL `#include` noise | Dual `wgslFn` + `glslFn` |

Full table: [reference.md](reference.md).

## Build order checklist

```
- [ ] 1. Scaffold renderer + loop (templates/webgpu-project.js)
- [ ] 2. Compute sim only (low COUNT) — templates/compute-shader.js
- [ ] 3. Unlit sprites visualize positions
- [ ] 4. Beauty shading (disc clip, fake sphere lighting)
- [ ] 5. Shadow map + dual-sprite cast/receive
- [ ] 6. Velocity MRT + motion blur
- [ ] 7. Overlays + velocity max-blend
- [ ] 8. Interaction + scale particle count
```

## Compute particle template

```javascript
import { Fn, frameGroup, instancedArray, instanceIndex, uniform } from 'three/tsl'

const COUNT = 16_384
this.positionBuffer = instancedArray(COUNT, 'vec3')
this.prevPositionBuffer = instancedArray(COUNT, 'vec3')

this.uniforms = {
  simTime: uniform(0).setGroup(frameGroup),
  deltaFrames: uniform(1).setGroup(frameGroup),
}

this.computeCopyPrev = Fn(() => {
  this.prevPositionBuffer.element(instanceIndex)
    .assign(this.positionBuffer.element(instanceIndex))
})().compute(COUNT)

this.computeUpdate = Fn(() => {
  // curl advection using u.simTime, u.deltaFrames
})().compute(COUNT)

await renderer.computeAsync(this.computeInit)
// each frame:
this.uniforms.simTime.value = elapsed
this.uniforms.deltaFrames.value = Math.min(delta * 60, 4)
renderer.compute(this.computeCopyPrev)
renderer.compute(this.computeUpdate)
```

Compute gotchas: [tsl-compute.md](tsl-compute.md).

## Noise / curl

Do **not** port complex reference GLSL as pure TSL nodes — use dual native backend ([tsl-wgsl.md](tsl-wgsl.md)). Never ship `wgslFn` alone.

## Shadows

1. `DirectionalLight` + `PCFShadowMap` (Three uses Vogel disk + IGN internally)
2. Shadow-only sprite on separate layer — no `shadow()` in caster shader
3. Beauty sprite samples `shadow(light)` + fake sphere lighting
4. Tune softness with `light.shadow.radius`

## Motion blur + overlays

1. Write NDC velocity to MRT from prev/curr positions
2. Scene pass: `mrt({ output, velocity })` with **max blend** on velocity
3. `motionBlur(beauty, velocity, samples)` in RenderPipeline

Disable blur during sim iteration.

## Performance budget

| Symptom | Mitigation |
|---------|------------|
| Slow compile / first frame | Start 4k–16k count |
| Low FPS | Reduce count; disable blur; shadow map 512 in dev |
| Janky after tab switch | Cap `deltaFrames` with `Math.min(delta * 60, 4)` |
| HMR crash | Replace canvas on mount |
| Compute ignores slow-mo | JS `simTime` on `frameGroup` |
| WGSL crash on some devices | Add `glslFn` path |
| Blur gone under lines | Velocity max blend |

Cap DPR at 2. Production ceiling (dev-test): 262k particles, 1024 shadow map, 16 blur samples.

## Anti-patterns

- 262k particles before sim matches reference
- Custom Vogel/PCF — use `PCFShadowMap` + `shadow.radius`
- One sprite casts shadow and calls `shadow()`
- `wgslFn`-only on WebGPURenderer
- `Resizer` before `await renderer.init()`
- `renderer.render()` alongside active `RenderPipeline`

## External resources

- [Three.js TSL Wiki](https://github.com/mrdoob/three.js/wiki/Three.js-Shading-Language)
- [three-particles reference](https://github.com/cullenwebber/three-particles)
- [WebGPU examples](https://github.com/mrdoob/three.js/tree/master/examples)
