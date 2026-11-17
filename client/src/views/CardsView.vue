<script setup>
// The Cards tab: search, filters and the card grid.
import { computed, reactive, ref, watch } from 'vue';
import { cardStore } from '../stores/cards.js';
import { activeChips, applyFilters, defaultValues, filters } from '../filters/index.js';
import { sortCards } from '../sorting.js';
import { readUrlState, writeUrlState } from '../urlState.js';
import CardGrid from '../components/CardGrid.vue';
import CardDetail from '../components/CardDetail.vue';
import FilterBar from '../components/FilterBar.vue';

const { state, cards, ctx } = cardStore;

// --- filter + sort state (initialised from the URL) -----------------------------
const initial = readUrlState();
const filterValues = reactive(initial.values);
const sort = ref(initial.sort);
const dir = ref(initial.dir);

watch([filterValues, sort, dir], () => writeUrlState(filterValues, sort.value, dir.value), { deep: true });
writeUrlState(filterValues, sort.value, dir.value); // normalise the URL on load (drops unknown or old params)

function updateFilter(id, value) {
  filterValues[id] = value;
}
function clearAll() {
  const nameOnly = filterValues.text.nameOnly; // a preference, not a filter
  Object.assign(filterValues, defaultValues());
  filterValues.text.nameOnly = nameOnly;
}

// --- derived data ------------------------------------------------------------------
// Options depend only on the loaded data, not on the current filters.
const optionsById = computed(() =>
  Object.fromEntries(filters.filter((f) => f.options).map((f) => [f.id, f.options(ctx.value)])),
);
const visibleCards = computed(() => sortCards(applyFilters(cards.value, filterValues), sort.value, dir.value));
const chips = computed(() => activeChips(filterValues, optionsById.value));

const selected = ref(null);
</script>

<template>
  <FilterBar
    v-model:sort="sort"
    v-model:dir="dir"
    :values="filterValues"
    :options-by-id="optionsById"
    :chips="chips"
    :result-count="visibleCards.length"
    @update="updateFilter"
    @remove="updateFilter($event.filterId, $event.value)"
    @clear="clearAll"
  />

  <main class="container results">
    <p v-if="state.error" class="error">{{ state.error }}</p>
    <p v-else-if="state.loading && !cards.length" class="status">Loading cards…</p>
    <p v-else-if="!visibleCards.length" class="status">No cards match these filters.</p>

    <CardGrid :cards="visibleCards" @select="selected = $event" />
  </main>

  <CardDetail
    v-if="selected"
    :card="selected"
    :printings="cardStore.printingsOf(selected)"
    @select="selected = $event"
    @close="selected = null"
  />
</template>
