<script setup>
// Renders every sidebar filter from the registry with the control its `control` field names.
// Always fully expanded: no collapsing sections.
import { filters } from '../filters/index.js';
import DropdownControl from './controls/DropdownControl.vue';
import IconToggleControl from './controls/IconToggleControl.vue';
import RangeControl from './controls/RangeControl.vue';
import PrintingsControl from './controls/PrintingsControl.vue';

defineProps({
  values: { type: Object, required: true },
  optionsById: { type: Object, required: true },
  activeCount: { type: Number, default: 0 },
});
const emit = defineEmits(['update', 'clear']);

const CONTROLS = {
  dropdown: DropdownControl,
  icons: IconToggleControl,
  range: RangeControl,
  printings: PrintingsControl,
};
const sidebarFilters = filters.filter((f) => f.placement !== 'toolbar' && CONTROLS[f.control]);
// Energy, Might and Power sit side by side to save space.
const isRange = (f) => f.control === 'range';
const rangeFilters = sidebarFilters.filter(isRange);
const firstRangeId = rangeFilters[0]?.id;
</script>

<template>
  <div class="filter-sidebar">
    <div class="sidebar-head">
      <h2>Filters</h2>
      <button v-if="activeCount" type="button" class="link-button" @click="emit('clear')">Clear all</button>
    </div>

    <template v-for="f in sidebarFilters" :key="f.id">
      <section v-if="!isRange(f)" class="filter-section">
        <h3 :id="`filter-${f.id}`" class="filter-label">
          {{ f.label }}
          <span v-if="f.isActive(values[f.id])" class="active-dot" aria-label="active" />
        </h3>
        <component
          :is="CONTROLS[f.control]"
          :filter="f"
          :value="values[f.id]"
          :options="optionsById[f.id]"
          @update="emit('update', f.id, $event)"
        />
      </section>

      <section v-else-if="f.id === firstRangeId" class="filter-section range-group">
        <div v-for="r in rangeFilters" :key="r.id" class="range-item">
          <h3 class="filter-label">
            {{ r.label }}
            <span v-if="r.isActive(values[r.id])" class="active-dot" aria-label="active" />
          </h3>
          <RangeControl :filter="r" :value="values[r.id]" :options="optionsById[r.id]" @update="emit('update', r.id, $event)" />
        </div>
      </section>
    </template>
  </div>
</template>
