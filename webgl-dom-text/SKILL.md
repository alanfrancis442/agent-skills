---
name: webgl-dom-text
description: Set up DOM-synced, SEO-friendly WebGPU/WebGL text (MSDF) on a website, with IntersectionObserver scroll reveals and pluggable TSL shader transitions. Use this skill whenever the user asks to add WebGL text, WebGPU text, MSDF text, shader typography, GPU-rendered headings, "text like awwwards sites", dissolve/reveal text effects in Three.js, or to sync Three.js text with HTML/CSS — in vanilla HTML/CSS/JS, Vue 3, or Nuxt projects. Also use it when a project already has Three.js and the user wants headings/paragraphs rendered in the scene while staying crawlable and accessible.
---

# WebGL DOM Text

Set up production-quality MSDF WebGPU text that mirrors real DOM text. The system: semantic HTML stays in the page (SEO, a11y, selection, SSR), computed CSS drives all typography, one shared renderer draws GPU copies positioned from `getBoundingClientRect()` every frame, IntersectionObserver + a bundled tweener drive reveals (no GSAP dependency), and custom shader transitions plug in as TSL effect factories.

This skill ships a canonical reference implementation in `assets/templates/`. Treat it as **owned source, not a dependency**: copy it into the project, adapt it, and fix it in place when the fast-moving `three/webgpu` API has drifted. Do not publish it as a package or wrap it in npm-style versioning.

## Workflow

### 1. Detect the project shape (read code, don't ask what you can infer)

Establish, from the repo itself:
- **Framework**: vanilla HTML/CSS/JS, Vue 3 (Vite), or Nuxt. Check `package.json`, `nuxt.config.*`, `src/main.js`.
- **Existing Three.js scene?** Search for `WebGPURenderer`, an Experience/Scene class, a render loop. Present → **hosted mode**; absent → **managed mode**. This is the single biggest integration decision; see `references/architecture.md` → "Ownership modes".
- **Typography source**: existing CSS utilities/classes for text styles (Tailwind `@utility`, SCSS classes). The system reads computed CSS, so existing classes are used as-is — never duplicate font-size/line-height values into JS.
- **Fonts in use**: families + weights actually referenced by those utilities. Each family+weight pair needs its own MSDF atlas.
- **Scroll/animation stack**: Lenis, GSAP, native. Rect-based sync works with all of them automatically; GSAP is only ever used if the project already has it, and only as an *optional* driver via `instance.progress`.

Ask the user only for what code can't tell you: where the font files (.ttf/.otf/.woff) live if atlases must be generated, and which elements/pages should get GPU text first.

### 2. Verify the environment before building (API drift check)

`three/webgpu` and TSL change rapidly, and `three-msdf-text-utils` must be compatible with the installed three version. Before copying templates, run the checklist in `references/architecture.md` → "API-drift checklist": confirm the import paths, async `renderer.init()`, `MSDFTextNodeMaterial` + its `opacityNode`, and node-assignment patterns against the *installed* versions — with a minimal smoke scene if the project allows running code. If something has drifted, adapt the template copy and leave a dated comment. If `three-msdf-text-utils` is incompatible with the installed three, say so plainly and propose pinning three to the last compatible version rather than silently downgrading.

### 3. Prepare fonts

One MSDF atlas (.json + .png) per family+weight, in `public/fonts/msdf/`. Generation commands and quality flags are in `references/architecture.md` → "Font atlas generation". If atlases can't be generated in this environment, scaffold `fonts.js` with the expected paths and hand the user exact commands to run. Wire every atlas into the `FONT_REGISTRY` in `fonts.js` with `match` rules (family regex + weight range) so font selection is automatic from computed CSS.

### 4. Install the core

Copy `assets/templates/core/` into the project (conventionally `src/gl-text/core/`). These five files are the whole system: `fonts.js` (registry + cache — the only file that always needs editing), `tween.js`, `effects.js`, `GlTextInstance.js`, `GLTextManager.js`. Read `references/architecture.md` in full before modifying anything — it contains the exact formulas (CSS px ↔ font px ↔ world units), the orientation caveat, the half-leading anchor correction, and the effect contract. The formulas section is the single source of truth; do not re-derive the math.

Then follow the framework guide:
- Vanilla → `references/vanilla.md` (managed-mode boot, `data-gl-text` scan, hosted-mode wiring).
- Vue / Nuxt → `references/vue-nuxt.md` (provide pattern, `WebGpuText.vue` from `assets/templates/vue/`, Nuxt client-only plugin + SSR rules).

### 5. Reveals and custom shader transitions

Defaults need zero config: elements reveal on viewport entry via IntersectionObserver + the bundled tweener, respecting `prefers-reduced-motion`. For custom transitions, author effect factories per the contract in `references/architecture.md` → "Effect contract" — the manager only animates `uProgress`; user uniforms are exposed on the instance for external driving; and pick attribute spaces deliberately (`layoutUv` for block sweeps, `glyphUv`/`center` for per-letter effects — confusing these is the classic bug). Put project-specific effects in their own file next to `effects.js`, not inside the core files.

### 6. Verify before declaring done

Run the 8-point checklist in `references/architecture.md` → "Verification checklist". Non-negotiables: pixel alignment within ~1px (use the red-text overlay trick), uppercase `text-transform` respected, graceful DOM-text fallback when WebGPU init fails, and clean disposal on unmount/navigation. If anything can't be verified in the current environment (no browser), state exactly which checks the user must run and how.

## Code-quality rules (apply throughout)

- One renderer, one font cache, one manager per canvas — never per component/element.
- SSR safety: no `window`/`document` access at module scope in any file.
- Hide DOM text only after the mesh exists; restore it on dispose; canvas gets `aria-hidden`.
- Dispose geometry and material on removal; never dispose the shared atlas textures.
- No per-frame allocations in the sync loop; IntersectionObserver culls off-screen work.
- CSS remains the single source of typographic truth — the JS never hardcodes sizes.
- Plain text content only (no nested spans); note this limitation to the user.

## Reference files

- `references/architecture.md` — concepts, formulas, effect contract, API-drift + verification checklists. **Always read this one.**
- `references/vanilla.md` — vanilla HTML/CSS/JS integration.
- `references/vue-nuxt.md` — Vue 3 and Nuxt integration (SSR rules).
- `assets/templates/core/*` — the reference implementation to copy.
- `assets/templates/vue/WebGpuText.vue` — the Vue wrapper component.
