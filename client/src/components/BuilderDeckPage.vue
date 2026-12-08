<script setup>
// The deck page (#/builder/decks/<id>), opened from the Deck Builder's table (old
// #/library/decks/<id> links are redirected here).
// In the page bar, tabs: Overview (the deck as stacks by energy cost), Owned / Missing (the deck
// against the collection) and Edit (search and add cards, the deck as tables). Changes save a moment after the last
// one.
import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue';
import PageBar from './PageBar.vue';
import DeckView from './DeckView.vue';
import DeckOverview from './DeckOverview.vue';
import DeckEdit from './DeckEdit.vue';
import DeckOwnedMissing from './DeckOwnedMissing.vue';
import { toggleTag } from '../builder/tags.js';
import { tagStore } from '../stores/tags.js';
import ItemMenu from './ItemMenu.vue';
import ConfirmModal from './ConfirmModal.vue';
import { deckStore, followRename } from '../stores/library.js';
import { cardStore } from '../stores/cards.js';
import { deckText, withSections } from '../library/deck.js';
import { swapPrinting, tidyDeck } from '../builder/edit.js';

const props = defineProps({
  deckId: { type: String, required: true },
});
const CardDetail = defineAsyncComponent(() => import('./CardDetail.vue'));
const lookup = computed(() => cardStore.lookup.value);
const deck = ref(null);
const error = ref('');
const selected = ref(null);
// The card window, opened from one of the Edit tab's deck rows ({ section, id }): choosing
// another version there puts that printing in the deck in its place
const openedFrom = ref(null);
function openCard(card, from = null) {
  selected.value = card;
  openedFrom.value = from;
}
function selectPrinting(card) {
  const from = openedFrom.value;
  if (from && tab.value === 'edit' && deck.value && card?.id !== from.id) {
    change(swapPrinting(deck.value, from.section, from.id, card.id));
    openedFrom.value = { ...from, id: card.id };
  }
  selected.value = card;
}
const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'owned', label: 'Owned / Missing' },
  { id: 'edit', label: 'Edit' },
];
const tab = ref('edit'); // a deck opened from My Decks starts on Edit

async function load(id) {
  deck.value = null;
  error.value = '';
  try {
    const res = await fetch(`/api/decks/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(res.status === 404 ? 'it no longer exists' : `${res.status}`);
    deck.value = withSections(await res.json());
  } catch (err) {
    error.value = `Couldn't open the deck: ${err.message}`;
  }
}
// Open the deck; another one later (not this deck's own rename: that keeps the page as it is)
load(props.deckId);
watch(
  () => props.deckId,
  (id) => {
    if (id === currentId.value) return;
    currentId.value = id;
    load(id);
  },
);
// The ☰ menu beside the name: Copy list, Delete (asks first, then back to My Decks)
const MENU = [
  { id: 'copy', label: 'Copy list' },
  { id: 'delete', label: 'Delete', danger: true },
];
const notice = ref('');
let noticeTimer = 0;
function say(text) {
  notice.value = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (notice.value = ''), 2500);
}
const confirming = ref(false);
const deleting = ref(false);
async function onMenu(id) {
  if (id === 'delete') return (confirming.value = true);
  try {
    await navigator.clipboard.writeText(deckText(deck.value, lookup.value, { ordered: true }));
    say('List copied');
  } catch {
    say("Couldn't copy the list");
  }
}
async function confirmDelete() {
  deleting.value = true;
  deckStore.state.error = null;
  await saving;
  await deckStore.remove(latest(currentId.value));
  deleting.value = false;
  confirming.value = false;
  if (deckStore.state.error) error.value = deckStore.state.error;
  else location.hash = '#/builder/decks';
}
// --- changes: shown at once, saved a moment after the last one -------------------------------
const FIELDS = ['name', 'tags', 'legend', 'champion', 'battlefields', 'runes', 'main', 'sideboard', 'championAt'];
const SAVE_DELAY_MS = 600;
let saveTimer = 0;
let pending = null; // the deck waiting to be saved
// Renaming moves the deck to a file named after it, so its id can change under the page: saves
// go one at a time, each to the deck's latest id
const currentId = ref(props.deckId);
const movedTo = new Map(); // old id -> new id
const latest = (id) => {
  while (movedTo.has(id)) id = movedTo.get(id);
  return id;
};
let saving = Promise.resolve();
function save() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  const next = pending;
  pending = null;
  if (next) saving = saving.then(() => put(next));
  return saving;
}
async function put(next) {
  const id = latest(next.id);
  try {
    const res = await fetch(`/api/decks/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(FIELDS.map((f) => [f, next[f]]))),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `${res.status}`);
    const saved = await res.json();
    if (saved.id && saved.id !== id) {
      movedTo.set(id, saved.id);
      if (currentId.value === id) {
        currentId.value = saved.id;
        if (deck.value) deck.value = { ...deck.value, id: saved.id };
      }
      followRename(id, saved.id);
    }
    deckStore.refreshList().catch(() => {});
  } catch (err) {
    say(`Couldn't save: ${err.message}`);
  }
}
function change(next) {
  deck.value = { ...tidyDeck(next, lookup.value), id: currentId.value };
  pending = deck.value;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, SAVE_DELAY_MS);
}
const flush = () => saveTimer && save();
window.addEventListener('beforeunload', flush);
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', flush);
  flush();
});
watch(() => props.deckId, (_, old) => old && flush());
const rename = (name) => change({ ...deck.value, name });
const onTag = (tag) => change({ ...deck.value, tags: toggleTag(deck.value.tags, tag, tagStore.listFor('decks')) });
</script>

<template>
  <PageBar title="Deck Builder" class="builder-bar builder-deck-bar">
    <nav class="segmented builder-tabs deck-tabs" aria-label="Deck views">
      <button v-for="t in TABS" :key="t.id" type="button" :class="{ active: tab === t.id }" :aria-pressed="tab === t.id" @click="tab = t.id">{{ t.label }}</button>
    </nav>
  </PageBar>
  <main class="container builder-page">
    <p v-if="error" class="error">{{ error }}</p>
    <p v-else-if="!deck" class="status">Loading…</p>
    <template v-else>
      <DeckView :deck="deck" :lookup="lookup" renamable head-only empty-tags :tag-toggles="tab === 'edit'" :show-actions="false" @rename="rename" @tag="onTag">
        <template #after-name>
          <ItemMenu :items="MENU" :label="`${deck.name}: options`" @select="onMenu" />
          <span v-if="notice" class="deck-note" role="status">{{ notice }}</span>
        </template>
      </DeckView>
      <DeckOverview v-if="tab === 'overview'" :deck="deck" :lookup="lookup" @open="openCard" />
      <DeckEdit v-else-if="tab === 'edit'" :deck="deck" :lookup="lookup" @change="change" @open="openCard" />
      <DeckOwnedMissing v-else-if="tab === 'owned'" :deck="deck" :lookup="lookup" />
    </template>
  </main>
  <ConfirmModal v-if="confirming" :message="`Delete the deck “${deck?.name}”? This can't be undone.`" :busy="deleting" @yes="confirmDelete" @no="confirming = false" />
  <CardDetail v-if="selected" :card="selected" :printings="cardStore.printingsOf(selected)" :printings-note="openedFrom && tab === 'edit' ? 'Choosing a printing puts it in the deck in place of this one.' : ''" @select="selectPrinting" @close="openCard(null)" />
</template>
