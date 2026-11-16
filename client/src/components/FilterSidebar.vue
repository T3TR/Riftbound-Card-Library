<script setup>
// Renders every sidebar filter from the registry with the control its `control` field names.
import { filters } from '../filters/index.js';
import MultiControl from './controls/MultiControl.vue';
import RangeControl from './controls/RangeControl.vue';
import PrintingsControl from './controls/PrintingsControl.vue';

const props = defineProps({
  values: { type: Object, required: true },
  optionsById: { type: Object, required: true },
  activeCount: { type: Number, default: 0 },
  resultCount: { type: Number, default: 0 },
});
const emit = defineEmits(['update', 'clear', 'done']);

const CONTROLS = { multi: MultiControl, range: RangeControl, printings: PrintingsControl };
const sidebarFilters = filters.filter((f) => f.placement !== 'toolbar' && CONTROLS[f.control]);

// Initial open state only (not reactive), so a section never snaps shut while in use.
// Long searchable lists start collapsed unless they already have a selection.
const initiallyOpen = Object.fromEntries(
  sidebarFilters.map((f) => [f.id, !f.searchable || f.isActive(props.values[f.id])]),
);
</script>

<template>
  <div class="filter-sidebar">
    <div class="sidebar-head">
      <h2>Filters</h2>
      <button v-if="activeCount" type="button" class="link-button" @click="emit('clear')">Clear all</button>
    </div>
    <details v-for="f in sidebarFilters" :key="f.id" class="filter-section" :open="initiallyOpen[f.id]">
      <summary>
        {{ f.label }}
        <span v-if="f.isActive(values[f.id])" class="active-dot" aria-label="active" />
      </summary>
      <component
        :is="CONTROLS[f.control]"
        :filter="f"
        :value="values[f.id]"
        :options="optionsById[f.id]"
        @update="emit('update', f.id, $event)"
      />
    </details>
    <!-- Narrow screens only: the sidebar sits above the grid, so offer a way back to the results. -->
    <button type="button" class="show-results" @click="emit('done')">
      Show {{ resultCount.toLocaleString() }} results
    </button>
  </div>
</template>
