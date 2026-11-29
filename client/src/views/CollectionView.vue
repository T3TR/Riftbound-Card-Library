<script setup>
// The Collection page (#/collection). No header: top to bottom,
//   My Collection: total cards and the TCGplayer / Cardmarket value of everything;
//   Showcase: the most valuable printings (preferences: domains, how many, market);
//   Pet cards: favourites, dragged in from the showcase or the collection grid;
//   a sticky search and filters bar like the Card Gallery's (Search the collection, or Add:
//   find any card by name and add it; the other filters in its Filters hover panel); then
//   the collection grid, in the order cards were added.
// Cards are added only here (Add mode) and from the + on the Cards page tiles.
import { languageStore } from '../stores/languages.js';
import { matchesSearch } from '../filters/searchQuery.js';
import { computed, defineAsyncComponent, onMounted, reactive, ref, watch } from 'vue';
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
  addTiles,
  addToCollection,
  copyView,
  collectionOptions,
  finishFor,
  foilOnly,
  entryKey,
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
import PageBar from '../components/PageBar.vue';
import FilterSection from '../components/FilterSection.vue';
import SortControl from '../components/SortControl.vue';
const CardDetail = defineAsyncComponent(() => import('../components/CardDetail.vue'));

onMounted(() => {
  collectionStore.init();
  languageStore.load();
});

const lookup = computed(() => new Map(cardStore.cards.value.map((c) => [c.id, c])));
const col = computed(() => collectionStore.state.data);
const update = (next) => collectionStore.update(next);
// Quantities per entry (a printing's normal and foil copies are separate tiles) and per printing
const qtyMap = computed(() => new Map(col.value.entries.map((e) => [entryKey(e.id, e.foil, e.lang), e.qty])));
const ownedMap = computed(() => {
  const m = new Map();
  for (const e of col.value.entries) m.set(e.id, (m.get(e.id) ?? 0) + e.qty);
  return m;
});
const qty = (card) => ownedMap.value.get(card.id) ?? 0; // every copy, normal and foil
const entryQty = (card) => qtyMap.value.get(entryKey(card.id, Boolean(card._foil), card._lang)) ?? 0;
// The quantity bubble under a tile's tags (×1 too): the copies of that tile's finish
const entryBubbles = (card) => {
  const n = entryQty(card);
  return n ? [{ label: `×${n}`, title: `${n} owned${card._foil ? ' (foil)' : ''}` }] : [];
};
// A copy's tile: its finish and language (that language's image when OpenRift has one; else the
// English image)
const copyOf = (card, foil, lang) => copyView(card, { foil, lang, image: languageStore.imageFor(card.id, lang) });
const view = (card, entry) => copyOf(card, Boolean(entry?.foil), entry?.lang);
// Languages: English (the default) and those with images
const languages = computed(() => languageStore.state.value.languages);
const langLabel = (code) => languageStore.info(code)?.label ?? code;

const totals = computed(() => collectionTotals(col.value, lookup.value));
// The Min price filter and the price sort use one market, kept with the collection's prefs
const priceMarket = computed(() => (col.value.prefs?.priceMarket === 'eur' ? 'eur' : 'usd'));
const setPriceMarket = (m) => m !== priceMarket.value && update({ ...col.value, prefs: { ...col.value.prefs, priceMarket: m } });
const opts = computed(() => collectionOptions(col.value, lookup.value, cardStore.ctx.value, priceMarket.value));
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
const showcaseCards = computed(() => showcase(col.value, lookup.value, col.value.prefs).map((s) => view(s.card, s.entry)));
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
// A pet shimmers when its copies are all foil
const petFoil = (id) => !qtyMap.value.has(entryKey(id, false)) && qtyMap.value.has(entryKey(id, true));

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
// The filters in the bar's Filters panel that are set (its badge)
const panelActiveCount = computed(
  () =>
    [filters.price.n !== null, filters.quantity.n !== null, filters.set.values.length, filters.lang !== 'all', filters.printing.values.length].filter(Boolean)
      .length,
);
function clearFilters() {
  Object.assign(filters, defaultFilters());
}

