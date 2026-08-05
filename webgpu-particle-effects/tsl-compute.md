# TSL Compute Shaders (Essentials)

GPU compute via TSL for particle simulation. Full particle template: [templates/compute-shader.js](templates/compute-shader.js).

## Setup

```javascript
import * as THREE from 'three/webgpu'
import { Fn, If, frameGroup, hash, instancedArray, instanceIndex, select, uniform } from 'three/tsl'

const COUNT = 16_384

const positions = instancedArray(COUNT, 'vec3')
const life = instancedArray(COUNT, 'float')

// Per-frame sim uniforms — use frameGroup for compute
const simTime = uniform(0).setGroup(frameGroup)
const deltaFrames = uniform(1).setGroup(frameGroup)

const computeInit = Fn(() => {
  positions.element(instanceIndex).assign(/* home */)
  life.element(instanceIndex).assign(hash(instanceIndex))
})().compute(COUNT)

const computeUpdate = Fn(() => {
  const pos = positions.element(instanceIndex)
  const l = life.element(instanceIndex)
  // integrate using simTime, deltaFrames
})().compute(COUNT)

await renderer.init()
await renderer.computeAsync(computeInit)

// each frame, before render:
simTime.value = elapsed
deltaFrames.value = Math.min(delta * 60, 4)
renderer.compute(computeUpdate)
```

## Uniform groups

| Group | When updated | Use for |
|-------|--------------|---------|
| `objectGroup` (default) | Per object | Static material params |
| `frameGroup` | Every frame | `simTime`, `deltaFrames`, anything compute reads each tick |

```javascript
import { frameGroup, uniform } from 'three/tsl'
simTime: uniform(0).setGroup(frameGroup)
```

**Do not** use TSL `time` / `deltaTime` when you need slow-mo or a custom clock — drive uniforms from JS.

## Visualize compute buffers

```javascript
// Sprites (best for 100k+ particles)
const simPos = positions.toAttribute()
material.positionNode = simPos
material.scaleNode = float(0.5)
sprite.count = COUNT

// Or PointsNodeMaterial / InstancedMesh — see templates/compute-shader.js
```

## CRITICAL: assignment gotchas

TSL intercepts **property setters** and **`.assign()`**, not JS `let` reassignment.

| Pattern | Works? |
|---------|--------|
| `node.y = value` (vec node) | ✅ |
| `buffer.element(i).assign(v)` | ✅ |
| `value = value.add(1)` inside `If()` | ❌ |
| `.toVar()` + `.assign()` | ✅ |
| `select(cond, a, b)` | ✅ |

```javascript
// ❌ WRONG — scalar reassignment invisible to TSL
let v = buffer.element(instanceIndex).toFloat()
If(cond, () => { v = v.add(1) })
buffer.element(instanceIndex).assign(v) // still old v

// ✅ CORRECT — direct assign inside If
If(cond, () => {
  buffer.element(instanceIndex).assign(
    buffer.element(instanceIndex).add(1),
  )
})

// ✅ CORRECT — select for ternary
const next = select(cond, current.add(1), current)
buffer.element(instanceIndex).assign(next)

// ✅ CORRECT — toVar for multi-step scalar logic
const v = buffer.element(instanceIndex).toFloat().toVar()
If(cond, () => { v.assign(v.add(1)) })
buffer.element(instanceIndex).assign(v)
```

## Workgroup size (optional)

```javascript
Fn(() => { /* ... */ })().compute(COUNT, [64])
```

## Large particle counts

262k × vec3 may exceed default WebGPU storage limits on some devices. Request higher limits if needed:

```javascript
const renderer = new THREE.WebGPURenderer({
  requiredLimits: {
    maxBufferSize: 1024 * 1024 * 1024,
    maxStorageBufferBindingSize: 1024 * 1024 * 512,
  },
})
```

Check `adapter.limits` before requesting. See [tsl-reference.md](tsl-reference.md#device-limits).

## Cheatsheet

| Node | Role |
|------|------|
| `instancedArray(n, 'vec3')` | RW storage buffer |
| `instanceIndex` | Current invocation index |
| `hash(i)` | Deterministic pseudo-random |
| `If().Else()` | Branching in compute |
| `.compute(count)` | Finalize compute node |
| `renderer.compute()` | Dispatch (sync) |
| `renderer.computeAsync()` | Dispatch (init only) |
