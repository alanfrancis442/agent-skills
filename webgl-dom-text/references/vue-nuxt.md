# Vue 3 / Nuxt Integration

Copy `templates/core/` to `src/gl-text/core/` (Nuxt: `app/gl-text/core/`) and `templates/vue/WebGpuText.vue` next to it. The Vue layer is deliberately thin — all logic stays in the framework-agnostic core so it can be reused in vanilla projects unchanged.

## Vue 3 (SPA / Vite)

Provide one manager for the whole app. Provide the **promise**, not the resolved manager, so components can mount before WebGPU init finishes:

```js
// main.js
import { createApp } from "vue";
import App from "./App.vue";
import { GLTextManager } from "./gl-text/core/GLTextManager.js";

const app = createApp(App);

const managerPromise = GLTextManager.createManaged({ zIndex: 10 })
  .catch((err) => {
    console.warn("WebGPU unavailable, DOM text fallback:", err);
    return null; // components treat null as "do nothing"
  });

app.provide("glTextManager", managerPromise);
app.mount("#app");
```

Usage anywhere — CSS utilities drive typography, slots hold real text:

```vue
<WebGpuText tag="h1" class="text-h1">Studio Name</WebGpuText>
<WebGpuText tag="p" class="text-paragraph-1" :reveal="{ once: false }">Copy.</WebGpuText>
<WebGpuText ref="hero" tag="h2" class="text-h2" :reveal="false" :effect="myEffect" />
```

`WebGpuText.vue` registers on mount, disposes on unmount, and exposes `show()/hide()/setProgress()/getInstance()` via template ref for manual control.

### Hosted mode (project has an Experience class)

Create the manager where the scene is created and provide it from there — or skip provide entirely and use the core directly inside the Experience, treating text elements like any other scene entity:

```js
// inside Experience init (after renderer.init())
this.glText = new GLTextManager({ camera: this.camera, canvas: this.renderer.domElement });
this.scene.add(this.glText.group);
// in the loop: this.glText.update()
// provide it to components: app.provide("glTextManager", Promise.resolve(this.glText))
```

## Nuxt 3/4 — SSR rules

This pattern is naturally SSR-friendly: the server renders the real text (SEO gets full HTML), and the client plugin only *enhances* it. Rules:

1. **Client-only plugin.** All Three.js / WebGPU code must never run on the server:

```js
// plugins/gl-text.client.js   (.client suffix is mandatory)
import { GLTextManager } from "~/gl-text/core/GLTextManager.js";

export default defineNuxtPlugin((nuxtApp) => {
  const managerPromise = GLTextManager.createManaged({ zIndex: 10 })
    .catch(() => null);
  nuxtApp.vueApp.provide("glTextManager", managerPromise);
});
```

2. **No `<ClientOnly>` around `WebGpuText`.** The component's template is plain HTML — it must SSR so crawlers see the text. Only the plugin is client-only; `onMounted` never runs on the server, so the component is already safe.
3. **Module scope must stay clean.** The core templates avoid `window`/`document` at import time — keep it that way when editing, or Nuxt SSR builds will crash.
4. **Route changes**: component unmount handles disposal automatically. If using `<NuxtPage>` transitions, meshes disappear with their elements; no extra work. If the manager should survive navigation (it should — fonts stay cached), keep it in the plugin as above, not inside a page.
5. **Transpilation**: if the build errors on the ESM packages, add to `nuxt.config`:

```js
build: { transpile: ["three", "three-msdf-text-utils"] }
```

6. **Fonts**: atlases live in `public/fonts/msdf/`; wait for `document.fonts.ready` inside the component or plugin if custom webfonts change metrics after hydration.

## Reveal / animation notes

- Default reveal (IntersectionObserver + bundled tweener) needs zero config: `<WebGpuText>Text</WebGpuText>` animates on enter, once.
- Scroll-scrubbed transitions: pass `:reveal="false"` and drive `setProgress()` from the project's scroll solution (Lenis `scroll` event, or GSAP ScrollTrigger *if the project already uses GSAP* — never add GSAP as a dependency for this system).
- Custom shader transitions: pass an effect factory via `:effect` — author it per the contract in `architecture.md` (multiply `msdfAlpha`, animate off `uProgress`, pick the right attribute space).
