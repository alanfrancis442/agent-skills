/**
 * GlTextInstance.js — one DOM element ↔ one MSDF mesh. Framework-agnostic.
 * Created by GLTextManager; don't instantiate directly.
 */
import * as THREE from "three/webgpu";
import { MSDFTextGeometry, MSDFTextNodeMaterial } from "three-msdf-text-utils";
import { uniform } from "three/tsl";
import { makeAttrs, wrapUserUniforms, fadeStagger } from "./effects.js";
import { tween, cancelTween, prefersReducedMotion } from "./tween.js";

const HIDDEN_CLASS = "gl-text--hidden";

export class GlTextInstance {
  constructor(manager, element, options = {}) {
    this.manager = manager;
    this.el = element;
    this.options = options;
    this.mesh = null;
    this.uniforms = null; // uProgress, uTime + user uniforms
    this.anchorOffsetY = options.nudgeY ?? 0;
    this.revealed = false;
    this.destroyed = false;
    this._fontData = null;
    this._resizeObserver = null;
  }

  /* ------------------------------------------------------------ measure */

  measure() {
    const cs = getComputedStyle(this.el);
    const fontSize = parseFloat(cs.fontSize);
    const lineHeight =
      cs.lineHeight === "normal" ? fontSize * 1.2 : parseFloat(cs.lineHeight);
    const letterSpacing =
      cs.letterSpacing === "normal" ? 0 : parseFloat(cs.letterSpacing);

    let text = this.el.textContent.replace(/\s+/g, " ").trim();
    if (cs.textTransform === "uppercase") text = text.toUpperCase();
    if (cs.textTransform === "lowercase") text = text.toLowerCase();

    return {
      text,
      fontSize,
      lineHeight,
      letterSpacing,
      align: ["left", "center", "right"].includes(cs.textAlign) ? cs.textAlign : "left",
      color: this.options.color ?? cs.color,
      fontFamily: cs.fontFamily,
      fontWeight: cs.fontWeight,
      width: this.el.getBoundingClientRect().width,
    };
  }

  /* -------------------------------------------------------------- build */

  build(fontData, atlasTexture) {
    this._fontData = fontData;
    const m = measureOnce(this);
    const { geometry, fontScale } = buildGeometry(fontData, m);

    const material = new MSDFTextNodeMaterial({ map: atlasTexture, transparent: true });
    material.alphaTest = 0.01;
    material.color = new THREE.Color(m.color);

    const uProgress = uniform(0.0);
    const userUniforms = wrapUserUniforms(this.options.uniforms);
    const ctx = {
      material,
      msdfAlpha: material.opacityNode,
      uniforms: { uProgress, uTime: this.manager.uTime },
      userUniforms,
      attrs: makeAttrs(),
      meta: {
        letterCount: m.text.replace(/\s/g, "").length,
        fontScale,
        fontSizePx: m.fontSize,
        layout: geometry.layout,
      },
    };
    const effect = this.options.effect ?? fadeStagger();
    effect(ctx);

    this.uniforms = { uProgress, ...userUniforms };
    this.fontScale = fontScale; // CSS px per font px; manager applies pxToUnit
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.rotation.x = Math.PI; // bmfont layout is y-down; VERIFY orientation on first run
    this.mesh.frustumCulled = false; // culled manually via IntersectionObserver
    this.anchorOffsetY = anchorOffset(fontData, m, fontScale) + (this.options.nudgeY ?? 0);

    // Hide DOM text only now that the GPU copy exists (graceful fallback).
    this.el.classList.add(HIDDEN_CLASS);

    if (this.options.reveal === false || prefersReducedMotion()) {
      uProgress.value = this.options.reveal === false ? 0 : 1;
    }
    this._observeResize();
  }

  /* --------------------------------------------------------- reveal API */

  show(opts = {}) {
    if (prefersReducedMotion()) { this.uniforms.uProgress.value = 1; return; }
    const r = { duration: 1.2, ease: "expoOut", delay: 0, ...(this.options.reveal || {}), ...opts };
    tween(this.uniforms.uProgress, { to: 1, ...r });
  }

  hide(opts = {}) {
    tween(this.uniforms.uProgress, { to: 0, duration: 0.6, ease: "cubicOut", ...opts });
  }

  get progress() { return this.uniforms?.uProgress.value ?? 0; }
  set progress(v) {
    if (!this.uniforms) return;
    cancelTween(this.uniforms.uProgress);
    this.uniforms.uProgress.value = v;
  }

  setText(text) {
    this.el.textContent = text; // keep DOM (SEO/a11y) in sync
    this.rebuild();
  }

  /* ------------------------------------------------------------ resize */

  _observeResize() {
    let raf = 0;
    let lastWidth = this.el.getBoundingClientRect().width;
    this._resizeObserver = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const w = this.el.getBoundingClientRect().width;
        if (Math.abs(w - lastWidth) < 1) return;
        lastWidth = w;
        this.rebuild();
      });
    });
    this._resizeObserver.observe(this.el);
  }

  /** Re-measure and rebuild geometry (breakpoint / fluid type / text change). */
  rebuild() {
    if (!this.mesh || this.destroyed) return;
    const m = measureOnce(this);
    const { geometry, fontScale } = buildGeometry(this._fontData, m);
    this.mesh.geometry.dispose();
    this.mesh.geometry = geometry;
    this.fontScale = fontScale;
    this.anchorOffsetY = anchorOffset(this._fontData, m, fontScale) + (this.options.nudgeY ?? 0);
  }

  /* ------------------------------------------------------------ dispose */

  dispose() {
    this.destroyed = true;
    this._resizeObserver?.disconnect();
    if (this.uniforms) cancelTween(this.uniforms.uProgress);
    this.el.classList.remove(HIDDEN_CLASS); // restore DOM text
    if (this.mesh) {
      this.mesh.geometry?.dispose();
      this.mesh.material?.dispose(); // atlas texture is shared — never disposed here
    }
  }
}

/* ------------------------------------------------------------- helpers */

function measureOnce(instance) {
  return instance.measure();
}

/**
 * KEY FORMULAS — single source of truth. CSS font-size maps to the font's em
 * square (fontData.info.size), NOT common.lineHeight.
 */
function buildGeometry(fontData, m) {
  const fontScale = m.fontSize / fontData.info.size;   // CSS px per font px
  const cssToFontPx = 1 / fontScale;
  const geometry = new MSDFTextGeometry({
    text: m.text,
    font: fontData,
    width: m.width * cssToFontPx,
    align: m.align,
    letterSpacing: m.letterSpacing * cssToFontPx,
    lineHeight: m.lineHeight * cssToFontPx,
  });
  return { geometry, fontScale };
}

/** Half-leading: browsers center glyphs in the line box; bmfont anchors to row top. */
function anchorOffset(fontData, m, fontScale) {
  return (m.lineHeight - fontData.common.lineHeight * fontScale) / 2;
}
