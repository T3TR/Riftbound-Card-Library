<script setup>
// The Collection page (#/collection). No header: top to bottom,
//   My Collection: total cards and the TCGplayer / Cardmarket value of everything;
//   Showcase: the most valuable printings (preferences: domains, how many, market);
//   Pet cards: favourites, dragged in from the showcase or the collection grid;
//   a sticky search and filters bar (Search the collection, or Add: find any card by
//   name and add it); then the collection grid, in the order cards were added.
// Cards are added only here (Add mode) and from the + on the Cards page tiles.
import { matchesSearch } from '../filters/searchQuery.js';
import { computed, defineAsyncComponent, onMounted, reactive, ref } from 'vue';
import { cardStore } from '../stores/cards.js';
import { collectionStore } from '../stores/collection.js';
import domainFilter from '../filters/domain.js';
import energyFilter from '../filters/energy.js';
import setFilter from '../filters/set.js';
import { formatEur, formatUsd } from '../prices.js';
import {
  PRINTING_OPTIONS,
  SORTS,
  addPet,
  addToCollection,
  collectionOptions,
  collectionTotals,
  defaultFilters,
  filterCollection,
  movePet,
  removeEntry,
  removePet,
  setQuantity,
  showcase,
  sortCollection,
} from '../library/collection.js';
import CardGrid from '../components/CardGrid.vue';
import DeckTile from '../components/DeckTile.vue';
import ShowcasePrefs from '../components/ShowcasePrefs.vue';
import DropdownControl from '../components/controls/DropdownControl.vue';
import IconToggleControl from '../components/controls/IconToggleControl.vue';
import StatControl from '../components/controls/StatControl.vue';
const CardDetail = defineAsyncComponent(() => import('../components/CardDetail.vue'));

onMounted(() => collectionStore.init());

const lookup = computed(() => new Map(cardStore.cards.value.map((c) => [c.id, c])));
const col = computed(() => collectionStore.state.data);
const update = (next) => collectionStore.update(next);
const qtyMap = computed(() => new Map(col.value.entries.map((e) => [e.id, e.qty])));
const qty = (card) => qtyMap.value.get(card.id) ?? 0;

const totals = computed(() => collectionTotals(col.value, lookup.value));
const opts = computed(() => collectionOptions(col.value, lookup.value, cardStore.ctx.value));
const pricesOn = computed(() => Boolean(cardStore.state.meta?.prices?.enabled));
const status = computed(() => ({ saving: 'Saving…', saved: 'Saved', error: collectionStore.state.error ?? 'Not saved', loading: 'Loading…' })[collectionStore.state.status] ?? '');

const toast = ref('');
let toastTimer = 0;
function say(text) {
  toast.value = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.value = ''), 3000);
}

// --- showcase ------------------------------------------------------------------------------------
const prefsOpen = ref(false);
const showcaseCards = computed(() => showcase(col.value, lookup.value, col.value.prefs).map((s) => s.card));
const setPrefs = (prefs) => update({ ...col.value, prefs });
const showcaseTitle = computed(() => {
  const p = col.value.prefs;
  const domains = p.showcaseDomains.values.length ? ` · ${p.showcaseDomains.values.join(p.showcaseDomains.mode === 'exact' ? ' + ' : ', ')}` : '';
  return `Top ${p.showcaseCount} by ${p.showcaseMarket === 'eur' ? 'Cardmarket' : 'TCGplayer'}${domains}`;
});

// --- pets (drag from the showcase or the grid; reorder within) ---------------------------------------
const drag = ref(null); // { id, from: 'grid' | 'pet' }
const petOver = ref(false);
function startDrag({ card, event }) {
  drag.value = { id: card.id, from: 'grid' };
  event.dataTransfer.effectAllowed = 'copyMove';
  event.dataTransfer.setData('text/plain', card.id);
}
function startPetDrag(event, id) {
  drag.value = { id, from: 'pet' };
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', id);
}
const endDrag = () => {
  drag.value = null;
  petOver.value = false;
};
function onPetOver(e) {
  if (!drag.value) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = drag.value.from === 'pet' ? 'move' : 'copy';
  petOver.value = true;
}
function onPetDrop(e, index = Infinity) {
  e.preventDefault();
  e.stopPropagation();
  const d = drag.value;
  endDrag();
  if (!d) return;
  const r = d.from === 'pet' ? movePet(col.value, d.id, index) : addPet(col.value, d.id, index);
  if (r.error) say(r.error);
  else update(r.collection);
}
const pets = computed(() => col.value.pets.map((id) => ({ id, card: lookup.value.get(id) ?? null })));