const items = computed(() => sortCollection(filterCollection(col.value, lookup.value, filters, priceMarket.value), sort.value, dir.value, priceMarket.value));
const gridCards = computed(() => items.value.map((i) => view(i.card, i.entry)));
// "12 cards (8 printings)" for what the filters show
const shownCount = computed(() => ({ cards: items.value.reduce((n, i) => n + i.entry.qty, 0), printings: items.value.length }));
const unknown = computed(() => col.value.entries.filter((e) => !lookup.value.has(e.id)));

// Add mode: any printing, by name (the same text as Search, so switching keeps it)
const ADD_PAGE = 60;
const addShown = ref(ADD_PAGE);
const addResults = computed(() => {
  const q = filters.query.trim().toLowerCase();
  if (q.length < 2) return [];
  return cardStore.cards.value.filter((c) => matchesSearch(c._n.name, q, { words: 'together' }) && c._n.supertype !== 'Token' && (addPromo.value || !c._n.isPromo));
});
const addFoil = ref(false); // Add mode: clicks add foil copies
const addPromo = ref(false); // Add mode: list promo printings too (most are foil only, so they add as foil)
const addLang = ref('en'); // Add mode: the language of the copies added
// One tile per finish: a printing owned in both shows a regular and a foil tile (the foil one
// shimmers); an unowned one shows the finish a click would add (the Foil tick; Rare and above
// are always foil). Each tile adds a copy of its own finish.
const addVisible = computed(() =>
  addTiles(
    addResults.value.slice(0, addShown.value),
    addFoil.value,
    (id, foil) => qtyMap.value.get(entryKey(id, foil, addLang.value)) ?? 0,
    (c, foil) => copyOf(c, foil, addLang.value),
  ),
);
function addCopies(card, n = 1) {
  const foil = Boolean(card._foil) || finishFor(card, false); // the tile's finish (Rare and above are always foil)
  const lang = card._lang ?? 'en'; // and its language
  update(addToCollection(col.value, card.id, n, new Date(), foil, lang));
  const regular = qtyMap.value.get(entryKey(card.id, false, lang)) ?? 0;
  const foils = qtyMap.value.get(entryKey(card.id, true, lang)) ?? 0;
  const inLang = lang === 'en' ? '' : ` (${langLabel(lang)})`;
  say(`${card.name}${foil ? ' (foil)' : ''}${inLang}: ×${foil ? foils : regular}`);
}

// Add mode: focusing the search clears it, and Ctrl+Z (Cmd+Z) straight after brings the text back
const searchEl = ref(null);
let cleared = null; // the text a focus cleared, until something is typed
function onSearchFocus() {
  if (mode.value !== 'add' || !filters.query) return;
  cleared = filters.query;
  filters.query = '';
  addShown.value = ADD_PAGE;
}
function onSearchKey(e) {
  if (cleared === null || filters.query !== '' || e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey) return;
  e.preventDefault();
  filters.query = cleared;
  cleared = null;
}
watch(mode, () => (cleared = null));

// --- clicks on a collection tile (Search and Add) ------------------------------------------------------
// One place decides which click does what: swap these two to swap the buttons
const TILE_CLICKS = { primary: 'add', secondary: 'remove' }; // left click, right click
const CLICK_HELP = { add: 'add a copy', remove: 'remove a copy' };
const tileTitle = `Click: ${CLICK_HELP[TILE_CLICKS.primary]} · Right-click: ${CLICK_HELP[TILE_CLICKS.secondary]} · Shift+click: details`;
function tileAction(action, card) {
  if (action === 'add') return addCopies(card);
  if (action === 'remove') return removeOne(card);
}
// Left click (Shift+click opens the card's details) and right click
function onTileClick(card, e) {
  if (e?.shiftKey) {
    selected.value = card;
    return;
  }
  tileAction(TILE_CLICKS.primary, card);
}
const onTileSecondary = (card) => tileAction(TILE_CLICKS.secondary, card);
// One copy fewer of the tile's finish and language; the last one removes the entry (in Add the
// tile stays, to add again; in Search it goes)
function removeOne(card) {
  const n = entryQty(card);
  if (!n) return;
  update(setQuantity(col.value, card.id, n - 1, foilOf(card), card._lang));
  const inLang = card._lang ? ` (${langLabel(card._lang)})` : '';
  say(n > 1 ? `${card.name}${card._foil ? ' (foil)' : ''}${inLang}: ×${n - 1}` : `Removed ${card.name}${card._foil ? ' (foil)' : ''}${inLang} from your collection`);
}

