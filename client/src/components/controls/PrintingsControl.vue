<script setup>
// Printings as one multi-select dropdown. Each option is a boolean key of the
// filter value (showAlt, showOver, showSig, showPromo, group); all off by default.
import { computed } from 'vue';
import MultiSelectDropdown from './MultiSelectDropdown.vue';

const props = defineProps({
  filter: { type: Object, required: true },
  value: { type: Object, required: true },
  // Declared (and unused) so the sidebar's generic `options` attribute doesn't fall
  // through to the dropdown and replace filter.toggles.
  options: { type: null, default: undefined },
});
const emit = defineEmits(['update']);

const selected = computed(() => props.filter.toggles.filter((t) => props.value[t.value]).map((t) => t.value));

function update(keys) {
  const next = { ...props.value };
  for (const t of props.filter.toggles) next[t.value] = keys.includes(t.value);
  emit('update', next);
}
</script>

<template>
  <MultiSelectDropdown
    :model-value="selected"
    :options="filter.toggles"
    :label="filter.label"
    placeholder="Default"
    @update:model-value="update"
  />
</template>
