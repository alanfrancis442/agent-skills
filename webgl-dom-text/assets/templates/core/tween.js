/**
 * tween.js — tiny dependency-free tweener for animating uniform values.
 * Ticked from GLTextManager's update loop (no extra rAF loops).
 */
export const EASINGS = {
  linear: (t) => t,
  quadOut: (t) => 1 - (1 - t) * (1 - t),
  cubicOut: (t) => 1 - Math.pow(1 - t, 3),
  expoOut: (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  backOut: (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2),
};

const active = new Set();

/**
 * Tween `target.value` to `to`. Retargeting the same object cancels the
 * previous tween (last-write-wins), so show()/hide() can interrupt each other.
 */
export function tween(target, { to, duration = 1.2, delay = 0, ease = "expoOut", onComplete } = {}) {
  cancelTween(target);
  const t = {
    target,
    from: target.value,
    to,
    duration: Math.max(duration, 0.0001),
    delay,
    ease: typeof ease === "function" ? ease : (EASINGS[ease] ?? EASINGS.expoOut),
    elapsed: 0,
    onComplete,
  };
  active.add(t);
  return t;
}

export function cancelTween(target) {
  for (const t of active) if (t.target === target) active.delete(t);
}

/** Advance all tweens by dt seconds. Call once per frame. */
export function tickTweens(dt) {
  for (const t of active) {
    t.elapsed += dt;
    const local = (t.elapsed - t.delay) / t.duration;
    if (local < 0) continue;
    const p = Math.min(local, 1);
    t.target.value = t.from + (t.to - t.from) * t.ease(p);
    if (p >= 1) {
      active.delete(t);
      t.onComplete?.();
    }
  }
}

export const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
