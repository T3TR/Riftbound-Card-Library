<script setup>
// The Deck Builder (#/builder/decks, /synergies, /combos): the saved decks, synergies and
// combos as tables. Each list has its own search (a name, or a card in it) and count; the
// Filters hover holds the domains (And/Or / Exactly) and, for decks, the tags. "+ New deck"
// beside the search asks for a name and tags, then opens the new deck. A deck row opens the new deck page (#/builder/decks/<id>); a
// synergy or combo row opens it in Card Groups. The eye beside a deck's name opens a quick view;
// Delete asks "Are you sure?" first. (It will replace the Decks and Card Groups pages, which
// stay as the legacy editors for now.)
import { computed, onActivated, onMounted, reactive, ref, watch } from 'vue';
import PageBar from '../components/PageBar.vue';
import IconToggleControl from '../components/controls/IconToggleControl.vue';
import GlyphIcon from '../components/GlyphIcon.vue';
import ConfirmModal from '../components/ConfirmModal.vue';
import FilterSection from '../components/FilterSection.vue';
import NewDeckModal from '../components/NewDeckModal.vue';
import { DECK_TAGS, tagClass, toggleTag } from '../builder/tags.js';
import DeckQuickView from '../components/DeckQuickView.vue';
import BuilderDeckPage from '../components/BuilderDeckPage.vue';
import domainFilter from '../filters/domain.js';
import { glyphStore } from '../stores/glyphs.js';
import { cardStore } from '../stores/cards.js';
import { deckStore, groupStore } from '../stores/library.js';
import { router } from '../tabs/router.js';
import { itemHref } from '../nav/tree.js';
import { hoverPreview } from '../library/hoverPreview.js';
import { LIST_DOMAINS, LIST_KINDS, countLabel, filterRows, fullDate, kindOf, listRows, shortDate } from '../builder/lists.js';

const kind = computed(() => kindOf(router.activeSub.value));
// A deck open on the new deck page
const openDeckId = computed(() => (kind.value.id === 'decks' ? router.activeItem.value : ''));

// --- the lists -------------------------------------------------------------------------------
const loading = ref(true);
const error = ref('');
async function load() {
  error.value = '';
  try {
    await Promise.all([deckStore.refreshList(), groupStore.refreshList()]);
  } catch (err) {
    error.value = `Could not load your ${kind.value.plural}: ${err.message}`;
  } finally {
    loading.value = false;
  }
}
onMounted(load);
onActivated(load);

const allRows = computed(() => listRows(kind.value.id, { decks: deckStore.state.list, groups: groupStore.state.list }, cardStore.lookup.value));

// --- search and domains: each list keeps its own -----------------------------------------------
const filters = reactive(Object.fromEntries(LIST_KINDS.map((k) => [k.id, { query: '', domain: { values: [], mode: 'or' }, tags: [] }])));
const current = computed(() => filters[kind.value.id]);
const domainOptions = LIST_DOMAINS.map((d) => ({ value: d, label: d, glyphCode: `rb_rune_${d.toLowerCase()}` }));
const rows = computed(() => filterRows(allRows.value, current.value));
const count = computed(() => countLabel(kind.value.id, rows.value.length, allRows.value.length));
const filtered = computed(() => Boolean(current.value.query.trim() || current.value.domain.values.length || current.value.tags.length));
function clearFilters() {
  current.value.query = '';
  current.value.domain = { values: [], mode: current.value.domain.mode };
  current.value.tags = [];
}
// The tags to pick from: the usual six, then any others the decks have
const tagOptions = computed(() => {
  const known = DECK_TAGS.map((t) => t.id);
  const others = [...new Set(allRows.value.flatMap((r) => r.tags ?? []))].filter((t) => !known.some((k) => k.toLowerCase() === t.toLowerCase())).sort();
  return [...known, ...others];
});
const hasTag = (t) => current.value.tags.some((x) => x.toLowerCase() === t.toLowerCase());
const activeCount = computed(() => (current.value.domain.values.length ? 1 : 0) + (current.value.tags.length ? 1 : 0));

