# TSL Post-Processing

> **r183+:** `PostProcessing` → `RenderPipeline`. Same API pattern; use `RenderPipeline`.

## Basic setup

```javascript
import * as THREE from 'three/webgpu'
import { pass } from 'three/tsl'

const renderer = new THREE.WebGPURenderer()
await renderer.init()

const pipeline = new THREE.RenderPipeline(renderer)
const scenePass = pass(scene, camera)
pipeline.outputNode = scenePass.getTextureNode('output')

// In loop — NOT renderer.render()
pipeline.render()
```

**Rule:** once `RenderPipeline` is active, do not call `renderer.render()` for the same output.

## Motion blur (particle scenes)

```javascript
import { mrt, output, pass, velocity } from 'three/tsl'
import { motionBlur } from 'three/addons/tsl/display/MotionBlur.js'
import { BlendMode, CustomBlending, MaxEquation, OneFactor } from 'three/webgpu'

// 1. Particle material writes velocity MRT
material.mrtNode = mrt({ velocity: ndcVelocityFromPrevCurr })

// 2. Scene pass with dual outputs
const velocityBlend = new BlendMode(CustomBlending)
velocityBlend.blendSrc = OneFactor
velocityBlend.blendDst = OneFactor
velocityBlend.blendEquation = MaxEquation

const sceneMrt = mrt({ output, velocity })
sceneMrt.setBlendMode('velocity', velocityBlend)
scenePass.setMRT(sceneMrt)

// 3. Blur pass
pipeline.outputNode = motionBlur(
  scenePass.getTextureNode('output'),
  scenePass.getTextureNode('velocity'),
  numSamples, // e.g. 16
)
```

**Max blend on velocity:** overlays (tracery, UI lines) write ~0 velocity; max keeps particle motion underneath so blur still smears the composite.

## Built-in effects (import paths)

```javascript
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js'
import { fxaa } from 'three/addons/tsl/display/FXAANode.js'
import { motionBlur } from 'three/addons/tsl/display/MotionBlur.js'
```

Chain by assigning `pipeline.outputNode`:

```javascript
const color = scenePass.getTextureNode('output')
pipeline.outputNode = fxaa(motionBlur(color, vel, 16))
```

## Performance tips

- Disable motion blur while iterating on sim
- Start `numSamples` at 8, raise to 16 for production
- `antialias: false` on renderer when FXAA/SMAA handles edges
- Rebuild graph only when toggling MRT (`pipeline.needsUpdate = true`)

## Custom pass pattern

Wrap TSL effect in a class (see `app/three/postprocessing/passes/MotionBlurPass.js`):

```javascript
export class MyPass {
  apply(inputNode) {
    return myEffect(inputNode, this.uniforms.strength)
  }
}
```
