# Sprite Particle Rendering — Examples

## Full class skeleton

```javascript
import * as THREE from 'three/webgpu'
import {
  Fn, cameraProjectionMatrix, cameraViewMatrix, dot, float, frameGroup,
  hash, instancedArray, instanceIndex, max, mix, modelViewMatrix, mrt,
  normalize, oneMinus, positionView, pow, shadow, smoothstep, sqrt,
  uniform, uv, vec2, vec3, vec4,
} from 'three/tsl'

const PARTICLE_COUNT = 16_384
const SHADOW_LAYER = 1

export class SpriteParticles {
  constructor({ renderer, scene }) {
    this.renderer = renderer
    this.scene = scene

    const { light, lightDirection } = this.#createShadowLight()
    this.light = light

    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap

    this.uniforms = {
      particleSize: uniform(0.75),
      particleColor: uniform(new THREE.Color(0xffffff)),
      shadowColor: uniform(new THREE.Color(0x000000)),
      shadowPower: uniform(3.0),
      lightDirection: uniform(lightDirection.clone()),
    }

    this.positionBuffer = instancedArray(PARTICLE_COUNT, 'vec3')
    this.prevPositionBuffer = instancedArray(PARTICLE_COUNT, 'vec3')

    this.#buildCompute()
    this.#buildSprites()
  }

  #buildSprites() {
    const simPos = this.positionBuffer.toAttribute()
    const simPrev = this.prevPositionBuffer.toAttribute()
    const scale = float(0.75) // or per-instance random

    const clipDisc = Fn(() => {
      const p = uv().mul(2).sub(1)
      const pf = vec2(p.x, p.y.negate()).toVar()
      const r2 = dot(pf, pf)
      r2.greaterThan(1.0).discard()
      return pf
    })

    // Shadow caster
    const shadowMat = new THREE.SpriteNodeMaterial()
    shadowMat.positionNode = simPos
    shadowMat.scaleNode = scale
    shadowMat.lights = false
    shadowMat.colorNode = Fn(() => { clipDisc(); return vec3(0) })()
    this.shadowSprite = new THREE.Sprite(shadowMat)
    this.shadowSprite.count = PARTICLE_COUNT
    this.shadowSprite.castShadow = true
    this.shadowSprite.layers.set(SHADOW_LAYER)

    // Beauty
    const u = this.uniforms
    const shadowFactor = shadow(this.light)
    const mat = new THREE.SpriteNodeMaterial()
    mat.positionNode = simPos
    mat.scaleNode = scale
    mat.lights = false
    mat.colorNode = Fn(() => {
      const pf = clipDisc()
      const n = vec3(pf, sqrt(max(0.0, float(1).sub(dot(pf, pf)))))
      const lightDir = normalize(cameraViewMatrix.mul(vec4(u.lightDirection, 0)).xyz)
      const viewDir = normalize(positionView.negate())
      const diffuse = max(dot(n, lightDir).mul(0.5).add(0.5), 0.0)
      const shadowMask = pow(shadowFactor, u.shadowPower)
      const lit = u.particleColor.mul(diffuse.mul(diffuse).mul(0.8).add(0.5)).mul(shadowMask)
      return mix(lit, u.shadowColor, oneMinus(shadowMask))
    })()
    mat.mrtNode = mrt({
      velocity: Fn(() => {
        const c = cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(simPos.xyz, 1)))
        const p = cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(simPrev.xyz, 1)))
        return c.xy.div(c.w).sub(p.xy.div(p.w))
      })(),
    })
    this.sprite = new THREE.Sprite(mat)
    this.sprite.count = PARTICLE_COUNT
    this.sprite.receiveShadow = true
  }

  async init() {
    this.scene.add(this.light)
    this.scene.add(this.light.target)
    this.scene.add(this.shadowSprite)
    this.scene.add(this.sprite)
    await this.renderer.computeAsync(this.computeInit)
  }

  update(elapsed, delta) {
    this.renderer.compute(this.computeCopyPrev)
    this.renderer.compute(this.computeUpdate)
  }
}
```

## PostProcessing hook

```javascript
// DevTestScene.init()
this.experience.postProcessing?.setMotionBlurEnabled(true)

// PostProcessing.buildGraph() — already in repo
const sceneMrt = mrt({ output, velocity })
sceneMrt.setBlendMode('velocity', velocityBlend)
this.scenePass.setMRT(sceneMrt)
this.pipeline.outputNode = this.motionBlurPass.apply(this.scenePass)
```

## Shadow light helper

```javascript
#createShadowLight() {
  const lightDirection = new THREE.Vector3(-0.5, 1, 0).normalize()
  const light = new THREE.DirectionalLight(0xffffff, 1)
  const RADIUS = 40

  light.position.copy(lightDirection).multiplyScalar(RADIUS * 4)
  light.target.position.set(0, 0, 0)
  light.castShadow = true

  const b = RADIUS * 3
  const cam = light.shadow.camera
  Object.assign(cam, { left: -b, right: b, top: b, bottom: -b, near: RADIUS, far: RADIUS * 8 })
  cam.updateProjectionMatrix()
  cam.layers.set(SHADOW_LAYER)

  light.shadow.mapSize.set(1024, 1024)
  light.shadow.radius = 12.8
  light.shadow.normalBias = 4

  return { light, lightDirection }
}
```

## Debug stages

1. **White discs, no lighting** — `colorNode = vec3(1)` + clipDisc only
2. **Impostor lighting, no shadows** — remove `shadow()` mix
3. **Shadow map** — add dual sprite + light
4. **Velocity viz** — temporarily output `velocity` as color to MRT
5. **Blur** — enable MotionBlurPass
