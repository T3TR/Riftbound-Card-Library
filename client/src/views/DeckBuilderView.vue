<script setup>
// The Deck Builder (#/builder/decks, /synergies, /combos): the saved decks, synergies and
// combos as tables (Name with the domains before it, Tags, Updated, Created, Delete). Each list
// has its own search (a name, or a card in it) and count; the Filters hover holds the domains
// (And/Or / Exactly) and the tags. "+ New deck" (synergy, combo) beside the search asks for a
// name and tags, then opens it. A deck row opens the deck page (#/builder/decks/<id>); a synergy
// or combo row opens it in Card Groups, still its editor for now (Daniel, 2026-12-08). The eye
// beside a deck's name opens a quick view; Delete asks "Are you sure?" first.
import { computed, onActivated, onMounted, reactive, ref, watch } from 'vue';
import PageBar from '../components/PageBar.vue';
import IconToggleControl from '../components/controls/IconToggleControl.vue';
import GlyphIcon from '../components/GlyphIcon.vue';
import ConfirmModal from '../components/ConfirmModal.vue';
import FilterSection from '../components/FilterSection.vue';
import NewDeckModal from '../components/NewDeckModal.vue';
import { toggleTag } from '../builder/tags.js';
import { tagStore } from '../stores/tags.js';
import TagChip from '../components/TagChip.vue';
import DeckQuickView from '../components/DeckQuickView.vue';
import BuilderDeckPage from '../components/BuilderDeckPage.vue';
import domainFilter from '../filters/domain.js';
import { glyphStore } from '../stores/glyphs.js';
import { cardStore } from '../stores/cards.js';
import { deckStore, groupStore } from '../stores/library.js';
import { router } from '../tabs/router.js';
import { itemHref, typeOfList } from '../nav/tree.js';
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
onMounted(() => tagStore.load());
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
// The tags to pick from: this list's own (Default, then Custom), then any others its rows have
const kindTags = computed(() => tagStore.listFor(kind.value.id));
const tagOptions = computed(() => {
  const known = kindTags.value.map((t) => t.name);
  const others = [...new Set(allRows.value.flatMap((r) => r.tags ?? []))].filter((t) => !known.some((k) => k.toLowerCase() === t.toLowerCase())).sort();
  return [...known, ...others];
});
const colorOf = (t) => tagStore.colorOf(kind.value.id, t);
const hasTag = (t) => current.value.tags.some((x) => x.toLowerCase() === t.toLowerCase());
const activeCount = computed(() => (current.value.domain.values.length ? 1 : 0) + (current.value.tags.length ? 1 : 0));

// --- + New deck (synergy, combo): a name and tags, then it opens ------------------------------
const newDeck = ref(false);
const creating = ref(false);
const createError = ref('');
async function createItem({ name, tags }) {
  const k = kind.value;
  creating.value = true;
  createError.value = '';
  try {
    const isDeck = k.id === 'decks';
    const body = isDeck ? { name, tags } : { name, tags, type: typeOfList(k.id), cards: [] };
    const res = await fetch(isDeck ? '/api/decks' : '/api/groups', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `${res.status}`);
    const made = await res.json();
    await (isDeck ? deckStore : groupStore).refreshList().catch(() => {});
    newDeck.value = false;
    window.location.hash = isDeck ? `#/builder/decks/${encodeURIComponent(made.id)}` : itemHref(k.id, made.id);
  } catch (err) {
    createError.value = `Couldn't create the ${k.noun}: ${err.message}`;
  } finally {
    creating.value = false;
  }
}

// --- rows ------------------------------------------------------------------------------------
// Decks open on the deck page; synergies and combos in Card Groups for now
const openRow = (row) => (hoverPreview.leave(), (window.location.hash = kind.value.id === 'decks' ? `#/builder/decks/${encodeURIComponent(row.id)}` : itemHref(kind.value.id, row.id)));

// Hovering a deck's name shows its legend (as the Meta Breakdown's legend names do)
const at = (e) => ({ x: e.clientX, y: e.clientY });
const previewLegend = (row, e) => row.legend && hoverPreview.enter(row.legend, at(e), e.currentTarget);

const quickView = ref(null); // the deck id in the quick view
watch(openDeckId, () => (quickView.value = null));
watch(kind, () => (newDeck.value = false));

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
    <button type="button" class="deck-button b-new" @click="(createError = ''), (newDeck = true)">+ New {{ kind.noun }}</button>
    <span class="collection-count" role="status"><b>{{ count.n }}</b> {{ count.rest }}</span>
    <button v-if="filtered" type="button" class="link-button" @click="clearFilters">Clear</button>
    <template #panel>
      <FilterSection label="Domains" label-id="builder-filter-domains" :active="current.domain.values.length > 0">
        <IconToggleControl class="bar-domain" :filter="domainFilter" :value="current.domain" :options="domainOptions" @update="current.domain = $event" />
      </FilterSection>
      <FilterSection label="Tags" label-id="builder-filter-tags" :active="current.tags.length > 0">
        <div class="b-tag-filter" role="group" aria-labelledby="builder-filter-tags">
          <TagChip v-for="t in tagOptions" :key="t" :name="t" :color="colorOf(t)" toggle :on="hasTag(t)" @click="current.tags = toggleTag(current.tags, t, kindTags)" />
        </div>
      </FilterSection>
    </template>
  </PageBar>

  <main class="container builder-page">
    <p v-if="error" class="error">{{ error }}</p>
    <p v-if="loading && !allRows.length" class="status">Loading…</p>
    <p v-else-if="!allRows.length" class="status">
      No {{ kind.plural }} yet. Make one with <b>+ New {{ kind.noun }}</b>.
    </p>
    <p v-else-if="!rows.length" class="status">No {{ kind.plural }} match.</p>

    <div v-else class="t-table b-table with-tags" role="table" :aria-label="kind.label">
      <div class="t-head" role="row">
        <span role="columnheader">Name</span>
        <span role="columnheader">Tags</span>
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
          <span role="cell" class="b-tags">
            <TagChip v-for="t in row.tags" :key="t" :name="t" :color="colorOf(t)" />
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

    <NewDeckModal v-if="newDeck" :noun="kind.noun" :busy="creating" :error="createError" @create="createItem" @close="newDeck = false" />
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
