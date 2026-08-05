# WebGPU Particle Effects — Examples

## Example 0: Blank WebGPU project

Copy [templates/webgpu-project.js](templates/webgpu-project.js) for renderer init, TSL material, and animation loop scaffolding.

## Example 0b: Generic compute particles

Copy [templates/compute-shader.js](templates/compute-shader.js) for instancedArray sim + visualization options (Points vs InstancedMesh).

## Example 1: Minimal dev scene (fast iteration)

Start here before porting a full reference.

```javascript
// DevTestScene.js pattern — blur off, low count in particles file
export class DevTestScene extends BaseScene {
  async init() {
    this.scene.background = new THREE.Color(0x050508)
    this.camera.position.set(0, 0, 120)
    this.camera.lookAt(0, 0, 0)

    this.particles = new SmokePointsParticles({
      renderer: this.renderer.instance,
      scene: this.scene,
    })
    await this.particles.init()

    // Keep blur OFF until sim + shadows look correct
    this.experience.postProcessing?.setMotionBlurEnabled(false)
  }

  update(delta, elapsed) {
    this.particles?.update(elapsed, delta)
  }
}
```

In `smoke-points-particles.js` during dev:

```javascript
const PARTICLE_COUNT = 16_384 // not 262_144
```

---

## Example 2: Dual-backend curl import

```javascript
// curlNoise.js — always export a TSL Fn wrapper, not raw wgslFn
import { Fn, glslFn, wgsl, wgslFn } from 'three/tsl'

const helpers = wgsl(`/* wgsl helper fns */`)
const curlWGSL = wgslFn(`fn curl(...) { ... }`, [helpers])
const curlGLSL = glslFn(`vec3 curl(...) { ... }`)

export const curl = Fn(([p, t, persistence]) => {
  if (builder.renderer.backend.isWebGPUBackend === true) {
    return curlWGSL(p, t, persistence)
  }
  return curlGLSL(p, t, persistence)
})
```

---

## Example 3: Slow-mo without breaking compute

```javascript
// DevTestScene.js
update(delta) {
  const ease = Math.min(delta * 12, 1)
  this.timeScale += (this.targetTimeScale - this.timeScale) * ease

  const scaledDelta = delta * this.timeScale
  this.scaledElapsed += scaledDelta

  this.particles?.update(this.scaledElapsed, scaledDelta)
}

// smoke-points-particles.js — sim must use JS-driven uniforms
update(elapsed, delta) {
  this.uniforms.simTime.value = elapsed
  this.uniforms.deltaFrames.value = Math.min(delta * 60, 4)
  this.renderer.compute(this.computeCopyPrev)
  this.renderer.compute(this.computeUpdate)
}
```

---

## Example 4: Enable motion blur last

```javascript
// After particles + tracery stable:
this.experience.postProcessing?.setMotionBlurEnabled(true)

// PostProcessing.js already configures:
// - mrt({ output, velocity })
// - velocity max blend
// - motionBlurPass.apply(scenePass)
```

---

## Example 5: HMR-safe canvas (Vue)

```javascript
function replaceCanvas() {
  const old = canvasRef.value
  if (!old?.parentElement) return old
  const next = document.createElement('canvas')
  next.className = old.className
  old.replaceWith(next)
  canvasRef.value = next
  return next
}

onMounted(async () => {
  experience?.dispose()
  const canvas = replaceCanvas()
  experience = new Experience(canvas, DevTestScene)
  await experience.init()
})
```

---

## Example 6: Shadow dual-sprite pattern

```javascript
const SHADOW_LAYER = 1

// Caster — layer 1, no shadow() in shader
shadowMaterial.positionNode = simPos
shadowMaterial.scaleNode = particleScale
shadowSprite.layers.set(SHADOW_LAYER)
shadowSprite.castShadow = true

light.shadow.camera.layers.set(SHADOW_LAYER)

// Beauty — default layer, samples shadow map
material.positionNode = simPos
material.scaleNode = particleScale
const shadowFactor = shadow(light)
// colorNode uses shadowFactor in lighting mix
sprite.castShadow = false
sprite.receiveShadow = true
```

---

## Debugging workflow

1. Set `PARTICLE_COUNT = 4096`, blur off, shadows off → verify curl motion
2. Enable shadows at `mapSize 512` → verify dual sprite
3. Scale count toward 262k while watching inspector FPS
4. Enable motion blur at 8 samples → then 16
5. Add tracery → confirm blur still smears (velocity max blend)
6. Test HMR remount + hard refresh on target device/browser
