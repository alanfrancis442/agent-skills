---
name: sprite-particle-rendering
description: Renders high-count GPU particles as camera-facing billboard sprites with fake sphere lighting, directional shadow maps (PCF), and velocity MRT motion blur in Three.js WebGPU/TSL. Covers disc impostors, dual shadow casters, impostor normals, shadow reception, and max-blend velocity buffers. Use when building smoke/dust/curl particle looks with soft self-shadows and motion streaks—not InstancedMesh spheres.
---

# Sprite Particle Rendering (Impostor + Shadows + Blur)

Technique for **~100k+ particles** that look volumetric without mesh spheres: **billboard sprites**, **disc impostor lighting**, **real shadow maps**, **velocity motion blur**.

Reference implementation: `app/components/three/scenes/dev-test/smoke-points-particles.js`, `app/three/core/PostProcessing.js`.

For GPU sim / curl / WebGL port: see [webgpu-particle-effects](../webgpu-particle-effects/SKILL.md) (optional).

## Skill map

| Topic | File |
|-------|------|
| Data flow + tuning | [reference.md](reference.md) |
| Copy-paste snippets | [examples.md](examples.md) |

---

## What you are building (not spheres)

| Approach | Cost | This skill |
|----------|------|------------|
| `InstancedMesh` + `SphereGeometry` | Very high at 100k+ | ❌ |
| `Points` + `gl_PointSize` | Medium; limited lighting | ❌ |
| **`Sprite` + `SpriteNodeMaterial`** | Low; full TSL fragment control | ✅ |

Each particle = **one camera-facing quad** (`THREE.Sprite`), clipped to a **circle** in the fragment shader. Lighting uses a **fake hemisphere normal** from UV — reads as a lit ball, stays 2D.

---

## Architecture (three layers)

```
1. COMPUTE          positions + prevPosition + life  (instancedArray)
        ↓
2. RENDER PASS A    shadow-layer sprites → depth map (directional light)
        ↓
3. RENDER PASS B    beauty sprites → color + velocity MRT
        ↓
4. POST             motionBlur(beauty, velocity)
```

**Two sprites per particle:** shadow caster (layer 1, depth only) + beauty (default layer, lit + receives shadow). Never one material that both casts and calls `shadow()`.

---

## Implementation checklist

```
- [ ] 1. Sim buffers → positionBuffer.toAttribute() for positionNode
- [ ] 2. clipParticleDisc() — UV disc discard
- [ ] 3. Fake sphere normal + half-Lambert / specular / fresnel
- [ ] 4. DirectionalLight + PCFShadowMap + ortho shadow camera
- [ ] 5. Shadow-only sprite on SHADOW_LAYER
- [ ] 6. Beauty sprite: shadow(light), mix shadowColor
- [ ] 7. prevPositionBuffer + computeCopyPrev each frame
- [ ] 8. material.mrtNode velocity from NDC delta
- [ ] 9. Scene pass MRT + velocity max-blend
- [ ] 10. MotionBlurPass in RenderPipeline
```

Add layers **in order**. Enable blur last.

---

## 1. Billboard setup

```javascript
import * as THREE from 'three/webgpu'
import { SpriteNodeMaterial } from 'three/webgpu' // via THREE

const simPos = positionBuffer.toAttribute()
const particleScale = sizeRandom.mul(u.particleSize).mul(fade)

const material = new THREE.SpriteNodeMaterial()
material.positionNode = simPos
material.scaleNode = particleScale
material.lights = false  // custom lighting in colorNode

const sprite = new THREE.Sprite(material)
sprite.count = PARTICLE_COUNT
sprite.frustumCulled = false
```

Use **`Sprite`**, not `Points`, when you need disc clip + impostor lighting + shadow sampling.

---

## 2. Disc impostor (circle + fake normal)

```javascript
const clipParticleDisc = Fn(() => {
  const p = uv().mul(2).sub(1)
  const pFlip = vec2(p.x, p.y.negate()).toVar()
  const r2 = dot(pFlip, pFlip)
  r2.greaterThan(1.0).discard()
  return pFlip  // radial coords in [-1,1]
})

// In colorNode:
const pFlip = clipParticleDisc()
const r2 = dot(pFlip, pFlip)
const normal = vec3(pFlip, sqrt(max(0.0, float(1).sub(r2))))  // hemisphere z
```

- **Discard** outside unit circle → round dot, not square quad.
- **`normal.z = sqrt(1 - r²)`** → impostor sphere; enables N·L, specular, fresnel on a flat billboard.

---

## 3. Impostor lighting + shadow reception

```javascript
const shadowFactor = shadow(light)

material.colorNode = Fn(() => {
  const pFlip = clipParticleDisc()
  const normal = vec3(pFlip, sqrt(max(0.0, float(1).sub(dot(pFlip, pFlip)))))

  const lightDir = normalize(cameraViewMatrix.mul(vec4(u.lightDirection, 0)).xyz)
  const viewDir = normalize(positionView.negate())

  const NdotL = dot(normal, lightDir)
  const diffuse = max(NdotL.mul(0.5).add(0.5), 0.0)
  const diffuseSq = diffuse.mul(diffuse)

  const halfDir = normalize(lightDir.add(viewDir))
  const specular = pow(max(dot(normal, halfDir), 0.0), 48.0)
  const fresnel = pow(oneMinus(max(dot(normal, viewDir), 0.0)), 1.0)

  const shadowMask = pow(shadowFactor, u.shadowPower)

  const lit = ambient
    .add(diffuseTerm.add(specularTerm).add(rimTerm).mul(shadowMask))
  return mix(lit, u.shadowColor, oneMinus(shadowMask))
})()
```

