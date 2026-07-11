<script setup>
/**
 * WebGpuText.vue — thin Vue wrapper over the framework-agnostic core.
 * Requires a GLTextManager provided via app-level provide() or a plugin
 * (see references/vue-nuxt.md). All logic lives in the core files.
 */
import { inject, onMounted, onBeforeUnmount, ref } from "vue";

const props = defineProps({
  tag: { type: String, default: "div" },
  font: { type: String, default: null },
  color: { type: String, default: null },
  /** Effect factory (ctx) => void; default fadeStagger. */
  effect: { type: Function, default: null },
  /** Extra shader uniforms exposed on the instance. */
  uniforms: { type: Object, default: null },
  /** { once, duration, ease, delay } or false to drive progress manually. */
  reveal: { type: [Object, Boolean], default: () => ({}) },
  nudgeY: { type: Number, default: 0 },
});

const el = ref(null);
const manager = inject("glTextManager"); // Promise<GLTextManager> | GLTextManager
let instance = null;
let dead = false;

onMounted(async () => {
  const mgr = await manager;
  if (dead || !mgr) return; // WebGPU unavailable → DOM text stays visible
  instance = await mgr.add(el.value, {
    font: props.font ?? undefined,
    color: props.color ?? undefined,
    effect: props.effect ?? undefined,
    uniforms: props.uniforms ?? undefined,
    reveal: props.reveal,
    nudgeY: props.nudgeY,
  });
});

onBeforeUnmount(async () => {
  dead = true;
  const mgr = await manager;
  if (instance && mgr) mgr.remove(instance);
});

defineExpose({
  show: (o) => instance?.show(o),
  hide: (o) => instance?.hide(o),
  setProgress: (v) => { if (instance) instance.progress = v; },
  getInstance: () => instance,
});
</script>

<template>
  <component :is="tag" ref="el" class="gl-text"><slot /></component>
</template>

<style>
/* Not scoped: the hidden class is applied by the core, outside Vue's scope ids. */
.gl-text--hidden {
  color: transparent !important;
  -webkit-text-fill-color: transparent;
}
.gl-text--hidden::selection {
  background: rgba(128, 128, 255, 0.35);
  color: transparent;
}
</style>
