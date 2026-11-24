<script setup>
// A tournament decklist in a popup, in the shared deck view (DeckView: the legend's domains and
// name, the tournament, place and player under it, prices, the cards, the energy curve and the
// card types). Names that match none of our cards are listed apart. Copy list, and Add to decks (a copy in our
// Library named after the legend and the record, e.g. "Riven, The Exile 9-0-2").
// Hover a card for a larger image (the deck builder's preview); click it for its details
// (the Card Gallery's panel), stacked above the popup.
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue';
import { deckText, leaderInfo, ordinal, parseDeck, toLibraryDeck, tournamentDeckName, uniqueName } from '../tournaments/tournaments.js';
import { cardStore } from '../stores/cards.js';
import { deckStore } from '../stores/library.js';
import { itemHref } from '../nav/tree.js';
import DeckView from './DeckView.vue';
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
// As one of our decks (matched cards), for the shared deck view; unmatched names listed apart
const leaderCard = computed(() => leaderInfo(props.entry.leader, props.legendIndex)[0]?.card ?? null);
const library = computed(() => (deck.value?.sections ? toLibraryDeck(deck.value, leaderCard.value) : { deck: {}, missing: [] }));
const subtitle = computed(() => [props.tournament, ordinal(props.entry.standing), props.entry.name].filter(Boolean).join(' · '));
const selected = ref(null); // the card whose details are open
const host = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'the deck site';
  }
};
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
    const { deck: slots, missing } = library.value;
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
      <template v-if="!deck || deck.url">
        <button type="button" class="detail-close" aria-label="Close" @click="emit('close')">×</button>
        <h2 class="dv-fallback-title"><LegendLabel preview :leader="entry.leader" :index="legendIndex" /></h2>
        <p class="deck-note">{{ subtitle }}</p>
        <p v-if="!deck" class="status">No decklist published.</p>
        <p v-else class="status">
          The decklist is a link: <a :href="deck.url" target="_blank" rel="noopener noreferrer">{{ deck.url }}</a>
        </p>
      </template>
      <!-- The shared deck view: no rename, Edit or Delete here; Duplicate is Add to decks -->
      <DeckView
        v-else
        :deck="library.deck"
        :lookup="cardStore.lookup.value"
        :name="entry.leader || 'Tournament deck'"
        :subtitle="subtitle"
        :missing="library.missing"
        closable
        duplicate-label="Add to decks"
        duplicate-title="Save a copy in your decks"
        :duplicate-busy="adding"
        :notice="copied"
        @copy="copy"
        @duplicate="addToDecks"
        @close="emit('close')"
        @open="selected = $event"
      >
        <template #actions>
          <a v-if="deck.source" :href="deck.source" target="_blank" rel="noopener noreferrer">View on {{ host(deck.source) }}</a>
        </template>
      </DeckView>
    </div>
    <CardDetail v-if="selected" :card="selected" :printings="cardStore.printingsOf(selected)" @select="selected = $event" @close="selected = null" />
  </div>
</template>
