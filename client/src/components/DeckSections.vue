<script setup>
// A saved deck, read-only: Legend, Champion, Battlefields and Runes side by side, then the
// main deck and the sideboard (empty sections left out), laid out like a tournament decklist.
// Hover a card for a larger image; click it for its details.
import { computed } from 'vue';
import { deckSections } from '../builder/deckView.js';
import DeckTile from './DeckTile.vue';

const props = defineProps({
  deck: { type: Object, required: true },
  lookup: { type: Map, required: true },
});
const emit = defineEmits(['open']); // a card to show the details of
const view = computed(() => deckSections(props.deck, props.lookup));
</script>

<template>
  <p v-if="!view.top.length && !view.rows.length" class="status">This deck has no cards yet.</p>
  <div v-if="view.top.length" class="deck-modal-top">
    <section v-for="s in view.top" :key="s.id" :class="['deck-modal-section', s.id]">
      <h3>{{ s.label }} <span class="deck-count">{{ s.count }}</span></h3>
      <div class="deck-modal-cards">
        <template v-for="r in s.rows" :key="r.id">
          <DeckTile v-if="r.card" :card="r.card" :id="r.id" :qty="r.qty" :label="`${r.qty} ${r.name}: details`" preview @open="emit('open', r.card)" />
          <span v-else class="deck-modal-text">{{ r.qty }} {{ r.name }}</span>
        </template>
      </div>
    </section>
  </div>
  <section v-for="s in view.rows" :key="s.id" :class="['deck-modal-section', s.id]">
    <h3>{{ s.label }} <span class="deck-count">{{ s.count }}</span></h3>
    <div class="deck-modal-cards">
      <template v-for="r in s.rows" :key="r.id">
        <DeckTile v-if="r.card" :card="r.card" :id="r.id" :qty="r.qty" :label="`${r.qty} ${r.name}: details`" preview @open="emit('open', r.card)" />
        <span v-else class="deck-modal-text">{{ r.qty }} {{ r.name }}</span>
      </template>
    </div>
  </section>
</template>
