# Vanilla HTML / CSS / JS Integration

For plain sites (or Vite vanilla projects) with no framework. Copy `templates/core/` into the project (e.g. `src/gl-text/`) and adapt `fonts.js` to the project's fonts.

## File placement

```
src/gl-text/
├── fonts.js            # edit: project's font registry
├── tween.js            # as-is
├── effects.js          # as-is + project-specific effects
├── GlTextInstance.js   # as-is
└── GLTextManager.js    # as-is
public/fonts/msdf/      # generated atlases (.json + .png pairs)
```

Add the hidden-text CSS once, globally:

```css
.gl-text--hidden { color: transparent !important; -webkit-text-fill-color: transparent; }
.gl-text--hidden::selection { background: rgba(128,128,255,.35); color: transparent; }
```

## HTML — semantic text stays in the page

```html
<h1 class="text-h1" data-gl-text>Studio Name</h1>
<p class="text-paragraph" data-gl-text>Real crawlable copy.</p>
<h2 class="text-h2" data-gl-text data-gl-font="display-700">Explicit font</h2>
```

## Boot — no existing Three.js scene (managed mode)

```js
import { GLTextManager } from "./gl-text/GLTextManager.js";

let glText = null;
try {
  glText = await GLTextManager.createManaged({ zIndex: 10 });
  await glText.scan(document);
} catch (err) {
  console.warn("WebGPU unavailable, keeping DOM text:", err); // graceful fallback
}
```

Managed mode owns its rAF loop; nothing else to wire. Guard the whole block behind a DOMContentLoaded/module-defer so elements exist and fonts CSS has applied (wait for `document.fonts.ready` before `scan()` if custom webfonts affect metrics — otherwise measured sizes can be wrong for a frame).

## Boot — project already has a Three.js scene (hosted mode)

```js
import { GLTextManager } from "./gl-text/GLTextManager.js";

const glText = new GLTextManager({
  camera: experience.camera,
  canvas: experience.renderer.domElement, // canvas-relative coords
  planeZ: 0,                              // move if z=0 is occupied
});
experience.scene.add(glText.group);

// inside the existing render loop:
glText.update();

// teardown:
glText.dispose();
```

The library never renders; the host loop's `renderer.render()` draws the group like any other object. If the host canvas is not fullscreen, everything still works — coordinates are computed relative to the canvas rect.

## Per-element control

```js
const hero = await glText.add(document.querySelector("#hero"), {
  effect: lineSweep({ direction: "up" }),
  uniforms: { uAccent: new THREE.Color("#ff4444") },
  reveal: { once: false, duration: 1.6, ease: "expoOut" },
});

// manual driving (scroll scrub, pointer, custom timeline):
const scrubbed = await glText.add(el, { reveal: false });
myScrollLib.on("scroll", ({ progress }) => { scrubbed.progress = progress; });
```

## Gotchas specific to vanilla setups

- Module scripts are deferred by default, but if the script can run before webfonts load, wrap `scan()` in `document.fonts.ready.then(...)` — MSDF geometry uses measured px sizes, and a fallback font's metrics differ.
- If the site does full-page navigations (MPA), no teardown is needed; for PJAX/soft navigation, call `manager.remove(instance)` for removed nodes or `dispose()` + re-scan.
- Keep `data-gl-text` off elements with nested markup (`<span>`, `<br>`) — plain text content only; split into multiple elements instead.
