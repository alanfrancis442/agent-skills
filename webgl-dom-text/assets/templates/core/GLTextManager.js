/**
 * GLTextManager.js — orchestrator. Framework-agnostic, SSR-safe (no window
 * access at module scope). Two modes:
 *
 *   HOSTED  — the app owns renderer/scene/camera/loop:
 *       const gl = new GLTextManager({ camera, canvas: renderer.domElement })
 *       scene.add(gl.group)
 *       // in the app's loop:  gl.update(dt)
 *
 *   MANAGED — no existing scene; the library creates a transparent overlay:
 *       const gl = await GLTextManager.createManaged({ zIndex: 10 })
 *
 * Coordinates are CANVAS-relative, so hosted mode works with non-fullscreen
 * canvases. World scale is calibrated so 1 world unit == 1 CSS pixel at the
 * text plane.
 */
import * as THREE from "three/webgpu";
import { uniform } from "three/tsl";
import { GlTextInstance } from "./GlTextInstance.js";
import { loadFont, resolveFontKey } from "./fonts.js";
import { tickTweens } from "./tween.js";

export class GLTextManager {
  constructor({ camera, canvas, planeZ = 0 } = {}) {
    this.camera = camera;
    this.canvas = canvas ?? null; // for canvas-relative coords; null = window
    this.planeZ = planeZ;
    this.group = new THREE.Group();
    this.uTime = uniform(0);
    this.instances = new Set();
    this.pxToUnit = 1;
    this._cullIO = null;
    this._revealIO = null;
    this._managed = null; // { renderer, scene, raf } in managed mode
    this._lastT = 0;
  }

  /* ------------------------------------------------------ managed mode */

  static async createManaged({ fov = 50, dist = 1000, zIndex = 10, dpr } = {}) {
    const renderer = new THREE.WebGPURenderer({ antialias: true, alpha: true });
    await renderer.init(); // throws → caller falls back to plain DOM text
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(dpr ?? Math.min(window.devicePixelRatio, 2));
    const canvas = renderer.domElement;
    canvas.style.cssText = `position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:${zIndex};`;
    canvas.setAttribute("aria-hidden", "true");
    document.body.appendChild(canvas);

    const camera = new THREE.PerspectiveCamera(fov, 1, 10, dist * 3);
    camera.position.z = dist;
    const scene = new THREE.Scene();

    const manager = new GLTextManager({ camera, canvas });
    scene.add(manager.group);
    manager._managed = { renderer, scene, raf: 0 };

    const onResize = () => {
      renderer.setSize(window.innerWidth, window.innerHeight);
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
    };
    window.addEventListener("resize", onResize, { passive: true });
    onResize();

    const loop = (t) => {
      manager._managed.raf = requestAnimationFrame(loop);
      manager.update();
      renderer.render(scene, camera);
    };
    manager._managed.raf = requestAnimationFrame(loop);
    manager._managed.onResize = onResize;
    return manager;
  }

  /* --------------------------------------------------------- register */

  /** Register one element. Async (font load) but resolves to the instance. */
  async add(element, options = {}) {
    const instance = new GlTextInstance(this, element, options);
    const m = instance.measure();
    const key = options.font ?? resolveFontKey(m.fontFamily, m.fontWeight);
    try {
      const { data, texture } = await loadFont(key);
      if (instance.destroyed) return instance;
      instance.build(data, texture);
      this.group.add(instance.mesh);
      this.instances.add(instance);
      this._observe(instance);
    } catch (err) {
      console.warn("[gl-text] falling back to DOM text:", err);
    }
    return instance;
  }

  /** Register everything matching [data-gl-text] under container. */
  async scan(container = document) {
    const els = container.querySelectorAll("[data-gl-text]");
    return Promise.all(
      [...els].map((el) =>
        this.add(el, {
          font: el.dataset.glFont || undefined,
          reveal: el.dataset.glReveal === "false" ? false : undefined,
        })
      )
    );
  }

  remove(instance) {
    this._cullIO?.unobserve(instance.el);
    this._revealIO?.unobserve(instance.el);
    if (instance.mesh) this.group.remove(instance.mesh);
    this.instances.delete(instance);
    instance.dispose();
  }

  /* --------------------------------------------------------- observers */

  _observe(instance) {
    // Cull: generous margin so slide-in motion isn't clipped at the edges.
    this._cullIO ??= new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const inst = this._byEl(e.target);
          if (inst?.mesh) inst.mesh.visible = e.isIntersecting;
        }
      },
      { rootMargin: "50% 0%" }
    );
    this._cullIO.observe(instance.el);

    // Reveal: trigger show()/hide() unless the user opted out (reveal: false).
    if (instance.options.reveal === false) return;
    this._revealIO ??= new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const inst = this._byEl(e.target);
          if (!inst) continue;
          const once = inst.options.reveal?.once ?? true;
          if (e.isIntersecting && !inst.revealed) {
            inst.revealed = true;
            inst.show();
            if (once) this._revealIO.unobserve(inst.el);
          } else if (!e.isIntersecting && inst.revealed && !once) {
            inst.revealed = false;
            inst.hide();
          }
        }
      },
      { rootMargin: "-10% 0%", threshold: 0.1 }
    );
    this._revealIO.observe(instance.el);
  }

  _byEl(el) {
    for (const i of this.instances) if (i.el === el) return i;
    return null;
  }

  /* ------------------------------------------------------------ update */

  /** Call once per frame from the host loop (hosted) — managed mode calls it itself. */
  update() {
    const now = performance.now() / 1000;
    const dt = this._lastT ? Math.min(now - this._lastT, 0.1) : 0.016;
    this._lastT = now;
    this.uTime.value = now;
    tickTweens(dt);
    this._syncPositions();
  }

  _syncPositions() {
    const ref = this.canvas?.getBoundingClientRect() ?? {
      left: 0, top: 0, width: window.innerWidth, height: window.innerHeight,
    };
    // 1 world unit == 1 CSS px at the text plane, derived from the HOST camera.
    const vFov = (this.camera.fov * Math.PI) / 180;
    const dist = Math.abs(this.camera.position.z - this.planeZ);
    this.pxToUnit = (2 * Math.tan(vFov / 2) * dist) / ref.height;

    for (const inst of this.instances) {
      if (!inst.mesh || !inst.mesh.visible) continue;
      const r = inst.el.getBoundingClientRect(); // correct under Lenis/transforms/pinning
      inst.mesh.position.x = (r.left - ref.left - ref.width / 2) * this.pxToUnit;
      inst.mesh.position.y =
        (ref.height / 2 - (r.top - ref.top) - inst.anchorOffsetY) * this.pxToUnit;
      inst.mesh.position.z = this.planeZ;
      // world scale = (CSS px per font px) × (world units per CSS px)
      const s = inst.fontScale * this.pxToUnit;
      if (inst.mesh.scale.x !== s) inst.mesh.scale.set(s, s, s);
    }
  }

  /* ----------------------------------------------------------- dispose */

  dispose() {
    this._cullIO?.disconnect();
    this._revealIO?.disconnect();
    for (const inst of [...this.instances]) this.remove(inst);
    if (this._managed) {
      cancelAnimationFrame(this._managed.raf);
      window.removeEventListener("resize", this._managed.onResize);
      this._managed.renderer.dispose();
      this._managed.renderer.domElement.remove();
    }
  }
}
