<script setup>
// A multi-select filter shown as icon-only toggle buttons (used for domains).
// Selected icons get a highlighted border. The name appears as a tooltip on
// hover and keyboard focus, and is the button's accessible name.
import { glyphStore } from '../../stores/glyphs.js';

const props = defineProps({
  filter: { type: Object, required: true },
  value: { type: Object, required: true }, // { values, mode }
  options: { type: Array, default: () => [] }, // [{ value, label, glyphCode, count }]
});
const emit = defineEmits(['update']);

function toggle(v) {
  const values = props.value.values.includes(v) ? props.value.values.filter((x) => x !== v) : [...props.value.values, v];
  emit('update', { ...props.value, values });
}
const urlFor = (o) => (o.glyphCode ? glyphStore.getGlyph(o.glyphCode)?.url : null);

// One button cycles the match modes (And/Or -> Exactly -> And/Or).
const MODE_HELP = {
  or: 'And/Or: cards with any of the selected domains (one, another, or both)',
  exact: 'Exactly: cards with only the selected domains (two selected: cards of both)',
};
const currentMode = () => props.filter.modes?.find((m) => m.value === props.value.mode) ?? props.filter.modes?.[0];
function nextMode() {
  const modes = props.filter.modes;
  const i = Math.max(0, modes.findIndex((m) => m.value === props.value.mode)); // an old mode counts as the first
  emit('update', { ...props.value, mode: modes[(i + 1) % modes.length].value });
}
</script>

<template>
  <div class="icon-toggle-control">
    <!-- Match mode: one toggle button to the left of the icons -->
    <button
      v-if="filter.modes"
      type="button"
      :class="['mode-toggle', { alt: currentMode().value !== filter.modes[0].value }]"
      :aria-label="`${filter.label} match mode: ${currentMode().label}. Click to switch.`"
      :title="Object.values(MODE_HELP).join('\n')"
      @click="nextMode"
    >
      {{ currentMode().label }}
    </button>
    <div class="icon-toggles" role="group" :aria-label="filter.label">
      <button
        v-for="o in options"
        :key="o.value"
        type="button"
        :class="['icon-toggle', { selected: value.values.includes(o.value) }]"
        :aria-pressed="value.values.includes(o.value)"
        :aria-label="o.label"
        :data-tooltip="o.label"
        @click="toggle(o.value)"
      >
        <img v-if="urlFor(o)" :src="urlFor(o)" alt="" />
        <span v-else class="icon-fallback">{{ o.label.slice(0, 2) }}</span>
      </button>
    </div>
  </div>
</template>
