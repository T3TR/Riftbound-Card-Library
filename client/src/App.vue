<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { cardStore } from './stores/cards.js';
import { glyphStore } from './stores/glyphs.js';
import { activeChips, applyFilters, defaultValues, filters } from './filters/index.js';
import { SORTS, sortCards } from './sorting.js';
import { readUrlState, writeUrlState } from './urlState.js';
import AppHeader from './components/AppHeader.vue';
import CardGrid from './components/CardGrid.vue';
import CardDetail from './components/CardDetail.vue';
import FilterSidebar from './components/FilterSidebar.vue';
import ActiveFilters from './components/ActiveFilters.vue';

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

onMounted(() => {
  cardStore.loadCards();
  glyphStore.loadGlyphs();
});
</script>

<template>
  <AppHeader
    :card-count="cards.length"
    :synced-at="state.meta?.syncedAt"
    :meta="state.meta"
    :syncing="state.syncing"
    @sync="cardStore.syncNow"
  />

  <div class="container layout">
    <aside class="sidebar" aria-label="Filters">
      <FilterSidebar
        :values="filterValues"
        :options-by-id="optionsById"
        :active-count="chips.length"
        @update="updateFilter"
        @clear="clearAll"
      />
    </aside>

    <main class="results">
      <div class="toolbar">
        <input
          v-model="filterValues.text.query"
          class="search"
          type="search"
          :placeholder="filterValues.text.nameOnly ? 'Search card names…' : 'Search card names and text…'"
          aria-label="Search cards"
        />
        <label class="inline-check">
          <input v-model="filterValues.text.nameOnly" type="checkbox" />
          Names only
        </label>
      </div>

      <div class="toolbar toolbar-secondary">
        <span class="result-count" aria-live="polite">
          {{ visibleCards.length.toLocaleString() }} {{ visibleCards.length === 1 ? 'card' : 'cards' }}
        </span>
        <div class="sort">
          <label for="sort-select">Sort</label>
          <select id="sort-select" v-model="sort">
            <option v-for="s in SORTS" :key="s.value" :value="s.value">{{ s.label }}</option>
          </select>
          <button
            type="button"
            class="dir-button"
            :aria-label="dir === 'asc' ? 'Ascending; switch to descending' : 'Descending; switch to ascending'"
            @click="dir = dir === 'asc' ? 'desc' : 'asc'"
          >
            {{ dir === 'asc' ? '↑' : '↓' }}
          </button>
        </div>
      </div>

      <ActiveFilters :chips="chips" @remove="updateFilter($event.filterId, $event.value)" @clear="clearAll" />

      <p v-if="state.error" class="error">{{ state.error }}</p>
      <p v-else-if="state.loading && !cards.length" class="status">Loading cards…</p>
      <p v-else-if="!visibleCards.length" class="status">No cards match these filters.</p>

      <CardGrid :cards="visibleCards" @select="selected = $event" />
    </main>
  </div>

  <footer class="app-footer">
    <div class="container">
      Riftbound Card Library was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by
      Riot Games. Riot Games does not endorse or sponsor this project.
    </div>
  </footer>

  <CardDetail
    v-if="selected"
    :card="selected"
    :printings="cardStore.printingsOf(selected)"
    @select="selected = $event"
    @close="selected = null"
  />
</template>
