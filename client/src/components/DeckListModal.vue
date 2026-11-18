<script setup>
// A tournament decklist in a popup: the deck's sections (Legend, Champion,
// Battlefields, Runes, Main deck, Sideboard) with our card images where the names
// match, names as text where they don't, and a Copy list button.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { deckText, ordinal, parseDeck } from '../tournaments/tournaments.js';
import DeckTile from './DeckTile.vue';
import LegendLabel from './LegendLabel.vue';

const props = defineProps({
  entry: { type: Object, required: true }, // { standing, name, leader, decklist, deckObj }
  tournament: { type: String, default: '' },
  cardIndex: { type: Map, required: true },
  legendIndex: { type: Map, required: true },
});
const emit = defineEmits(['close']);

const deck = computed(() => parseDeck(props.entry, props.cardIndex));
const host = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'the deck site';
  }
};
const total = (s) => s.rows.reduce((n, r) => n + r.qty, 0);
const copied = ref('');
async function copy() {
  try {
    await navigator.clipboard.writeText(deckText(deck.value));
    copied.value = 'Copied';
  } catch {
    copied.value = "Couldn't copy";
  }
  setTimeout(() => (copied.value = ''), 2500);
}
const onKey = (e) => e.key === 'Escape' && emit('close');
const panel = ref(null);
onMounted(() => {
  window.addEventListener('keydown', onKey);
  panel.value?.focus();
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="detail-backdrop deck-modal-backdrop" @click.self="emit('close')">
    <div ref="panel" class="deck-modal" role="dialog" aria-modal="true" :aria-label="`${entry.name}'s deck`" tabindex="-1">
      <button type="button" class="detail-close" aria-label="Close" @click="emit('close')">×</button>
      <header class="deck-modal-head">
        <p class="deck-note">{{ tournament }} · {{ ordinal(entry.standing) }} · {{ entry.name }}</p>
        <h2><LegendLabel :leader="entry.leader" :index="legendIndex" /></h2>
        <div v-if="deck?.sections" class="deck-modal-actions">
          <button type="button" class="deck-button" @click="copy">{{ copied || 'Copy list' }}</button>
          <a v-if="deck.source" :href="deck.source" target="_blank" rel="noopener noreferrer">View on {{ host(deck.source) }}</a>
        </div>
      </header>

      <p v-if="!deck" class="status">No decklist published.</p>
      <p v-else-if="deck.url" class="status">
        The decklist is a link: <a :href="deck.url" target="_blank" rel="noopener noreferrer">{{ deck.url }}</a>
      </p>
      <template v-else>
        <section v-for="s in deck.sections" :key="s.label" :class="['deck-modal-section', s.id]">
          <h3>{{ s.label }} <span class="deck-count">{{ total(s) }}</span></h3>
          <div class="deck-modal-cards">
            <template v-for="r in s.rows" :key="r.name">
              <DeckTile v-if="r.card" :card="r.card" :id="r.card.id" :qty="r.qty" :label="`${r.qty} ${r.card.name}`" @open="() => {}" />
              <span v-else class="deck-modal-text">{{ r.qty }} {{ r.name }}</span>
            </template>
          </div>
        </section>
      </template>
    </div>
  </div>
</template>