// --- search / add bar ----------------------------------------------------------------------------------
const mode = ref('search'); // 'search' the collection | 'add' cards to it
const filters = reactive(defaultFilters());
const sort = ref('added');
const dir = ref('asc');
// Price and quantity are minimums ("at least"): counters without the =/≥/≤ buttons
const priceFilter = { id: 'cprice', label: 'Min price', ops: energyFilter.ops };
const qtyFilter = { id: 'cqty', label: 'Min quantity', ops: energyFilter.ops };
const printingFilter = { id: 'cprinting', label: 'Printing', searchable: false };
const filtersActive = computed(
  () =>
    filters.query.trim() ||
    filters.domain.values.length ||
    filters.set.values.length ||
    filters.printing.values.length ||
    filters.price.n !== null ||
    filters.quantity.n !== null,
);
function clearFilters() {
  Object.assign(filters, defaultFilters());
}

const items = computed(() => sortCollection(filterCollection(col.value, lookup.value, filters), sort.value, dir.value));
const gridCards = computed(() => items.value.map((i) => i.card));
// "12 cards (8 printings)" for what the filters show
const shownCount = computed(() => ({ cards: items.value.reduce((n, i) => n + i.entry.qty, 0), printings: items.value.length }));
const unknown = computed(() => col.value.entries.filter((e) => !lookup.value.has(e.id)));

// Add mode: any printing, by name (the same text as Search, so switching keeps it)
const ADD_PAGE = 60;
const addShown = ref(ADD_PAGE);
const addResults = computed(() => {
  const q = filters.query.trim().toLowerCase();
  if (q.length < 2) return [];
  return cardStore.cards.value.filter((c) => matchesSearch(c._n.name, q, { words: 'together' }) && c._n.supertype !== 'Token');
});
const addVisible = computed(() => addResults.value.slice(0, addShown.value));
function addCopies(card, n = 1) {
  update(addToCollection(col.value, card.id, n));
  say(`Added ${n > 1 ? `${n}× ` : ''}${card.name} to your collection (${qty(card)} owned)`);
}

// --- quantities ------------------------------------------------------------------------------------------
const inc = (card) => update(addToCollection(col.value, card.id, 1));
const dec = (card) => update(setQuantity(col.value, card.id, qty(card) - 1)); // 1 → 0 removes it
function removeAll(card) {
  if (window.confirm(`Remove all ${qty(card)} of ${card.name} from your collection?`)) update(removeEntry(col.value, card.id));
}
const removeUnknown = (id) => update(removeEntry(col.value, id));

const selected = ref(null);
</script>

