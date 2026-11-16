<script setup>
import { computed, ref } from 'vue';
import { glyphStore } from '../../stores/glyphs.js';
import GlyphIcon from '../GlyphIcon.vue';

const props = defineProps({
  filter: { type: Object, required: true },
  value: { type: Object, required: true }, // { values, mode }
  options: { type: Array, default: () => [] },
});
const emit = defineEmits(['update']);

const query = ref('');
const selected = computed(() => new Set(props.value.values));

// Long lists (tags, artists, keywords) get a search box; selected options stay on top.
const visibleOptions = computed(() => {
  if (!props.filter.searchable) return props.options;
  const q = query.value.trim().toLowerCase();
  const matches = props.options.filter((o) => !q || o.label.toLowerCase().includes(q));
  return [...matches.filter((o) => selected.value.has(o.value)), ...matches.filter((o) => !selected.value.has(o.value))];
});

function toggle(v) {
  const values = selected.value.has(v) ? props.value.values.filter((x) => x !== v) : [...props.value.values, v];
  emit('update', { ...props.value, values });
}
</script>

<template>
  <div class="multi-control">
    <div v-if="filter.modes" class="mode-switch" role="radiogroup" :aria-label="`${filter.label} match mode`">
      <button
        v-for="m in filter.modes"
        :key="m.value"
        type="button"
        role="radio"
        :aria-checked="value.mode === m.value"
        :class="{ active: value.mode === m.value }"
        @click="emit('update', { ...value, mode: m.value })"
      >
        {{ m.label }}
      </button>
    </div>
    <input
      v-if="filter.searchable"
      v-model="query"
      type="search"
      class="option-search"
      :placeholder="`Find ${filter.label.toLowerCase()}…`"
      :aria-label="`Find ${filter.label.toLowerCase()}`"
    />
    <ul :class="['option-list', { scroll: filter.searchable }]">
      <li v-for="o in visibleOptions" :key="o.value">
        <label class="option">
          <input type="checkbox" :checked="selected.has(o.value)" @change="toggle(o.value)" />
          <GlyphIcon v-if="o.glyphCode && glyphStore.getGlyph(o.glyphCode)" :glyph="glyphStore.getGlyph(o.glyphCode)" />
          <span class="option-label">{{ o.label }}</span>
          <span class="option-count">{{ o.count }}</span>
        </label>
      </li>
      <li v-if="!visibleOptions.length" class="option-empty">No matches</li>
    </ul>
  </div>
</template>
