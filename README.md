# agent-skills

A personal collection of [Claude Agent Skills](https://www.anthropic.com/news/agent-skills) for development workflows. Each skill lives in its own top-level directory and is self-contained.

## Skills

| Skill | Description |
|---|---|
| [`flower-framework`](./flower-framework) | Building federated learning systems with [Flower (flwr)](https://flower.ai) — ClientApp/ServerApp, strategies, simulation, differential privacy, federated evaluation. |
| [`webgl-dom-text`](./webgl-dom-text) | DOM-synced, SEO-friendly WebGPU/WebGL text (MSDF) with IntersectionObserver scroll reveals and pluggable TSL shader transitions — vanilla, Vue 3, or Nuxt. |
| [`webgpu-particle-effects`](./webgpu-particle-effects) | Standalone guide for Three.js WebGPURenderer, TSL compute shaders, and high-count GPU particle effects — setup, WGSL/GLSL dual-backend shaders, post-processing, WebGL-to-WebGPU migration, performance budgets. |
| [`sprite-particle-rendering`](./sprite-particle-rendering) | Renders high-count GPU particles as camera-facing billboard sprites with fake sphere lighting, directional shadow maps (PCF), and velocity MRT motion blur in Three.js WebGPU/TSL. |
| [`discord-markdown-formatting`](./discord-markdown-formatting) | Rewrites Markdown that breaks in Discord — tables, deep headers, horizontal rules, GFM checkboxes — via a deterministic post-processing pass, plus message-length chunking. |
| [`research-swarm`](./research-swarm) | Multi-agent research protocol (ML, AI, math, anything) for Claude Code, Codex and Antigravity CLI via Herdr — Project Head, scientist/verifier pairs, partial-access wiki, decision log, T4/L4 compute policy, and HTML review artifacts. Sets up a project with only the 21 skills it needs. |

## Structure

Each skill directory follows the same layout:

```
<skill-name>/
├── SKILL.md            # Main skill, loaded into context on trigger
├── references/         # Optional deep-dive docs, loaded only when needed
├── assets/             # Optional templates/files the skill copies into a project
└── README.md           # Skill-specific docs: triggers, install, sources, license
```

## Installation

Install any skill directly from this repo with [`skills`](https://www.npmjs.com/package/skills):

```bash
npx skills add https://github.com/alanfrancis442/agent-skills --skill <skill-name>
```

| Skill | Install command |
|---|---|
| `flower-framework` | `npx skills add https://github.com/alanfrancis442/agent-skills --skill flower-framework` |
| `webgl-dom-text` | `npx skills add https://github.com/alanfrancis442/agent-skills --skill webgl-dom-text` |
| `webgpu-particle-effects` | `npx skills add https://github.com/alanfrancis442/agent-skills --skill webgpu-particle-effects` |
| `sprite-particle-rendering` | `npx skills add https://github.com/alanfrancis442/agent-skills --skill sprite-particle-rendering` |
| `discord-markdown-formatting` | `npx skills add https://github.com/alanfrancis442/agent-skills --skill discord-markdown-formatting` |
| `research-swarm` | `npx skills add https://github.com/alanfrancis442/agent-skills --skill research-swarm` |

Alternatively, install manually via Claude.ai or Claude Code:

1. Go to **Settings → Skills** in Claude.ai (or your Claude Code project settings)
2. Install the `.skill` file or point at the skill directory
3. The skill activates automatically based on its triggers

## Adding a new skill

1. Create a new top-level directory named after the skill.
2. Add a `SKILL.md` (kept concise, ideally under 500 lines) plus any `references/` files for material that should only load on demand.
3. Add a skill-level `README.md` documenting what it covers, its triggers, install steps, and license.
4. Add a row to the table above.

## License

Licensing is set per-skill in each skill's own README. Unless stated otherwise, skills in this repo are released under the MIT License.