**Half-Lambert** (`NdotL * 0.5 + 0.5`) softens terminators. **`pow(shadow, shadowPower)`** deepens contact shade.

---

## 4. Soft shadows (directional + PCF)

Three.js TSL `PCFShadowMap` uses **Vogel disk + interleaved gradient noise** internally — do not reimplement.

```javascript
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap

const light = new THREE.DirectionalLight(0xffffff, 1)
light.castShadow = true
light.position.copy(lightDirection).multiplyScalar(radius * 4)

const cam = light.shadow.camera  // ortho
cam.left = cam.bottom = -radius * 3
cam.right = cam.top = radius * 3
cam.near = radius
cam.far = radius * 8
cam.layers.set(SHADOW_LAYER)  // only shadow casters

light.shadow.mapSize.set(1024, 1024)
light.shadow.radius = 12.8      // softness (GUI: shadowBlur)
light.shadow.normalBias = 4
```

Tune **`shadow.radius`** for softness, not custom Poisson/Vogel in app code.

---

## 5. Dual-sprite shadow casting

**Problem:** Beauty material calls `shadow(light)`. Same mesh casting shadow → recursion / broken pass. `overrideMaterial` drops `scaleNode` on sprites.

**Fix:** Separate shadow-only sprite on another layer.

```javascript
const SHADOW_LAYER = 1

// Caster — depth only, NO shadow() sample
const shadowMaterial = new THREE.SpriteNodeMaterial()
shadowMaterial.positionNode = simPos
shadowMaterial.scaleNode = particleScale
shadowMaterial.lights = false
shadowMaterial.colorNode = Fn(() => { clipParticleDisc(); return vec3(0) })()

const shadowSprite = new THREE.Sprite(shadowMaterial)
shadowSprite.count = PARTICLE_COUNT
shadowSprite.castShadow = true
shadowSprite.receiveShadow = false
shadowSprite.layers.set(SHADOW_LAYER)

// Beauty — receives, does not cast
sprite.castShadow = false
sprite.receiveShadow = true
```

Add **`shadowSprite`** to scene; beauty **`sprite`** separately.

---

## 6. Velocity motion blur

### A. Keep previous positions

```javascript
this.prevPositionBuffer = instancedArray(COUNT, 'vec3')

// Each frame, before integrate:
renderer.compute(computeCopyPrev)  // prev ← curr
renderer.compute(computeUpdate)
```

### B. Write NDC velocity on beauty material

```javascript
const particleVelocity = Fn(() => {
  const currClip = cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(simPos.xyz, 1)))
  const prevClip = cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(simPrev.xyz, 1)))
  return currClip.xy.div(currClip.w).sub(prevClip.xy.div(prevClip.w))
})()

material.mrtNode = mrt({ velocity: particleVelocity })
```

Use **`.xyz`** on sim attributes if TSL typed them vec4 (avoids JoinNode overflow).

### C. Scene pass MRT + max blend

Overlays (lines, labels) write ~0 velocity. **Max blend** preserves particle motion under them:

```javascript
import { mrt, output, pass, velocity } from 'three/tsl'
import { BlendMode, CustomBlending, MaxEquation, OneFactor } from 'three/webgpu'

const velocityBlend = new BlendMode(CustomBlending)
velocityBlend.blendSrc = OneFactor
velocityBlend.blendDst = OneFactor
velocityBlend.blendEquation = MaxEquation

const sceneMrt = mrt({ output, velocity })
sceneMrt.setBlendMode('velocity', velocityBlend)
scenePass.setMRT(sceneMrt)
```

### D. Blur pass

```javascript
import { motionBlur } from 'three/addons/tsl/display/MotionBlur.js'

pipeline.outputNode = motionBlur(
  scenePass.getTextureNode('output'),
  scenePass.getTextureNode('velocity').mul(blurAmount),
  numSamples,  // 8 dev, 16 prod
)
```

Disable blur while tuning lighting/shadows.

---

## Performance defaults

| Knob | Dev | Production |
|------|-----|------------|
| Particle count | 4k–16k | 262k |
| Shadow map | 512 | 1024 |
| `shadow.radius` | 4–8 | ~12.8 |
| Blur samples | off / 8 | 16 |
| `antialias` on renderer | false | false |

---

## Anti-patterns

- Instanced spheres for 100k+ particles
- Single sprite that casts shadow and uses `shadow()` in same shader
- Square sprites without disc discard
- Analytic sphere shadow approx when reference uses shadow maps
- Normal `alpha blend` on velocity MRT (overlays zero it out)
- Motion blur before sim positions are stable
- `transparent: true` on millions of sprites (overdraw)

---

## Related

- Full WebGPU port + compute + perf: [webgpu-particle-effects](../webgpu-particle-effects/SKILL.md)
- Reference repo: [cullenwebber/three-particles](https://github.com/cullenwebber/three-particles)
