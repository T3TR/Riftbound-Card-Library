<script setup>
// The new deck page (#/builder/decks/<id>), opened from the Deck Builder's table. The Decks
// entry in the side nav keeps opening the old deck builder (#/library/decks/<id>).
// In the page bar, tabs: Overview (the deck as stacks by energy cost), then
// Owned / Missing and Edit (still to come).
import { computed, defineAsyncComponent, ref, watch } from 'vue';
import PageBar from './PageBar.vue';
import DeckView from './DeckView.vue';
import DeckOverview from './DeckOverview.vue';
import ItemMenu from './ItemMenu.vue';
import ConfirmModal from './ConfirmModal.vue';
import { deckStore } from '../stores/library.js';
import { cardStore } from '../stores/cards.js';
import { deckText, withSections } from '../library/deck.js';

const props = defineProps({
  deckId: { type: String, required: true },
});
const CardDetail = defineAsyncComponent(() => import('./CardDetail.vue'));
const lookup = computed(() => cardStore.lookup.value);
const deck = ref(null);
const error = ref('');
const selected = ref(null);
const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'owned', label: 'Owned / Missing' },
  { id: 'edit', label: 'Edit' },
];
const tab = ref('overview');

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
watch(() => props.deckId, load, { immediate: true });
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
    await navigator.clipboard.writeText(deckText(deck.value, lookup.value));
    say('List copied');
  } catch {
    say("Couldn't copy the list");
  }
}
async function confirmDelete() {
  deleting.value = true;
  deckStore.state.error = null;
  await deckStore.remove(props.deckId);
  deleting.value = false;
  confirming.value = false;
  if (deckStore.state.error) error.value = deckStore.state.error;
  else location.hash = '#/builder/decks';
}
async function rename(name) {
  const r = await deckStore.editById(props.deckId, (d) => ({ item: { ...d, name } }));
  if (r.error) error.value = r.error;
  else deck.value = { ...deck.value, name };
}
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
      <DeckView :deck="deck" :lookup="lookup" renamable head-only empty-tags :show-actions="false" @rename="rename">
        <template #after-name>
          <ItemMenu :items="MENU" :label="`${deck.name}: options`" @select="onMenu" />
          <span v-if="notice" class="deck-note" role="status">{{ notice }}</span>
        </template>
      </DeckView>
      <DeckOverview v-if="tab === 'overview'" :deck="deck" :lookup="lookup" @open="selected = $event" />
      <p v-else class="status">Coming next.</p>
    </template>
  </main>
  <ConfirmModal v-if="confirming" :message="`Delete the deck “${deck?.name}”? This can't be undone.`" :busy="deleting" @yes="confirmDelete" @no="confirming = false" />
  <CardDetail v-if="selected" :card="selected" :printings="cardStore.printingsOf(selected)" @select="selected = $event" @close="selected = null" />
</template>
