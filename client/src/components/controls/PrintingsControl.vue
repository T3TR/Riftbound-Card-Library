<script setup>
// Printings as one multi-select dropdown. Each option is a boolean key of the
// filter value (showAlt, showOver, showSig, showPromo, group); all off by default.
import { computed } from 'vue';
import MultiSelectDropdown from './MultiSelectDropdown.vue';

const props = defineProps({
  filter: { type: Object, required: true },
  value: { type: Object, required: true },
  // From filter.options(ctx): the Show options this data needs. Falls back to all of them.
  options: { type: Array, default: undefined },
});
const emit = defineEmits(['update']);

const available = computed(() => props.options ?? props.filter.toggles);
const selected = computed(() => available.value.filter((t) => props.value[t.value]).map((t) => t.value));

function update(keys) {
  const next = { ...props.value };
  for (const t of available.value) next[t.value] = keys.includes(t.value);
  emit('update', next);
}
</script>

<template>
  <MultiSelectDropdown
    :model-value="selected"
    :options="available"
    :label="filter.label"
    placeholder="Default"
    @update:model-value="update"
  />
</template>
