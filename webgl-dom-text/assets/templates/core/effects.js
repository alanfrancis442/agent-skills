/**
 * effects.js — effect (shader transition) system.
 *
 * An EFFECT is a factory: (ctx) => void. It mutates ctx.material's TSL nodes.
 * CONTRACT: the library only ever animates ctx.uniforms.uProgress (0 → 1).
 * Everything else (extra uniforms, uTime idle motion) is the effect's business.
 *
 * ctx fields:
 *   material     MSDFTextNodeMaterial (mutate opacityNode / colorNode / positionNode)
 *   msdfAlpha    the material's SDF opacity node — MULTIPLY it, never replace it
 *   uniforms     { uProgress, uTime } (library-managed TSL uniform nodes)
 *   userUniforms user-supplied values auto-wrapped in uniform(); exposed on the instance
 *   attrs        attribute helpers (see below — pick the right UV space!)
 *   meta         { letterCount, fontScale, fontSizePx, layout }
 *
 * ATTRIBUTE SPACES (the classic mistake is mixing these up):
 *   attrs.layoutUv()   vec2, 0–1 across the WHOLE text block → block-level sweeps
 *   attrs.glyphUv()    vec2, 0–1 inside EACH letter          → per-letter texture fx
 *   attrs.center()     vec2, each letter's center            → noise offsets per letter
 *   attrs.letterIndex()float, glyph index                    → stagger
 */
import { attribute, uniform, float, vec3, smoothstep, max, positionLocal } from "three/tsl";

export function makeAttrs() {
  return {
    layoutUv: () => attribute("layoutUv", "vec2"),
    glyphUv: () => attribute("glyphUv", "vec2"),
    center: () => attribute("center", "vec2"),
    letterIndex: () => attribute("letterIndex", "float"),
    lineIndex: () => attribute("lineIndex", "float"),
    wordIndex: () => attribute("wordIndex", "float"),
  };
}

/** Wrap plain user values (number | THREE.Color/Vector/Texture) into uniform() nodes. */
export function wrapUserUniforms(values = {}) {
  const out = {};
  for (const [k, v] of Object.entries(values)) out[k] = uniform(v);
  return out;
}

/* ------------------------------------------------------------- presets */

/** Per-letter staggered fade + rise (default effect). */
export function fadeStagger({ stagger = 0.55, slideFactor = 0.35 } = {}) {
  return (ctx) => {
    const uStagger = uniform(stagger);
    const uSlide = uniform(slideFactor * ctx.meta.fontSizePx / ctx.meta.fontScale); // font px
    const uCount = uniform(Math.max(ctx.meta.letterCount, 1));

    const t = ctx.attrs.letterIndex().div(max(uCount, 1));
    const start = t.mul(uStagger);
    const end = start.add(float(1.0).sub(uStagger));
    const p = smoothstep(start, end, ctx.uniforms.uProgress);

    ctx.material.opacityNode = ctx.msdfAlpha.mul(p);
    // Geometry is font-px y-down; mesh orientation flips it — +y here = down on
    // screen, so letters rise into place.
    ctx.material.positionNode = positionLocal.add(
      vec3(0.0, float(1.0).sub(p).mul(uSlide), 0.0)
    );
  };
}

/** Block-level directional wipe using layoutUv (NOT glyphUv). */
export function lineSweep({ direction = "up", softness = 0.15 } = {}) {
  return (ctx) => {
    const lu = ctx.attrs.layoutUv();
    // layoutUv.y is 0 at the top of the block in font space.
    const axis =
      direction === "up" ? lu.y : direction === "down" ? lu.y.oneMinus()
      : direction === "left" ? lu.x.oneMinus() : lu.x;
    const uSoft = uniform(softness);
    // Sweep edge travels 0→1(+softness) with progress; fragments whose axis
    // value is behind the edge are visible.
    const edge = ctx.uniforms.uProgress.mul(float(1.0).add(uSoft));
    const visible = smoothstep(edge.sub(uSoft), edge, axis).oneMinus();
    ctx.material.opacityNode = ctx.msdfAlpha.mul(visible);
  };
}
