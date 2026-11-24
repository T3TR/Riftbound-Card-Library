<script setup>
// A tournament decklist in a popup: the deck's sections (Legend, Champion,
// Battlefields, Runes, Main deck, Sideboard) with our card images where the names
// match, names as text where they don't, Copy list, and Add to decks (a copy in our
// Library named after the legend and the record, e.g. "Riven, The Exile 9-0-2").
// Hover a card for a larger image (the deck builder's preview); click it for its details
// (the Card Gallery's panel), stacked above the popup.
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue';
import { deckLayout, deckText, leaderInfo, ordinal, parseDeck, toLibraryDeck, tournamentDeckName, uniqueName } from '../tournaments/tournaments.js';
import { cardStore } from '../stores/cards.js';
import { deckStore } from '../stores/library.js';
import { itemHref } from '../nav/tree.js';
import DeckTile from './DeckTile.vue';
import LegendLabel from './LegendLabel.vue';

const props = defineProps({
  entry: { type: Object, required: true }, // { standing, name, leader, decklist, deckObj }
  tournament: { type: String, default: '' },
  cardIndex: { type: Map, required: true },
  legendIndex: { type: Map, required: true },
});
const emit = defineEmits(['close', 'added']); // added: { text, href }

const CardDetail = defineAsyncComponent(() => import('./CardDetail.vue'));
const deck = computed(() => parseDeck(props.entry, props.cardIndex));
const layout = computed(() => deckLayout(deck.value));
const selected = ref(null); // the card whose details are open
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
const adding = ref(false);
async function addToDecks() {
  if (adding.value || !deck.value?.sections) return;
  adding.value = true;
  try {
    await deckStore.refreshList();
    const name = uniqueName(tournamentDeckName(props.entry), deckStore.state.list.map((d) => d.name));
    const leaderCard = leaderInfo(props.entry.leader, props.legendIndex)[0]?.card ?? null;
    const { deck: slots, missing } = toLibraryDeck(deck.value, leaderCard);
    const created = await deckStore.create(name, slots);
    if (!created) throw new Error(deckStore.state.error ?? 'the deck could not be saved');
    emit('added', {
      text: `Added "${created.name}" to your decks.` + (missing.length ? ` Not found in our cards, so left out: ${missing.join(', ')}.` : ''),
      href: itemHref('decks', created.id),
    });
  } catch (err) {
    emit('added', { text: `Couldn't add the deck: ${err.message}` });
  } finally {
    adding.value = false;
  }
}
const onKey = (e) => e.key === 'Escape' && !selected.value && emit('close'); // Escape closes the card panel first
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
        <!-- The legend (its domains and name) is the title; the tournament, place and player sit beside it -->
        <div class="deck-modal-title">
          <h2><LegendLabel :leader="entry.leader" :index="legendIndex" /></h2>
          <p class="deck-note">{{ tournament }} · {{ ordinal(entry.standing) }} · {{ entry.name }}</p>
        </div>
        <div v-if="deck" class="deck-modal-actions">
          <button v-if="deck.sections" type="button" class="deck-button" @click="copy">{{ copied || 'Copy list' }}</button>
          <button
            type="button"
            class="deck-button"
            :disabled="!deck.sections || adding"
            :title="deck.sections ? 'Save a copy in your decks' : 'Only a link was published, so there are no cards to copy'"
            @click="addToDecks"
          >
            {{ adding ? 'Adding…' : 'Add to decks' }}
          </button>
          <a v-if="deck.source" :href="deck.source" target="_blank" rel="noopener noreferrer">View on {{ host(deck.source) }}</a>
        </div>
      </header>

      <p v-if="!deck" class="status">No decklist published.</p>
      <p v-else-if="deck.url" class="status">
        The decklist is a link: <a :href="deck.url" target="_blank" rel="noopener noreferrer">{{ deck.url }}</a>
      </p>
      <template v-else>
        <div class="deck-modal-top">
          <section v-for="s in layout.top" :key="s.id" :class="['deck-modal-section', s.id]">
            <h3>{{ s.label }} <span class="deck-count">{{ total(s) }}</span></h3>
            <div class="deck-modal-cards">
              <template v-for="r in s.rows" :key="r.name">
                <DeckTile v-if="r.card" :card="r.card" :id="r.card.id" :qty="r.qty" :label="`${r.qty} ${r.card.name}: details`" preview @open="selected = r.card" />
                <span v-else class="deck-modal-text">{{ r.qty }} {{ r.name }}</span>
              </template>
            </div>
          </section>
        </div>
        <section v-for="s in layout.rows" :key="s.label" :class="['deck-modal-section', s.id]">
          <h3>{{ s.label }} <span class="deck-count">{{ total(s) }}</span></h3>
          <div class="deck-modal-cards">
            <template v-for="r in s.rows" :key="r.name">
              <DeckTile v-if="r.card" :card="r.card" :id="r.card.id" :qty="r.qty" :label="`${r.qty} ${r.card.name}: details`" preview @open="selected = r.card" />
              <span v-else class="deck-modal-text">{{ r.qty }} {{ r.name }}</span>
            </template>
          </div>
        </section>
      </template>
    </div>
    <CardDetail v-if="selected" :card="selected" :printings="cardStore.printingsOf(selected)" @select="selected = $event" @close="selected = null" />
  </div>
</template>
