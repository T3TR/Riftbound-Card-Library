<script setup>
// The Card Gallery's magnifier: a button that opens a small slider for the tile size
// (10% to 200% of normal), with the value and a Reset. Escape or a click outside closes it.
import { onBeforeUnmount, ref, watch } from 'vue';
import { ZOOM_DEFAULT, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP, clampZoom, galleryZoom } from '../library/cardZoom.js';

const open = ref(false);
const root = ref(null);
const onDoc = (e) => {
  if (!root.value?.contains(e.target)) open.value = false;
};
const onKey = (e) => {
  if (e.key === 'Escape') open.value = false;
};
watch(open, (on) => {
  const fn = on ? 'addEventListener' : 'removeEventListener';
  document[fn]('pointerdown', onDoc, true);
  document[fn]('keydown', onKey);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDoc, true);
  document.removeEventListener('keydown', onKey);
});
// At most one change a frame while dragging (an input event can fire several times a frame)
let pending = null;
let frame = 0;
function set(v) {
  pending = clampZoom(v);
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    galleryZoom.value = pending;
  });
}
onBeforeUnmount(() => cancelAnimationFrame(frame));
</script>

<template>
  <div ref="root" class="zoom-control">
    <button
      type="button"
      :class="['zoom-button', { active: open || galleryZoom !== ZOOM_DEFAULT }]"
      :aria-expanded="open ? 'true' : 'false'"
      aria-haspopup="dialog"
      :title="`Card size: ${galleryZoom}%`"
      :aria-label="`Card size: ${galleryZoom}%`"
      @click="open = !open"
    >
      <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
        <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="2" />
        <path d="M12.6 12.6 17 17" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
      </svg>
    </button>
    <div v-if="open" class="zoom-popover" role="dialog" aria-label="Card size">
      <label class="zoom-row">
        <span class="zoom-label">Card size</span>
        <input type="range" :min="ZOOM_MIN" :max="ZOOM_MAX" :step="ZOOM_STEP" :value="galleryZoom" aria-label="Card size in percent" @input="set($event.target.value)" />
        <output class="zoom-value">{{ galleryZoom }}%</output>
      </label>
      <button type="button" class="deck-button zoom-reset" :disabled="galleryZoom === ZOOM_DEFAULT" @click="set(ZOOM_DEFAULT)">Reset</button>
    </div>
  </div>
</template>