<template>
  <main class="container collection-page">
    <!-- My Collection: totals -->
    <section class="collection-head">
      <h1 class="item-title">My Collection</h1>
      <div class="collection-stats">
        <span class="collection-stat"><b>{{ totals.count.toLocaleString() }}</b> cards <small>({{ totals.distinct.toLocaleString() }} printings)</small></span>
        <template v-if="pricesOn">
          <span class="deck-total"><img src="/brand/tcgplayer.png" alt="" width="18" height="18" />TCGplayer <small>market</small> <b>{{ formatUsd(totals.usd) }}</b></span>
          <span class="deck-total"><img src="/brand/cardmarket.png" alt="" width="18" height="18" />Cardmarket <small>low</small> <b>{{ formatEur(totals.eur) }}</b></span>
          <span v-if="totals.missingUsd || totals.missingEur" class="deck-note">Without a price: {{ totals.missingUsd }} on TCGplayer, {{ totals.missingEur }} on Cardmarket</span>
        </template>
        <span :class="['deck-status', collectionStore.state.status]" role="status">{{ status }}</span>
      </div>
    </section>

    <!-- Showcase -->
    <section class="collection-panel showcase" aria-labelledby="showcase-title">
      <div class="panel-head">
        <h2 id="showcase-title">Showcase</h2>
        <span class="deck-count">{{ showcaseTitle }}</span>
        <div class="showcase-prefs-wrap">
          <button
            type="button"
            class="showcase-prefs-button"
            aria-label="Showcase preferences"
            title="Preferences"
            :aria-expanded="prefsOpen ? 'true' : 'false'"
            @click="prefsOpen = !prefsOpen"
          >
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M2.5 4h11M2.5 8h11M2.5 12h11" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
              <circle cx="5.5" cy="4" r="1.6" fill="var(--surface)" stroke="currentColor" stroke-width="1.4" />
              <circle cx="10.5" cy="8" r="1.6" fill="var(--surface)" stroke="currentColor" stroke-width="1.4" />
              <circle cx="7" cy="12" r="1.6" fill="var(--surface)" stroke="currentColor" stroke-width="1.4" />
            </svg>
          </button>
          <ShowcasePrefs v-if="prefsOpen" :prefs="col.prefs" :domain-options="opts.domain" @update="setPrefs" @close="prefsOpen = false" />
        </div>
      </div>
      <CardGrid
        v-if="showcaseCards.length"
        class="showcase-grid"
        :cards="showcaseCards"
        :count-of="qty"
        :count-title="(c) => `${qty(c)} owned`"
        :add-button="false"
        draggable
        @drag="startDrag"
        @dragend="endDrag"
        @select="selected = $event"
      />
      <p v-else class="status">{{ col.entries.length ? 'No priced cards match these preferences.' : 'Your most valuable cards will show here.' }}</p>
    </section>

    <!-- Pet cards -->
    <section
      :class="['collection-panel', 'pets', { 'drop-ok': petOver }]"
      aria-labelledby="pets-title"
      @dragover="onPetOver"
      @dragleave="(e) => !e.currentTarget.contains(e.relatedTarget) && (petOver = false)"
      @drop="onPetDrop($event)"
    >
      <div class="panel-head">
        <h2 id="pets-title">Pet cards</h2>
        <span class="deck-count">{{ pets.length }}</span>
      </div>
      <div v-if="pets.length" class="pet-row">
        <DeckTile
          v-for="(p, i) in pets"
          :key="p.id"
          :card="p.card"
          :id="p.id"
          :qty="1"
          draggable="true"
          @dragstart="startPetDrag($event, p.id)"
          @dragend="endDrag"
          @dragover="onPetOver"
          @drop="onPetDrop($event, i)"
          @open="p.card && (selected = p.card)"
        >
          <button type="button" class="tile-action" :title="`Remove ${p.card?.name ?? 'this card'} from your pets`" @click="update(removePet(col, p.id))">×</button>
        </DeckTile>
      </div>
      <p v-else class="pets-empty">Drag cards here</p>
    </section>

    <!-- The collection section: the sticky search and filters bar, then the grid (the jump buttons work within it) -->
    <section class="collection-section" aria-label="Your collection">
    <div class="collection-bar">
      <div class="collection-bar-row">
        <div class="segmented" role="group" aria-label="Search or add">
          <button type="button" :class="{ active: mode === 'search' }" :aria-pressed="mode === 'search'" @click="mode = 'search'">Search</button>
          <button type="button" :class="{ active: mode === 'add' }" :aria-pressed="mode === 'add'" @click="mode = 'add'">Add</button>
        </div>
        <!-- One text for both modes: switching keeps what's typed -->
        <input
          v-model="filters.query"
          type="search"
          class="search"
          :placeholder="mode === 'search' ? 'Search your collection…' : 'Find any card to add…'"
          :aria-label="mode === 'search' ? 'Search your collection' : 'Find a card to add, by name'"
          @input="addShown = ADD_PAGE"
        />
        <span class="collection-count" role="status">
          <template v-if="mode === 'search'"><b>{{ shownCount.cards.toLocaleString() }}</b> cards <small>({{ shownCount.printings.toLocaleString() }} printings)</small></template>
          <template v-else-if="filters.query.trim().length >= 2"><b>{{ addResults.length.toLocaleString() }}</b> printings found</template>
        </span>
        <button v-if="mode === 'search' && filtersActive" type="button" class="link-button" @click="clearFilters">Clear</button>
        <template v-if="mode === 'search'">
          <IconToggleControl class="bar-domain" :filter="domainFilter" :value="filters.domain" :options="opts.domain" @update="filters.domain = $event" />
          <div class="collection-filter">
            <label class="filter-label" for="stat-cprice">Min price ($)</label>
            <StatControl :filter="priceFilter" :value="filters.price" :options="opts.price" :show-ops="false" @update="filters.price = $event" />
          </div>
          <div class="collection-filter">
            <label class="filter-label" for="stat-cqty">Min qty</label>
            <StatControl :filter="qtyFilter" :value="filters.quantity" :options="opts.quantity" :show-ops="false" @update="filters.quantity = $event" />
          </div>
          <div class="collection-filter wide">
            <span class="filter-label">Set</span>
            <DropdownControl :filter="setFilter" :value="filters.set" :options="opts.set" @update="filters.set = $event" />
          </div>
          <div class="collection-filter wide">
            <span class="filter-label">Printing</span>
            <DropdownControl :filter="printingFilter" :value="filters.printing" :options="PRINTING_OPTIONS" @update="filters.printing = $event" />
          </div>
          <div class="collection-filter sort-end">
            <span class="filter-label">Sort</span>
            <div class="sort">
              <select v-model="sort" aria-label="Sort by">
                <option v-for="s in SORTS" :key="s.value" :value="s.value">{{ s.label }}</option>
              </select>
              <button type="button" class="dir-button" :aria-label="dir === 'asc' ? 'Ascending' : 'Descending'" :title="dir === 'asc' ? 'Ascending' : 'Descending'" @click="dir = dir === 'asc' ? 'desc' : 'asc'">
                {{ dir === 'asc' ? '↑' : '↓' }}
              </button>
            </div>
          </div>
        </template>
      </div>
      <p v-if="mode === 'add'" class="deck-hint">Any printing: click + to add a copy (click again for more). The number shows how many you own.</p>
    </div>

    <p v-if="toast" class="toast" role="status">{{ toast }}</p>

    <!-- Add mode: results from all cards -->
    <div v-if="mode === 'add'" class="collection-grid" aria-label="Cards to add">
      <p v-if="filters.query.trim().length < 2" class="status">Type at least two letters of a card name.</p>
      <p v-else-if="!addResults.length" class="status">No cards match.</p>
      <CardGrid v-else :cards="addVisible" :count-of="qty" :count-title="(c) => `${qty(c)} owned`" :add-button="false" @select="selected = $event">
        <template #actions="{ card }">
          <span v-if="qty(card)" class="owned">{{ qty(card) }} owned</span>
          <button type="button" class="tile-action add" :title="`Add ${card.name} to your collection`" @click="addCopies(card)">+ Add</button>
        </template>
      </CardGrid>
      <button v-if="addResults.length > addShown" type="button" class="deck-button more" @click="addShown += ADD_PAGE">Show more ({{ addResults.length - addShown }})</button>
    </div>

    <!-- The collection -->
    <div v-else class="collection-grid">
      <p v-if="collectionStore.state.status === 'loading' && !collectionStore.state.loaded" class="status">Loading your collection…</p>
      <p v-else-if="!col.entries.length" class="status">
        Your collection is empty. Add cards with the + on a card in Cards, or switch the search to
        <button type="button" class="link-button" @click="mode = 'add'">Add</button>.
      </p>
      <p v-else-if="!items.length" class="status">No cards in your collection match these filters.</p>
      <CardGrid
        v-else
        :cards="gridCards"
        :count-of="qty"
        :count-title="(c) => `${qty(c)} owned`"
        :add-button="false"
        draggable
        @drag="startDrag"
        @dragend="endDrag"
        @select="selected = $event"
      >
        <template #actions="{ card }">
          <button type="button" class="tile-action" :title="qty(card) > 1 ? 'One fewer' : 'Remove from your collection'" @click="dec(card)">−</button>
          <span class="qty-value" :aria-label="`${qty(card)} owned`">{{ qty(card) }}</span>
          <button type="button" class="tile-action" title="One more" @click="inc(card)">+</button>
          <button type="button" class="tile-action remove" title="Remove all copies" @click="removeAll(card)">×</button>
        </template>
      </CardGrid>
      <div v-if="unknown.length" class="collection-unknown">
        <p class="deck-note">{{ unknown.length }} printing{{ unknown.length === 1 ? ' is' : 's are' }} no longer in the card data (kept in your collection):</p>
        <span v-for="e in unknown" :key="e.id" class="unknown-entry">
          {{ e.id }} ×{{ e.qty }} <button type="button" class="link-button" @click="removeUnknown(e.id)">remove</button>
        </span>
      </div>
    </div>
    </section>

    <CardDetail v-if="selected" :card="selected" :printings="cardStore.printingsOf(selected)" @select="selected = $event" @close="selected = null" />
  </main>
</template>
