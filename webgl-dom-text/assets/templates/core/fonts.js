/**
 * fonts.js — MSDF font registry + shared cache.
 *
 * TEMPLATE: replace FONT_REGISTRY entries with this project's fonts.
 * One atlas per family+weight (MSDF bakes the weight into the atlas).
 * Generate atlases with msdf-bmfont-xml — see the skill README section.
 */
import * as THREE from "three/webgpu";

export const FONT_REGISTRY = {
  // key: { json, atlas, match: { family: RegExp, weight?: [min, max] } }
  "example-300": {
    json: "/fonts/msdf/Example-Light.json",
    atlas: "/fonts/msdf/Example-Light.png",
    match: { family: /example/i, weight: [1, 350] },
  },
};

export const FALLBACK_FONT_KEY = Object.keys(FONT_REGISTRY)[0];

const cache = new Map(); // key -> Promise<{ data, texture }>
const textureLoader = new THREE.TextureLoader();

/** Load (once) and return { data, texture }. Concurrent calls share one promise. */
export function loadFont(key) {
  if (cache.has(key)) return cache.get(key);
  const entry = FONT_REGISTRY[key];
  if (!entry) {
    return Promise.reject(new Error(`[gl-text] Unknown font "${key}".`));
  }
  const promise = Promise.all([
    fetch(entry.json).then((r) => {
      if (!r.ok) throw new Error(`[gl-text] Failed to load ${entry.json}`);
      return r.json();
    }),
    textureLoader.loadAsync(entry.atlas).then((tex) => {
      tex.colorSpace = THREE.NoColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = false;
      return tex;
    }),
  ]).then(([data, texture]) => ({ data, texture }));
  cache.set(key, promise);
  return promise;
}

/** Resolve a registry key from computed font-family + font-weight. */
export function resolveFontKey(fontFamily = "", fontWeight = "400") {
  const weight = parseInt(fontWeight, 10) || 400;
  for (const [key, entry] of Object.entries(FONT_REGISTRY)) {
    const { family, weight: range } = entry.match ?? {};
    if (family && !family.test(fontFamily)) continue;
    if (range && (weight < range[0] || weight > range[1])) continue;
    return key;
  }
  console.warn(`[gl-text] No font matched "${fontFamily}" ${fontWeight}; using fallback.`);
  return FALLBACK_FONT_KEY;
}

/** Optional eager loading during app boot. */
export function preloadFonts(keys = Object.keys(FONT_REGISTRY)) {
  return Promise.all(keys.map(loadFont));
}