// --- + New deck: a name and tags, then the new deck opens --------------------------------------
const newDeck = ref(false);
const creating = ref(false);
const createError = ref('');
async function createDeck({ name, tags }) {
  creating.value = true;
  createError.value = '';
  try {
    const res = await fetch('/api/decks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, tags }) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `${res.status}`);
    const deck = await res.json();
    await deckStore.refreshList().catch(() => {});
    newDeck.value = false;
    window.location.hash = `#/builder/decks/${encodeURIComponent(deck.id)}`;
  } catch (err) {
    createError.value = `Couldn't create the deck: ${err.message}`;
  } finally {
    creating.value = false;
  }
}

// --- rows ------------------------------------------------------------------------------------
// Decks open on the new deck page; synergies and combos in Card Groups for now
const openRow = (row) => (hoverPreview.leave(), window.location.hash = kind.value.id === 'decks' ? `#/builder/decks/${encodeURIComponent(row.id)}` : itemHref(kind.value.id, row.id));

// Hovering a deck's name shows its legend (as the Meta Breakdown's legend names do)
const at = (e) => ({ x: e.clientX, y: e.clientY });
const previewLegend = (row, e) => row.legend && hoverPreview.enter(row.legend, at(e), e.currentTarget);

const quickView = ref(null); // the deck id in the quick view
watch(openDeckId, () => (quickView.value = null));

// Delete: a small "Are you sure?" popup first
const confirming = ref(null); // the row to delete
const deleting = ref(false);
async function confirmDelete() {
  const row = confirming.value;
  if (!row) return;
  deleting.value = true;
  const store = kind.value.id === 'decks' ? deckStore : groupStore;
  await store.remove(row.id);
  if (store.state.status === 'error') error.value = store.state.error;
  else if (quickView.value === row.id) quickView.value = null;
  deleting.value = false;
  confirming.value = null;
}
watch(kind, () => (confirming.value = null));
</script>

<template>
  <BuilderDeckPage v-if="openDeckId" :deck-id="openDeckId" />
  <template v-else>
  <PageBar title="Deck Builder" class="builder-bar" :active-count="activeCount">
    <nav class="segmented builder-tabs" aria-label="Deck Builder lists">
      <a v-for="k in LIST_KINDS" :key="k.id" :href="`#/builder/${k.id}`" :class="{ active: kind.id === k.id }" :aria-current="kind.id === k.id ? 'page' : undefined">{{ k.label }}</a>
    </nav>
    <input
      v-model="current.query"
      type="search"
      class="search"
      :placeholder="`Search ${kind.plural} or a card in them…`"
      :aria-label="`Search ${kind.plural} by name, or by a card they include`"
    />
    <button v-if="kind.id === 'decks'" type="button" class="deck-button b-new" @click="(createError = ''), (newDeck = true)">+ New deck</button>
    <span class="collection-count" role="status"><b>{{ count.n }}</b> {{ count.rest }}</span>
    <button v-if="filtered" type="button" class="link-button" @click="clearFilters">Clear</button>
    <template #panel>
      <FilterSection label="Domains" label-id="builder-filter-domains" :active="current.domain.values.length > 0">
        <IconToggleControl class="bar-domain" :filter="domainFilter" :value="current.domain" :options="domainOptions" @update="current.domain = $event" />
      </FilterSection>
      <FilterSection v-if="kind.id === 'decks'" label="Tags" label-id="builder-filter-tags" :active="current.tags.length > 0">
        <div class="b-tag-filter" role="group" aria-labelledby="builder-filter-tags">
          <button
            v-for="t in tagOptions"
            :key="t"
            type="button"
            :class="['b-tag', 'b-tag-toggle', hasTag(t) ? tagClass(t) || 'on' : 'off']"
            :aria-pressed="hasTag(t)"
            @click="current.tags = toggleTag(current.tags, t)"
          >
            {{ t }}
          </button>
        </div>
      </FilterSection>
    </template>
  </PageBar>

  <main class="container builder-page">
    <p v-if="error" class="error">{{ error }}</p>
    <p v-if="loading && !allRows.length" class="status">Loading…</p>
    <p v-else-if="!allRows.length" class="status">
      No {{ kind.plural }} yet. Make one with
      <template v-if="kind.id === 'decks'"><b>+ New deck</b>.</template>
      <template v-else><b>+ Add new</b> under Card Groups › {{ kind.id === 'combos' ? 'Combos' : 'Synergies' }} in the side nav.</template>
    </p>
    <p v-else-if="!rows.length" class="status">No {{ kind.plural }} match.</p>

    <div v-else :class="['t-table', 'b-table', { 'with-tags': kind.id === 'decks' }]" role="table" :aria-label="kind.label">
      <div class="t-head" role="row">
        <span role="columnheader">Name</span>
        <span v-if="kind.id === 'decks'" role="columnheader">Tags</span>
        <span role="columnheader">Updated</span>
        <span role="columnheader">Created</span>
        <span role="columnheader"><span class="visually-hidden">Delete</span></span>
      </div>
      <div v-for="row in rows" :key="row.id" class="t-row" role="rowgroup">
        <div class="t-main" role="row" tabindex="0" :title="`Open ${row.name}`" @click="openRow(row)" @keydown.enter.self.prevent="openRow(row)">
          <span role="cell" class="t-name">
            <span class="b-name-line">
              <span v-if="row.domains.length" class="b-domains" :aria-label="row.domains.join(', ')">
                <template v-for="d in row.domains" :key="d"><GlyphIcon v-if="glyphStore.domainGlyph(d)" :glyph="glyphStore.domainGlyph(d)" /></template>
              </span>
              <span class="t-title" @mouseenter="previewLegend(row, $event)" @mousemove="hoverPreview.move(at($event))" @mouseleave="hoverPreview.leave()">{{ row.name }}</span>
              <button
                v-if="kind.id === 'decks'"
                type="button"
                class="b-eye"
                title="Quick view"
                :aria-label="`Quick view: ${row.name}`"
                @click.stop="quickView = row.id"
                @keydown.enter.stop
              >
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path d="M12 5C6.5 5 2.4 9.2 1 12c1.4 2.8 5.5 7 11 7s9.6-4.2 11-7c-1.4-2.8-5.5-7-11-7Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
                  <circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="1.8" />
                </svg>
              </button>
            </span>
            <small v-if="row.matched.length">Includes {{ row.matched.join(', ') }}</small>
          </span>
          <span v-if="kind.id === 'decks'" role="cell" class="b-tags">
            <span v-for="t in row.tags" :key="t" :class="['b-tag', tagClass(t)]">{{ t }}</span>
            <span v-if="!row.tags.length" class="muted">–</span>
          </span>
          <span role="cell" class="b-date" :title="fullDate(row.updatedAt)">{{ shortDate(row.updatedAt) }}</span>
          <span role="cell" class="b-date" :title="fullDate(row.createdAt)">{{ shortDate(row.createdAt) }}</span>
          <span role="cell" class="b-actions">
            <button
              type="button"
              class="deck-button danger b-delete"
              :aria-label="`Delete ${row.name}`"
              :title="`Delete this ${kind.noun}`"
              @click.stop="confirming = row"
              @keydown.enter.stop
            >
              Delete
            </button>
          </span>
        </div>
      </div>
    </div>

    <NewDeckModal v-if="newDeck" :busy="creating" :error="createError" @create="createDeck" @close="newDeck = false" />
    <DeckQuickView v-if="quickView" :deck-id="quickView" @close="quickView = null" @delete="confirming = $event" @renamed="quickView = $event" />
    <ConfirmModal
      v-if="confirming"
      :message="`Delete the ${kind.noun} “${confirming.name}”? This can't be undone.`"
      :busy="deleting"
      @yes="confirmDelete"
      @no="confirming = null"
    />
  </main>
  </template>
</template>
