# WebGPU Particle Effects — Reference

## Dev-test file map

| File | Role |
|------|------|
| `app/components/three/dev-test-canvas/DevTestCanvas.vue` | Canvas HMR fix, Experience lifecycle |
| `app/components/three/scenes/dev-test/DevTestScene.js` | Scene orchestration, time scale, camera rig |
| `app/components/three/scenes/dev-test/smoke-points-particles.js` | Compute sim, sprites, shadows, velocity MRT |
| `app/components/three/scenes/dev-test/curlNoise.js` | Dual `wgslFn` / `glslFn` curl noise |
| `app/components/three/scenes/dev-test/tracery.js` | Overlay markers/lines (velocity ~0) |
| `app/components/three/scenes/dev-test/CameraRig.js` | Pointer-driven camera offset |
| `app/three/core/Experience.js` | Renderer init order, loop, post |
| `app/three/core/PostProcessing.js` | Velocity MRT + motion blur graph |
| `app/three/postprocessing/passes/MotionBlurPass.js` | TSL `motionBlur()` wrapper |

Reference WebGL demo: [cullenwebber/three-particles](https://github.com/cullenwebber/three-particles)

---

## WebGL → WebGPU detailed mapping

### Simulation

| Reference (WebGL) | WebGPU / TSL |
|-------------------|--------------|
| `GPUComputationRenderer` | `WebGPURenderer.compute()` / `computeAsync()` |
| Float texture ping-pong | `instancedArray(count, 'vec3')` storage buffers |
| `uTime` | `uniform(0).setGroup(frameGroup)` updated from JS |
| `uDeltaFrames = min(delta * 60, 4)` | Same, written before compute each frame |
| Fragment sim shader | `Fn(() => { ... })().compute(PARTICLE_COUNT)` |
| `hash` / random respawn | TSL `hash(instanceIndex)` + `fract` |

### Rendering

| Reference | WebGPU / TSL |
|-----------|--------------|
| `THREE.Points` + custom shader | `THREE.Sprite` + `SpriteNodeMaterial` |
| `gl_PointSize` | `material.scaleNode` per instance |
| Point disc discard | TSL `uv` disc test + `.discard()` |
| Instance count | `sprite.count = PARTICLE_COUNT` |
| Position from texture | `positionBuffer.toAttribute()` → `positionNode` |

### Shadows

| Reference | WebGPU / TSL |
|-----------|--------------|
| Custom depth material on points | Shadow-layer `SpriteNodeMaterial` (no `shadow()`) |
| Fragment samples shadow map | Beauty material: `shadow(light)` TSL node |
| `PCFShadowMap` | Same constant; filter is TSL `PCFShadowFilter` (Vogel + IGN) |
| `shadow.radius`, `normalBias` | Same light shadow props |

### Post

| Reference | WebGPU / TSL |
|-----------|--------------|
| Prev/curr position textures | `prevPositionBuffer` + copy compute |
| Velocity in NDC | `currClip.xy/w - prevClip.xy/w` in `mrtNode` |
| `EffectComposer` + MotionBlur pass | `RenderPipeline` + `motionBlur()` TSL |
| Full-screen quad composite | `pass(scene, camera)` + pipeline `outputNode` |

---

## Uniform groups (critical for compute)

| Group | Update cadence | Use for |
|-------|----------------|---------|
| `objectGroup` (default) | Per object / may lag | Static material params |
| `frameGroup` | Every frame | `simTime`, `deltaFrames`, anything compute reads per tick |

```javascript
import { frameGroup, uniform } from 'three/tsl'

simTime: uniform(0).setGroup(frameGroup),
deltaFrames: uniform(1).setGroup(frameGroup),
```

---

## Performance tuning GUI (recommended)

Expose in scene `initGui`:

| Param | Dev start | Production |
|-------|-----------|------------|
| `PARTICLE_COUNT` | 4096–16384 | 262144 |
| `speed`, `dieSpeed`, `curlSize` | match reference | tuned |
| `shadow.mapSize` | 512 | 1024 |
| `shadow.radius` | 4–8 | 12.8 |
| Motion blur `numSamples` | off or 8 | 16 |
| Motion blur `blurAmount` | 0.3 | 0.52 |
| Tracery `spawnInterval` | high (slow spawn) | 0.232 |

---

## Canvas / lifecycle errors

### `Cannot read properties of null (reading 'getSupportedExtensions')`

**Cause:** Canvas already has a WebGPU context; WebGPURenderer fell back to WebGL; `getContext('webgl2')` returned null.

**Fix:**
1. Replace `<canvas>` element on mount before `new Experience()`
2. Dispose previous Experience on remount
3. Create `Resizer` only after `await renderer.init()`
4. Hard refresh once if stuck

### Shader parse / `reading '0'` in GLSL parser

**Cause:** `wgslFn` body compiled on WebGL fallback backend.

**Fix:** Dual `wgslFn` + `glslFn` with `builder.renderer.backend.isWebGPUBackend` branch.

---

## Motion blur data flow

```
Frame N-1 positions (prevPositionBuffer)
        ↓
Frame N: computeCopyPrev → computeUpdate
        ↓
Render beauty sprite → output MRT
Render beauty sprite → velocity MRT (NDC delta)
        ↓
Tracery draws (velocity ~0) — max blend keeps particle velocity
        ↓
motionBlur(output, velocity, samples) → screen
```

---

## Shadow data flow

```
Shadow pass (layer 1 sprites only)
        ↓
Depth texture (directional light shadow map)
        ↓
Beauty pass samples shadow(light) per fragment
        ↓
Fake sphere normal from UV → lighting × shadowMask → shadowColor mix
```

---

## When to read bundled docs

- **TSL syntax / types / materials** → [tsl-reference.md](tsl-reference.md)
- **Compute assignment gotchas** → [tsl-compute.md](tsl-compute.md)
- **Dual wgslFn / glslFn ports** → [tsl-wgsl.md](tsl-wgsl.md)
- **RenderPipeline / motion blur MRT** → [tsl-post-processing.md](tsl-post-processing.md)
- **Procedural noise as pure TSL nodes** (not reference ports) → consider MaterialX noise nodes or simple `hash()` patterns in [tsl-reference.md](tsl-reference.md)
