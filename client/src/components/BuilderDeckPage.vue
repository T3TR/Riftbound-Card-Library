<script setup>
// The new deck page (#/builder/decks/<id>), opened from the Deck Builder's table. The Decks
// entry in the side nav keeps opening the old deck builder (#/library/decks/<id>).
// For now it shows the deck read-only; the building tools come next.
import { computed, defineAsyncComponent, ref, watch } from 'vue';
import PageBar from './PageBar.vue';
import DeckView from './DeckView.vue';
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
  <PageBar title="Deck Builder" class="builder-bar builder-deck-bar">
    <a class="link-button builder-back" href="#/builder/decks">← My Decks</a>
  </PageBar>
  <main class="container builder-page">
    <p v-if="error" class="error">{{ error }}</p>
    <p v-else-if="!deck" class="status">Loading…</p>
    <DeckView v-else :deck="deck" :lookup="lookup" renamable :show-actions="false" @rename="rename" @open="selected = $event" />
  </main>
  <CardDetail v-if="selected" :card="selected" :printings="cardStore.printingsOf(selected)" @select="selected = $event" @close="selected = null" />
</template>
