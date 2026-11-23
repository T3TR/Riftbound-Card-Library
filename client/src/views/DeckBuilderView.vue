<script setup>
// The Deck Builder (#/builder/decks, /synergies, /combos): the saved decks, synergies and
// combos as tables. Each list has its own search (a name, or a card in it), domain filter
// (Includes / Exactly) and count. A row opens the item; the bin at its end deletes it after
// a second click. (It will replace the Decks and Card Groups pages; they stay for now.)
import { computed, onActivated, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import PageBar from '../components/PageBar.vue';
import IconToggleControl from '../components/controls/IconToggleControl.vue';
import GlyphIcon from '../components/GlyphIcon.vue';
import domainFilter from '../filters/domain.js';
import { glyphStore } from '../stores/glyphs.js';
import { cardStore } from '../stores/cards.js';
import { deckStore, groupStore } from '../stores/library.js';
import { router } from '../tabs/router.js';
import { itemHref } from '../nav/tree.js';
import { LIST_DOMAINS, LIST_KINDS, countLabel, filterRows, fullDate, kindOf, listRows, shortDate } from '../builder/lists.js';

const kind = computed(() => kindOf(router.activeSub.value));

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
const filters = reactive(Object.fromEntries(LIST_KINDS.map((k) => [k.id, { query: '', domain: { values: [], mode: 'includes' } }])));
const current = computed(() => filters[kind.value.id]);
const domainOptions = LIST_DOMAINS.map((d) => ({ value: d, label: d, glyphCode: `rb_rune_${d.toLowerCase()}` }));
const rows = computed(() => filterRows(allRows.value, current.value));
const count = computed(() => countLabel(kind.value.id, rows.value.length, allRows.value.length));
const filtered = computed(() => Boolean(current.value.query.trim() || current.value.domain.values.length));
function clearFilters() {
  current.value.query = '';
  current.value.domain = { values: [], mode: current.value.domain.mode };
}

// --- rows ------------------------------------------------------------------------------------
const openRow = (row) => (window.location.hash = itemHref(kind.value.id, row.id));

// Delete asks once: the first click turns the bin into "Delete?", a second within a few seconds deletes
const CONFIRM_MS = 4000;
const confirming = ref(null);
const deleting = ref(null);
let confirmTimer = 0;
async function onDelete(row) {
  clearTimeout(confirmTimer);
  if (confirming.value !== row.id) {
    confirming.value = row.id;
    confirmTimer = setTimeout(() => (confirming.value = null), CONFIRM_MS);
    return;
  }
  confirming.value = null;
  deleting.value = row.id;
  const store = kind.value.id === 'decks' ? deckStore : groupStore;
  await store.remove(row.id);
  if (store.state.status === 'error') error.value = store.state.error;
  deleting.value = null;
}
watch(kind, () => (confirming.value = null));
onBeforeUnmount(() => clearTimeout(confirmTimer));
</script>

<template>
  <PageBar title="Deck Builder" class="builder-bar">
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
    <IconToggleControl class="bar-domain" :filter="domainFilter" :value="current.domain" :options="domainOptions" @update="current.domain = $event" />
    <span class="collection-count" role="status"><b>{{ count.n }}</b> {{ count.rest }}</span>
    <button v-if="filtered" type="button" class="link-button" @click="clearFilters">Clear</button>
  </PageBar>

  <main class="container builder-page">
    <p v-if="error" class="error">{{ error }}</p>
    <p v-if="loading && !allRows.length" class="status">Loading…</p>
    <p v-else-if="!allRows.length" class="status">
      No {{ kind.plural }} yet. Make one with <b>+ Add new</b> under {{ kind.id === 'decks' ? 'Decks' : `Card Groups › ${kind.id === 'combos' ? 'Combos' : 'Synergies'}` }} in the side nav.
    </p>
    <p v-else-if="!rows.length" class="status">No {{ kind.plural }} match.</p>

    <div v-else :class="['t-table', 'b-table', { 'with-tags': kind.id === 'decks' }]" role="table" :aria-label="kind.label">
      <div class="t-head" role="row">
        <span role="columnheader">Name</span>
        <span role="columnheader">Domains</span>
        <span v-if="kind.id === 'decks'" role="columnheader">Tags</span>
        <span role="columnheader">Updated</span>
        <span role="columnheader">Created</span>
        <span role="columnheader"><span class="visually-hidden">Delete</span></span>
      </div>
      <div v-for="row in rows" :key="row.id" class="t-row" role="rowgroup">
        <div class="t-main" role="row" tabindex="0" :title="`Open ${row.name}`" @click="openRow(row)" @keydown.enter.self.prevent="openRow(row)">
          <span role="cell" class="t-name">
            <span class="t-title">{{ row.name }}</span>
            <small v-if="row.matched.length">Includes {{ row.matched.join(', ') }}</small>
          </span>
          <span role="cell" class="b-domains">
            <template v-for="d in row.domains" :key="d">
              <GlyphIcon v-if="glyphStore.domainGlyph(d)" :glyph="glyphStore.domainGlyph(d)" />
              <span v-else>{{ d }}</span>
            </template>
            <span v-if="!row.domains.length" class="muted">–</span>
          </span>
          <span v-if="kind.id === 'decks'" role="cell" class="b-tags">
            <span v-for="t in row.tags" :key="t" class="b-tag">{{ t }}</span>
            <span v-if="!row.tags.length" class="muted">–</span>
          </span>
          <span role="cell" class="b-date" :title="fullDate(row.updatedAt)">{{ shortDate(row.updatedAt) }}</span>
          <span role="cell" class="b-date" :title="fullDate(row.createdAt)">{{ shortDate(row.createdAt) }}</span>
          <span role="cell" class="b-actions">
            <button
              type="button"
              :class="['deck-button', 'danger', 'b-delete', { confirming: confirming === row.id }]"
              :disabled="deleting === row.id"
              :aria-label="confirming === row.id ? `Click again to delete ${row.name}` : `Delete ${row.name}`"
              :title="confirming === row.id ? 'Click again to delete' : `Delete this ${kind.noun}`"
              @click.stop="onDelete(row)"
              @keydown.enter.stop
            >
              {{ confirming === row.id ? 'Delete?' : 'Delete' }}
            </button>
          </span>
        </div>
      </div>
    </div>
  </main>
</template>
