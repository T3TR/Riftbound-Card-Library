<script setup>
// The Card Gallery's bar (a PageBar): title, search, the domain runes (+ And/Or / Exactly
// toggle) and the Filters label, whose hover panel holds the rest in registry order:
// Type, Supertype, Keyword, Tag, Energy, Power, Might, Set, Rarity, Printings.
// Second row: the active filter chips on the left, the card count, zoom and sort on the
// right (they wrap below the chips on narrow screens).
import ZoomControl from './ZoomControl.vue';
import { computed } from 'vue';
import { filters } from '../filters/index.js';
import { SORTS } from '../sorting.js';
import DropdownControl from './controls/DropdownControl.vue';
import IconToggleControl from './controls/IconToggleControl.vue';
import StatControl from './controls/StatControl.vue';
import PrintingsControl from './controls/PrintingsControl.vue';
import ActiveFilters from './ActiveFilters.vue';
import PageBar from './PageBar.vue';
import FilterSection from './FilterSection.vue';
import SortControl from './SortControl.vue';

const props = defineProps({
  values: { type: Object, required: true },
  optionsById: { type: Object, required: true },
  chips: { type: Array, default: () => [] },
  resultCount: { type: Number, default: 0 },
  sort: { type: String, required: true },
  dir: { type: String, required: true },
});
const emit = defineEmits(['update', 'clear', 'remove', 'update:sort', 'update:dir']);

// Controls for the panel's filters (Domain's icon toggles sit in the bar row).
const CONTROLS = { dropdown: DropdownControl, stat: StatControl, printings: PrintingsControl };
const domain = filters.find((f) => f.id === 'domain');
const panelFilters = filters.filter((f) => f.placement !== 'toolbar' && f.id !== 'domain' && CONTROLS[f.control]);
const panelActiveCount = computed(() => panelFilters.filter((f) => f.isActive(props.values[f.id])).length);
</script>

<template>
  <PageBar title="Card Gallery" :active-count="panelActiveCount">
    <div class="bar-search">
      <input
        :value="values.text.query"
        class="search"
        type="search"
        :placeholder="values.text.nameOnly ? 'Search card names…' : 'Search names and text, &quot;exact phrase&quot;…'"
        title='Words can appear anywhere; text in "double quotes" must appear exactly as written, e.g. deal "3 damage"'
        aria-label="Search cards"
        @input="emit('update', 'text', { ...values.text, query: $event.target.value })"
      />
      <label class="inline-check">
        <input
          type="checkbox"
          :checked="values.text.nameOnly"
          @change="emit('update', 'text', { ...values.text, nameOnly: $event.target.checked })"
        />
        Names only
      </label>
    </div>

    <IconToggleControl
      class="bar-domain"
      :filter="domain"
      :value="values.domain"
      :options="optionsById.domain"
      @update="emit('update', 'domain', $event)"
    />

    <template #panel>
      <FilterSection
        v-for="f in panelFilters"
        :key="f.id"
        :class="`filter-${f.control}`"
        :label="f.label"
        :label-id="`filter-label-${f.id}`"
        :active="f.isActive(values[f.id])"
      >
        <component
          :is="CONTROLS[f.control]"
          :filter="f"
          :value="values[f.id]"
          :options="optionsById[f.id]"
          @update="emit('update', f.id, $event)"
        />
      </FilterSection>
    </template>

    <!-- Count, zoom and sort: on the top row at the far right when there's room; flex-wrap moves
         them onto their own line (still right-aligned) when there isn't -->
    <template #after>
      <div class="bar-results">
        <span class="result-count" aria-live="polite">
          {{ resultCount.toLocaleString() }} {{ resultCount === 1 ? 'card' : 'cards' }}
        </span>
        <ZoomControl />
        <SortControl :sorts="SORTS" :sort="sort" :dir="dir" @update:sort="emit('update:sort', $event)" @update:dir="emit('update:dir', $event)" />
      </div>
    </template>

    <!-- Active filters, on a row of their own under the bar (only when there are any) -->
    <template v-if="chips.length" #end>
      <ActiveFilters class="bar-chips" :chips="chips" @remove="emit('remove', $event)" @clear="emit('clear')" />
    </template>
  </PageBar>
</template>
