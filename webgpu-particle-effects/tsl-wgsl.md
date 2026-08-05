# TSL WGSL / GLSL Integration

Embed native shader code when TSL node graphs are too fragile (complex noise, reference ports).

## wgslFn — WebGPU backend

```javascript
import { wgsl, wgslFn } from 'three/tsl'

const helpers = wgsl(/* wgsl */ `
fn mod289_f(x: f32) -> f32 { /* ... */ }
`)

const myFnWGSL = wgslFn(/* wgsl */ `
fn myFn(p: vec3<f32>) -> vec3<f32> { /* ... */ }
`, [helpers])
```

## glslFn — WebGL fallback backend

```javascript
import { glslFn } from 'three/tsl'

const myFnGLSL = glslFn(/* glsl */ `
vec3 myFn(vec3 p) { /* ... */ }
`)
```

## Dual-backend wrapper (required for WebGPURenderer)

`WebGPURenderer` may fall back to WebGL2. **WGSL-only code crashes** the GLSL parser (`reading '0'`).

```javascript
import { Fn, glslFn, wgsl, wgslFn } from 'three/tsl'

const curlWGSL = wgslFn(`fn curl(...) -> vec3<f32> { ... }`, [helpers])
const curlGLSL = glslFn(`vec3 curl(...) { ... }`)

export const curl = Fn(([p, t, persistence]) => {
  if (builder.renderer.backend.isWebGPUBackend === true) {
    return curlWGSL(p, t, persistence)
  }
  return curlGLSL(p, t, persistence)
})
```

## When to use native vs TSL nodes

| Use TSL nodes | Use wgslFn / glslFn |
|---------------|---------------------|
| Simple math, fresnel, UV scroll | Reference GLSL ports (curl, 4D simplex) |
| Material colorNode / lighting | Branchy swizzle-heavy algorithms |
| Prototyping | Bit-exact parity with WebGL demo |

**Lesson from dev-test:** a TSL node-graph port of 4D simplex + curl *ran* but produced the wrong flow field. Native dual-backend ports matched [three-particles](https://github.com/cullenwebber/three-particles).

## Include order

Helpers must be declared before use in WGSL. Options:

1. `wgsl()` include passed to `wgslFn(..., [helpers])`
2. Helpers after entry function in same string (Three.js WoodNodeMaterial pattern)

## glslFn for WebGL fallback

Always provide a GLSL twin when shipping effects that must work on fallback devices.

## Resources

- [Three.js TSL Wiki](https://github.com/mrdoob/three.js/wiki/Three.js-Shading-Language)
- [WebGPU examples](https://github.com/mrdoob/three.js/tree/master/examples) (`webgpu_*` prefix)
