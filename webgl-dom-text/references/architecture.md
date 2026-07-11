# Architecture Reference

Read this before adapting the templates. It contains the concepts, the exact math, the effect-authoring contract, and the mistakes that repeatedly break these systems.

## Concept

Real text stays in the DOM (SEO, screen readers, selection, SSR). The library reads each element's computed CSS, builds a matching MSDF text mesh, hides the DOM text (`color: transparent`) only once the mesh exists, and repositions the mesh from `getBoundingClientRect()` every frame. One shared renderer/group serves all text on the page.

Dependencies: `three` (the `three/webgpu` + `three/tsl` entry points) and `three-msdf-text-utils` (`MSDFTextGeometry`, `MSDFTextNodeMaterial`). No GSAP, no Lenis — reveals use IntersectionObserver plus the bundled tweener; smooth-scroll libraries work automatically because rect-based sync reads the transformed position.

## Ownership modes

- **Hosted** (project already has a Three.js scene): construct `GLTextManager({ camera, canvas })`, add `manager.group` to the existing scene, call `manager.update()` from the existing render loop. The library never creates a canvas or calls `render()`. Coordinates are canvas-relative, so non-fullscreen canvases work.
- **Managed** (plain website, no scene): `GLTextManager.createManaged()` builds a transparent fixed overlay canvas + renderer + internal loop. If `renderer.init()` rejects (no WebGPU), catch it and do nothing — the DOM text simply stays visible.

## Key formulas (single source of truth)

CSS `font-size` maps to the font's em square, which msdf-bmfont stores as `fontData.info.size` — **not** `fontData.common.lineHeight` (that includes line gap; using it renders text visibly too small).

```
fontScale     = cssFontSizePx / fontData.info.size        // CSS px per font px
cssToFontPx   = 1 / fontScale
geometry.width         = elementWidthPx  * cssToFontPx
geometry.letterSpacing = letterSpacingPx * cssToFontPx    // 'normal' → 0
geometry.lineHeight    = lineHeightPx    * cssToFontPx    // 'normal' → 1.2 × font-size
pxToUnit      = 2 * tan(vFovRad / 2) * |camera.z − planeZ| / canvasHeightPx
mesh.scale    = fontScale * pxToUnit                      // world units per font px
worldX        = (elRect.left − canvasRect.left − canvasW/2) * pxToUnit
worldY        = (canvasH/2 − (elRect.top − canvasRect.top) − anchorOffsetY) * pxToUnit
anchorOffsetY = (cssLineHeightPx − fontData.common.lineHeight * fontScale) / 2 + nudgeY
```

`anchorOffsetY` is the half-leading correction: browsers vertically center glyphs in the line box; bmfont anchors rows to the top. Each typeface can still sit 1–2px off — expose `nudgeY` per instance, calibrate once per font.

Also read from computed style and apply: `text-transform` (uppercase/lowercase the string before geometry — heading utilities are commonly uppercase and this is frequently forgotten), `text-align` (clamped to left/center/right), and `color` (read BEFORE hiding the element).

## Orientation

bmfont layout is y-down. The templates use `rotation.x = Math.PI`. The alternative is `scale.y = -fontScale`, but negative scale flips triangle winding, which breaks `side: FrontSide`. Whichever is used: **verify visually on the very first render** (text readable, not mirrored, not upside down) before building anything else. If three.js has changed defaults, adjust here and nowhere else.

## Effect (custom shader) contract

An effect is a factory `(ctx) => void` that mutates TSL nodes on `ctx.material`. The manager only ever animates `ctx.uniforms.uProgress` (0→1); `uTime` is updated every frame; user uniforms from `options.uniforms` are auto-wrapped and exposed on the instance for external animation. Multiply `ctx.msdfAlpha` — never replace the opacity node outright, or the SDF antialiasing is destroyed.

Attribute spaces (mixing these up is the most common shader bug):

| Helper | Space | Use for |
|---|---|---|
| `attrs.layoutUv()` | 0–1 across the WHOLE text block | directional wipes, block gradients |
| `attrs.glyphUv()` | 0–1 inside EACH letter | per-letter texture effects |
| `attrs.center()` | each letter's center position | per-letter noise offsets (Gommage) |
| `attrs.letterIndex()` / `lineIndex()` / `wordIndex()` | indices | staggering |

A `uv().y`-based "bottom-to-top sweep" sweeps inside each letter, not across the block — that's `layoutUv`'s job.

## Sync strategy

Default: `getBoundingClientRect()` per visible instance per frame. It is correct under CSS transforms, Lenis (transform-based smooth scroll), GSAP pinning, and layout shifts, and is cheap at realistic element counts. IntersectionObserver culls off-screen instances so they skip both sync and render. Do not "optimize" to cached document positions unless a page has hundreds of static instances — cached positions silently desync when anything above the element changes height.

## API-drift checklist (three/webgpu moves fast)

Before trusting the templates in a new project, verify against the installed versions — run a minimal smoke scene first:

1. `import * as THREE from "three/webgpu"` and `import { uniform, attribute, … } from "three/tsl"` still resolve (older releases used `three/nodes`/`three/tsl` differently).
2. `new THREE.WebGPURenderer().init()` is still async and resolves.
3. `MSDFTextNodeMaterial` exists in the installed `three-msdf-text-utils` and exposes a readable `opacityNode` after construction (the multiply pattern depends on it). If the package lags behind three, pin the last known-compatible three version and tell the user.
4. `positionNode` / `opacityNode` / `colorNode` assignment still customizes NodeMaterial output.
5. Attribute names on `MSDFTextGeometry` (`layoutUv`, `glyphUv`, `center`, `letterIndex`, `lineIndex`) — check the installed package's README/source if a shader compiles but renders wrong.

If any check fails, fix the template copy in this project (it's owned source, not a dependency) and leave a dated comment explaining the change.

## Font atlas generation

One atlas per family+weight (MSDF bakes weight in; CSS `font-weight` has no effect at render time):

```bash
npx msdf-bmfont MyFont-Light.ttf -f json -o MyFont-Light.png \
  --font-size 64 --distance-range 16 --texture-padding 8 --border 2 --smart-size
```

Output goes in `public/fonts/msdf/`. If the site uses a limited charset, add `--charset chars.txt` to shrink the atlas. If the tool isn't installed and fonts can't be generated in this environment, scaffold the registry with the expected paths and give the user the exact commands to run.

## Verification checklist (run before declaring done)

1. **Pixel alignment**: temporarily set the hidden class color to red instead of transparent; GPU text must overlay DOM text within ~1px at three breakpoints. Then restore transparent.
2. **Transforms**: uppercase utilities render uppercase; alignment and letter-spacing match.
3. **Wrap**: a long paragraph wraps at the same points as the DOM (font metrics wrap ≈ browser wrap; a manual `\n` is the escape hatch — document it).
4. **Scroll**: text stays locked during scroll, including with Lenis if present.
5. **Reveal**: elements animate on enter; `reveal: false` items stay at progress 0 until driven; `prefers-reduced-motion` snaps to visible.
6. **Resize**: crossing a breakpoint rebuilds geometry without leaking (old geometry disposed).
7. **Fallback**: force `renderer.init()` to reject → page shows normal DOM text, no errors thrown to the user.
8. **Teardown**: route change / unmount removes meshes, disconnects observers, restores DOM color.
