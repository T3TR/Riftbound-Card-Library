<script setup>
// A multi-select filter as a dropdown, plus its match-mode switch if it has one.
import MultiSelectDropdown from './MultiSelectDropdown.vue';
import ModeSwitch from './ModeSwitch.vue';

const props = defineProps({
  filter: { type: Object, required: true },
  value: { type: Object, required: true }, // { values, mode }
  options: { type: Array, default: () => [] },
});
const emit = defineEmits(['update']);
</script>

<template>
  <div class="dropdown-control">
    <MultiSelectDropdown
      :model-value="value.values"
      :options="options"
      :label="filter.label"
      :searchable="filter.searchable"
      @update:model-value="emit('update', { ...value, values: $event })"
    />
    <ModeSwitch
      v-if="filter.modes"
      :modes="filter.modes"
      :mode="value.mode"
      :label="filter.label"
      @update="emit('update', { ...value, mode: $event })"
    />
  </div>
</template>