// --- quantities ------------------------------------------------------------------------------------------
const foilOf = (card) => Boolean(card._foil);
// Remove all: asked on the tile itself (Remove / Keep), not in a browser dialog
const confirming = ref(null); // the entry key being confirmed
function removeAll(card) {
  update(removeEntry(col.value, card.id, foilOf(card), card._lang));
  confirming.value = null;
  say(`Removed ${card.name}${card._foil ? ' (foil)' : ''} from your collection`);
}
const removeUnknown = (id) => update(removeEntry(col.value, id));

const selected = ref(null);
</script>

<template>
  <!-- My Collection: totals -->
  <PageBar title="My Collection" :sticky="false" class="collection-head">
    <div class="collection-stats">
      <span class="collection-stat"><b>{{ totals.count.toLocaleString() }}</b> cards <small>({{ totals.distinct.toLocaleString() }} printings)</small></span>
      <template v-if="pricesOn">
        <span class="deck-total"><img src="/brand/tcgplayer.png" alt="" width="18" height="18" />TCGplayer <small>market</small> <b>{{ formatUsd(totals.usd) }}</b></span>
        <span class="deck-total"><img src="/brand/cardmarket.png" alt="" width="18" height="18" />Cardmarket <small>low</small> <b>{{ formatEur(totals.eur) }}</b></span>
        <span v-if="totals.missingUsd || totals.missingEur" class="deck-note">Without a price: {{ totals.missingUsd }} on TCGplayer, {{ totals.missingEur }} on Cardmarket</span>
      </template>
      <span :class="['deck-status', collectionStore.state.status]" role="status">{{ status }}</span>
    </div>
  </PageBar>

  <main class="container collection-page">
    <!-- Showcase -->
    <section class="collection-panel showcase" aria-labelledby="showcase-title">
      <div class="panel-head section-head">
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
        :legality="false"
        v-if="showcaseCards.length"
        class="showcase-grid"
        :cards="showcaseCards"
        :bubbles-of="entryBubbles"
        :add-button="false"
        preview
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
      <div class="panel-head section-head">
        <h2 id="pets-title">Pet cards</h2>
        <span class="deck-count">{{ pets.length }}</span>
      </div>
      <div v-if="pets.length" class="pet-row">
        <DeckTile
          v-for="(p, i) in pets"
          :legality="false"
          :key="p.id"
          :card="p.card"
          :id="p.id"
          :qty="1"
          :foil="petFoil(p.id)"
          preview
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

  </main>

  <!-- The collection section: the sticky search and filters bar, then the grid (the jump buttons work within it) -->
  <section class="collection-section" aria-label="Your collection">
    <PageBar :active-count="mode === 'search' ? panelActiveCount : 0">
      <div class="segmented" role="group" aria-label="Search or add">
        <button type="button" :class="{ active: mode === 'search' }" :aria-pressed="mode === 'search'" @click="mode = 'search'">Search</button>
        <button type="button" :class="{ active: mode === 'add' }" :aria-pressed="mode === 'add'" @click="mode = 'add'">Add</button>
      </div>
      <!-- One text for both modes: switching keeps what's typed -->
      <input
        ref="searchEl"
        v-model="filters.query"
        type="search"
        class="search collection-search"
        :placeholder="mode === 'search' ? 'Search your collection…' : 'Find any card to add…'"
        :aria-label="mode === 'search' ? 'Search your collection' : 'Find a card to add, by name'"
        @input="(addShown = ADD_PAGE), filters.query && (cleared = null)"
        @focus="onSearchFocus"
        @keydown="onSearchKey"
      />
      <span class="result-count collection-count" role="status">
        <template v-if="mode === 'search'"><b>{{ shownCount.cards.toLocaleString() }}</b> cards <small>({{ shownCount.printings.toLocaleString() }} printings)</small></template>
        <template v-else-if="filters.query.trim().length >= 2"><b>{{ addResults.length.toLocaleString() }}</b> printings found</template>
      </span>
      <IconToggleControl v-if="mode === 'search'" class="bar-domain" :filter="domainFilter" :value="filters.domain" :options="opts.domain" @update="filters.domain = $event" />
      <template v-else>
        <label class="inline-check">
          Language
          <select id="add-lang" v-model="addLang" class="lang-select" title="The language of the copies you add">
            <option v-for="l in languages" :key="l.code" :value="l.code">{{ l.label }}</option>
          </select>
        </label>
        <label class="inline-check add-foil" title="Add foil copies of commons and uncommons (Rare and above are always foil)">
          <input v-model="addFoil" type="checkbox" /> Foil
        </label>
        <label class="inline-check add-promo" title="Also list promo printings (Nexus Night, prize walls, judge and event promos, product exclusives); most are only made in foil">
          <input v-model="addPromo" type="checkbox" /> Promo
        </label>
      </template>

      <!-- Search mode: the rest of the filters, in the hover panel -->
      <template v-if="mode === 'search'" #panel>
        <FilterSection label="Min price" :active="filters.price.n !== null">
          <div class="price-filter">
            <!-- Which market's price: one of the two, like a radio pair -->
            <span class="price-market" role="radiogroup" aria-label="Price market">
              <label class="price-market-option" title="TCGplayer market price">
                <input type="checkbox" role="radio" :checked="priceMarket === 'usd'" :aria-checked="priceMarket === 'usd'" @change="setPriceMarket('usd'); $event.target.checked = true" />
                <img src="/brand/tcgplayer.png" alt="TCGplayer" width="16" height="16" />
              </label>
              <label class="price-market-option" title="Cardmarket low price">
                <input type="checkbox" role="radio" :checked="priceMarket === 'eur'" :aria-checked="priceMarket === 'eur'" @change="setPriceMarket('eur'); $event.target.checked = true" />
                <img src="/brand/cardmarket.png" alt="Cardmarket" width="16" height="16" />
              </label>
            </span>
            <StatControl :filter="priceFilter" :value="filters.price" :options="opts.price" :show-ops="false" @update="filters.price = $event" />
          </div>
        </FilterSection>
        <FilterSection label="Min qty" :active="filters.quantity.n !== null">
          <StatControl :filter="qtyFilter" :value="filters.quantity" :options="opts.quantity" :show-ops="false" @update="filters.quantity = $event" />
        </FilterSection>
        <FilterSection label="Set" :active="filters.set.values.length > 0">
          <DropdownControl :filter="setFilter" :value="filters.set" :options="opts.set" @update="filters.set = $event" />
        </FilterSection>
        <FilterSection label="Language" :active="filters.lang !== 'all'">
          <select id="collection-lang" v-model="filters.lang" class="lang-select panel-select" aria-label="Language" title="Show copies in one language">
            <option value="all">All languages</option>
            <option v-for="l in languages" :key="l.code" :value="l.code">{{ l.label }}</option>
          </select>
        </FilterSection>
        <FilterSection label="Printing" :active="filters.printing.values.length > 0">
          <DropdownControl :filter="printingFilter" :value="filters.printing" :options="PRINTING_OPTIONS" @update="filters.printing = $event" />
        </FilterSection>
      </template>

      <template v-if="mode === 'search'" #end>
        <button v-if="filtersActive" type="button" class="link-button" @click="clearFilters">Clear filters</button>
        <div class="bar-results">
          <SortControl v-model:sort="sort" v-model:dir="dir" :sorts="SORTS" />
        </div>
      </template>
    </PageBar>

    <div class="container collection-body">
    <p v-if="toast" class="toast" role="status">{{ toast }}</p>

    <!-- Add mode: results from all cards -->
    <div v-if="mode === 'add'" class="collection-grid" aria-label="Cards to add">
      <p v-if="filters.query.trim().length < 2" class="status">Type at least two letters of a card name.</p>
      <p v-else-if="!addResults.length" class="status">No cards match.</p>
      <!-- Add mode: a click adds one copy -->
      <CardGrid
        v-else
        :legality="false"
        :cards="addVisible"
        :bubbles-of="entryBubbles"
        :add-button="false"
        preview
        secondary
        @select="onTileClick"
        @secondary="onTileSecondary"
      >
        <!-- On hover, top right: remove all (the bin, owned tiles only) and, under it, card information.
             No click-help tooltip here: on hover only the enlarged image shows -->
        <template #overlay="{ card }">
          <span class="tile-controls">
            <button v-if="entryQty(card)" type="button" class="tile-ctl remove" title="Remove all copies" :aria-label="`Remove all ${card.name}`" @click="confirming = entryKey(card.id, card._foil, card._lang)">
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <path d="M3 4.5h10M6.5 4.5V3h3v1.5M5 4.5l.6 8.5h4.8l.6-8.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
            <button type="button" class="tile-ctl info" title="Card information" :aria-label="`Card information: ${card.name}`" @click="selected = card" @contextmenu.prevent>
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <circle cx="8" cy="4.2" r="1.2" fill="currentColor" />
                <path d="M8 7v5.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
              </svg>
            </button>
          </span>
          <template v-if="entryQty(card)">
            <span v-if="confirming === entryKey(card.id, card._foil, card._lang)" class="tile-confirm" role="alertdialog" :aria-label="`Remove all ${card.name}?`">
              <span>Remove all {{ entryQty(card) }}?</span>
              <button type="button" class="tile-confirm-yes" @click="removeAll(card)">Remove</button>
              <button type="button" class="tile-confirm-no" @click="confirming = null">Keep</button>
            </span>
          </template>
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
        :legality="false"
        v-else
        :cards="gridCards"
        :bubbles-of="entryBubbles"
        :add-button="false"
        preview
        draggable
        @drag="startDrag"
        @dragend="endDrag"
        secondary
        :tile-title="tileTitle"
        @select="onTileClick"
        @secondary="onTileSecondary"
      >
        <!-- On hover, top right: remove all (the bin) and, under it, card information. Click adds a
             copy, right-click removes one; the buttons sit outside the tile, so neither does either -->
        <template #overlay="{ card }">
          <span class="tile-controls">
            <button type="button" class="tile-ctl remove" title="Remove all copies" :aria-label="`Remove all ${card.name}`" @click="confirming = entryKey(card.id, card._foil, card._lang)">
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <path d="M3 4.5h10M6.5 4.5V3h3v1.5M5 4.5l.6 8.5h4.8l.6-8.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
            <button type="button" class="tile-ctl info" title="Card information" :aria-label="`Card information: ${card.name}`" @click="selected = card" @contextmenu.prevent>
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <circle cx="8" cy="4.2" r="1.2" fill="currentColor" />
                <path d="M8 7v5.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
              </svg>
            </button>
          </span>
          <span v-if="confirming === entryKey(card.id, card._foil, card._lang)" class="tile-confirm" role="alertdialog" :aria-label="`Remove all ${card.name}?`">
            <span>Remove all {{ entryQty(card) }}?</span>
            <button type="button" class="tile-confirm-yes" @click="removeAll(card)">Remove</button>
            <button type="button" class="tile-confirm-no" @click="confirming = null">Keep</button>
          </span>
        </template>
      </CardGrid>
      <div v-if="unknown.length" class="collection-unknown">
        <p class="deck-note">{{ unknown.length }} printing{{ unknown.length === 1 ? ' is' : 's are' }} no longer in the card data (kept in your collection):</p>
        <span v-for="e in unknown" :key="e.id" class="unknown-entry">
          {{ e.id }} ×{{ e.qty }} <button type="button" class="link-button" @click="removeUnknown(e.id)">remove</button>
        </span>
      </div>
    </div>
    </div>
  </section>

  <CardDetail v-if="selected" :card="selected" :printings="cardStore.printingsOf(selected)" @select="selected = $event" @close="selected = null" />
</template>
