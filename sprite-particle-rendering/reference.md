# Sprite Particle Rendering — Reference

## Impostor math

Each sprite is a unit quad in UV `[0,1]`. Map to disc:

```
p = uv * 2 - 1          // center at 0, range [-1, 1]
r² = dot(p, p)
if r² > 1 → discard

normal = (p.x, p.y, sqrt(1 - r²))   // upper hemisphere
```

The Z component lifts the flat disc into a dome. Lighting uses this normal as if the particle were a sphere facing the camera — **impostor / billboard sphere**.

Limitations:
- Looks best when particles are small on screen
- Breaks if you need correct parallax from off-axis views (use mesh spheres for hero particles only)
- Shadow caster uses same disc clip so shadow silhouette matches beauty

---

## Shadow pipeline

```
DirectionalLight (castShadow)
        │
        ▼
Shadow pass renders SHADOW_LAYER sprites only
        │  (ortho frustum sized to cloud)
        ▼
Depth texture (1024² typical)
        │
        ▼
Beauty pass: shadow(light) per fragment
        │  PCF: 5 Vogel-disk samples + IGN (Three.js internal)
        ▼
pow(shadow, shadowPower) → mix toward shadowColor
```

| Property | Role |
|----------|------|
| `PCFShadowMap` | Soft percentage-closer filtering |
| `shadow.radius` | Filter kernel size / softness |
| `shadow.normalBias` | Reduce acne on billboards |
| `shadow.mapSize` | Resolution vs performance |
| `cam.layers.set(SHADOW_LAYER)` | Beauty sprites excluded from depth pass |

---

## Motion blur pipeline

```
Frame N-1: prevPositionBuffer
Frame N:   computeCopyPrev → computeUpdate → positionBuffer
        │
        ▼
Beauty render (per particle):
  currNDC = proj * view * currPos
  prevNDC = proj * view * prevPos
  velocity = currNDC.xy/currNDC.w - prevNDC.xy/prevNDC.w
        │
        ▼
MRT: output (RGB) + velocity (RG)
        │
        ▼  (overlays draw with max-blend on velocity)
motionBlur: sample beauty along velocity vector, numSamples taps
        │
        ▼
Final frame
```

| Setting | Typical |
|---------|---------|
| `numSamples` | 16 |
| `blurAmount` | 0.52 |
| Velocity blend | `MaxEquation` |

Why max blend: tracery/UI writes velocity ≈ 0. Normal overwrite would kill streaks under lines.

---

## Dual sprite rationale

| Single sprite | Dual sprite |
|---------------|-------------|
| `castShadow` + `shadow()` → recursion risk | Caster has no `shadow()` call |
| `overrideMaterial` loses per-instance scale | Both keep `scaleNode` |
| One pass | Two draw calls — still cheaper than 262k spheres |

Layer mask ensures shadow map depth matches caster geometry only.

---

## Material flags (dev-test)

| Material | transparent | depthWrite | lights | castShadow | receiveShadow |
|----------|-------------|------------|--------|------------|---------------|
| Shadow caster | false | true | false | true | false |
| Beauty | false | true | false | false | true |

`lights: false` — all lighting is manual in `colorNode`.

---

## Tuning guide

**Too flat / no volume:** raise specular, fresnel; lower ambient; increase `shadowPower`.

**Too harsh shadows:** raise `shadow.radius`; lower `shadowPower`; lighten `shadowColor`.

**Too slow:** lower count; shadow map 512; blur off or 8 samples; reduce `particleSize`.

**Blur smears wrong direction:** verify `computeCopyPrev` runs before update; check NDC velocity sign.

**Square particles:** missing disc discard in shadow material too.

---

## File map (Non-Zero)

| File | Responsibility |
|------|----------------|
| `smoke-points-particles.js` | Sprites, lighting, shadow dual pass, velocity MRT |
| `PostProcessing.js` | MRT setup, max blend, blur graph |
| `MotionBlurPass.js` | `motionBlur()` wrapper + blurAmount uniform |
| `DevTestScene.js` | Enables blur, wires update order |
