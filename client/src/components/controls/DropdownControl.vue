<script setup>
// A multi-select filter as a dropdown.
import MultiSelectDropdown from './MultiSelectDropdown.vue';

defineProps({
  filter: { type: Object, required: true },
  value: { type: Object, required: true }, // { values, mode }
  options: { type: Array, default: () => [] },
});
const emit = defineEmits(['update']);
</script>

<template>
  <MultiSelectDropdown
    :model-value="value.values"
    :options="options"
    :label="filter.label"
    :searchable="filter.searchable"
    @update:model-value="emit('update', { ...value, values: $event })"
  />
</template>
