# webgl-dom-text

DOM-synced, SEO-friendly WebGPU/WebGL text (MSDF) with IntersectionObserver scroll reveals and pluggable TSL shader transitions.

Real headings/paragraphs stay in the DOM (SEO, accessibility, selection, SSR) while a shared Three.js renderer draws a GPU copy positioned from `getBoundingClientRect()` every frame, driven by computed CSS — the classic "awwwards-style" GPU typography effect.

## Triggers

Use this skill when asked to:
- Add WebGL/WebGPU text, MSDF text, or shader typography
- Build dissolve/reveal text effects in Three.js
- Sync Three.js text with existing HTML/CSS
- Add GPU-rendered headings while staying crawlable and accessible

Works with vanilla HTML/CSS/JS, Vue 3 (Vite), and Nuxt projects.

## What it ships

- `SKILL.md` — workflow: detect project shape, verify the `three/webgpu`/TSL API surface, prepare MSDF font atlases, install the core, wire reveals/shader effects, verify.
- `references/architecture.md` — concepts, formulas (CSS px ↔ font px ↔ world units), effect contract, API-drift and verification checklists. Always read this one.
- `references/vanilla.md` — vanilla HTML/CSS/JS integration.
- `references/vue-nuxt.md` — Vue 3 and Nuxt integration, including SSR rules.
- `assets/templates/core/` — the reference implementation (`fonts.js`, `tween.js`, `effects.js`, `GlTextInstance.js`, `GLTextManager.js`), meant to be copied into the project and owned there, not installed as a dependency.
- `assets/templates/vue/WebGpuText.vue` — the Vue wrapper component.

## Dependencies

- `three` (`three/webgpu` + `three/tsl` entry points)
- `three-msdf-text-utils` (`MSDFTextGeometry`, `MSDFTextNodeMaterial`) — must be compatible with the installed `three` version; see the API-drift checklist in `references/architecture.md`.
- No GSAP or Lenis required — reveals use IntersectionObserver plus a bundled tweener, and rect-based sync works automatically with any smooth-scroll library already in the project.

## Install

```bash
npx skills add https://github.com/alanfrancis442/agent-skills --skill webgl-dom-text
```

Or manually:

1. Go to **Settings → Skills** in Claude.ai (or your Claude Code project settings).
2. Install this skill directory (or the packaged `.skill` file).
3. It activates automatically when a matching request is made in a project with (or getting) a Three.js scene.

## License

MIT, consistent with the rest of this repository.
