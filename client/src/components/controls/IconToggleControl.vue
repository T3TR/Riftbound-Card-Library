<script setup>
// A multi-select filter shown as icon-only toggle buttons (used for domains).
// Selected icons get a highlighted border. The name appears as a tooltip on
// hover and keyboard focus, and is the button's accessible name.
import { glyphStore } from '../../stores/glyphs.js';
import ModeSwitch from './ModeSwitch.vue';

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
</script>

<template>
  <div class="icon-toggle-control">
    <!-- Match mode first, stacked, to the left of the icons -->
    <ModeSwitch
      v-if="filter.modes"
      vertical
      :modes="filter.modes"
      :mode="value.mode"
      :label="filter.label"
      @update="emit('update', { ...value, mode: $event })"
    />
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
