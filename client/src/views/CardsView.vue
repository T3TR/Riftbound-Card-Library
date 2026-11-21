<script setup>
// The Cards tab: search, filters and the card grid.
import { galleryZoom } from '../library/cardZoom.js';
import { computed, defineAsyncComponent, reactive, ref, watch } from 'vue';
import { cardStore } from '../stores/cards.js';
import { activeChips, applyFilters, defaultValues, filters } from '../filters/index.js';
import { sortCards } from '../sorting.js';
import { readUrlState, writeUrlState } from '../urlState.js';
import CardGrid from '../components/CardGrid.vue';
// The detail panel isn't needed for the first paint: load it the first time a card opens.
const CardDetail = defineAsyncComponent(() => import('../components/CardDetail.vue'));
const AddToLibrary = defineAsyncComponent(() => import('../components/AddToLibrary.vue'));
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
// Typing filters after a short pause, so a fast typist doesn't re-filter (and re-render
// up to ~1,100 tiles) on every keystroke. Clearing the search and the Names-only box
// apply at once.
const SEARCH_DELAY_MS = 120;
const appliedText = ref({ ...filterValues.text });
let searchTimer = null;
watch(
  () => [filterValues.text.query, filterValues.text.nameOnly],
  ([query, nameOnly], [, prevNameOnly]) => {
    clearTimeout(searchTimer);
    const now = !query.trim() || nameOnly !== prevNameOnly;
    const apply = () => (appliedText.value = { query, nameOnly });
    if (now) apply();
    else searchTimer = setTimeout(apply, SEARCH_DELAY_MS);
  },
);
// Built without reading filterValues.text, so a keystroke alone doesn't recompute the list.
const appliedValues = computed(() =>
  Object.fromEntries(filters.map((f) => [f.id, f.id === 'text' ? appliedText.value : filterValues[f.id]])),
);
const visibleCards = computed(() => sortCards(applyFilters(cards.value, appliedValues.value), sort.value, dir.value));
const chips = computed(() => activeChips(filterValues, optionsById.value));

const selected = ref(null);

// The tiles' "+": add a card to a deck or group
const adding = ref(null); // { card, el: the + button }
const toast = ref('');
let toastTimer = 0;
function added(message) {
  adding.value = null;
  toast.value = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.value = ''), 3500);
}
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

    <CardGrid :cards="visibleCards" :zoom="galleryZoom" preview @select="selected = $event" @add="adding = $event" />
  </main>

  <CardDetail
    v-if="selected"
    :card="selected"
    :printings="cardStore.printingsOf(selected)"
    @select="selected = $event"
    @close="selected = null"
  />
  <AddToLibrary v-if="adding" :card="adding.card" :anchor="adding.el" collection @close="adding = null" @done="added" />
  <p v-if="toast" class="toast" role="status">{{ toast }}</p>
</template>
