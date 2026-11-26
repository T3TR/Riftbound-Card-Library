<script setup>
// The new deck page (#/builder/decks/<id>), opened from the Deck Builder's table. The Decks
// entry in the side nav keeps opening the old deck builder (#/library/decks/<id>).
// Under the page bar, a bar of tabs: Overview (the deck as stacks by energy cost), then
// Owned / Missing and Edit (still to come).
import { computed, defineAsyncComponent, ref, watch } from 'vue';
import PageBar from './PageBar.vue';
import DeckView from './DeckView.vue';
import DeckOverview from './DeckOverview.vue';
import { deckStore } from '../stores/library.js';
import { cardStore } from '../stores/cards.js';
import { withSections } from '../library/deck.js';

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
async function rename(name) {
  const r = await deckStore.editById(props.deckId, (d) => ({ item: { ...d, name } }));
  if (r.error) error.value = r.error;
  else deck.value = { ...deck.value, name };
}
</script>

<template>
  <PageBar title="Deck Builder" class="builder-bar builder-deck-bar" />
  <div class="deck-tabs-bar">
    <div class="container">
      <nav class="segmented builder-tabs deck-tabs" aria-label="Deck views">
        <button v-for="t in TABS" :key="t.id" type="button" :class="{ active: tab === t.id }" :aria-pressed="tab === t.id" @click="tab = t.id">{{ t.label }}</button>
      </nav>
    </div>
  </div>
  <main class="container builder-page">
    <p v-if="error" class="error">{{ error }}</p>
    <p v-else-if="!deck" class="status">Loading…</p>
    <template v-else>
      <DeckView :deck="deck" :lookup="lookup" renamable head-only :show-actions="false" @rename="rename" />
      <DeckOverview v-if="tab === 'overview'" :deck="deck" :lookup="lookup" @open="selected = $event" />
      <p v-else class="status">Coming next.</p>
    </template>
  </main>
  <CardDetail v-if="selected" :card="selected" :printings="cardStore.printingsOf(selected)" @select="selected = $event" @close="selected = null" />
</template>
