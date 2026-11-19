<script setup>
// How much of a deck your collection covers, in the deck's header next to its ☰ menu: "21 / 56
// owned" (legend, champion, battlefields, runes and main deck), with the sideboard's own
// count. It only reads the collection: decks never add to it.
import { computed } from 'vue';
import { collectionStore } from '../stores/collection.js';
import { deckOwned, ownedByCard } from '../library/collection.js';

const props = defineProps({
  deck: { type: Object, required: true },
  lookup: { type: Map, required: true },
});
collectionStore.init();
const ownedCards = computed(() => ownedByCard(collectionStore.state.data ?? { entries: [] }, props.lookup));
const owned = computed(() => deckOwned(props.deck, ownedCards.value, props.lookup));
</script>

<template>
  <p
    v-if="collectionStore.state.loaded"
    class="deck-owned"
    title="Copies your collection covers, any printing, at most as many as the deck needs (legend, champion, battlefields, runes and main deck)"
  >
    <b>{{ owned.owned }}</b> / {{ owned.total }} owned
    <small v-if="owned.sideboard.total">· Sideboard {{ owned.sideboard.owned }} / {{ owned.sideboard.total }} owned</small>
  </p>
</template>
