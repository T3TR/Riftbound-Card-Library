<script setup>
// One legend in the Meta Breakdown, in a popup: from its top-8 decks in the period, the
// 10 cards each of its domains' decks run most (plus Colorless when they run any), as
// "90% of decks ×3" (hover for every copy count), and its 4 most common battlefields.
// Click a card for its details, stacked above; Escape closes one layer at a time.
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue';
import { legendBreakdown, shareLabel, spreadLabel } from '../tournaments/breakdown.js';
import { printingKey } from '../filters/normalize.js';
import { cardStore } from '../stores/cards.js';
import { glyphStore } from '../stores/glyphs.js';
import DeckTile from './DeckTile.vue';
import GlyphIcon from './GlyphIcon.vue';
import LegendLabel from './LegendLabel.vue';

const CardDetail = defineAsyncComponent(() => import('./CardDetail.vue'));

const props = defineProps({
  leader: { type: String, required: true },
  entries: { type: Array, required: true }, // topEntries() for the period
  decks: { type: Array, required: true }, // /api/tournaments/decklists rows
  cardIndex: { type: Map, required: true },
  legendIndex: { type: Map, required: true },
  rangeLabel: { type: String, default: '' }, // "1 month"
});
const emit = defineEmits(['close']);

const data = computed(() => legendBreakdown(props.leader, props.entries, props.decks, props.cardIndex));
const legendCard = computed(() => props.legendIndex.get(printingKey(props.leader.split(' / ')[0])) ?? null);
const topChampion = computed(() => data.value.champions[0] ?? null);
const otherChampions = computed(() => data.value.champions.slice(1).filter((c) => c.card));
const pct = (x) => `${Math.round(x * 100)}%`;
const pricesOn = computed(() => Boolean(cardStore.state.meta?.prices?.enabled));
const selected = ref(null);
const onKey = (e) => e.key === 'Escape' && !selected.value && emit('close');
const panel = ref(null);
onMounted(() => {
  window.addEventListener('keydown', onKey);
  panel.value?.focus();
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="detail-backdrop deck-modal-backdrop" @click.self="emit('close')">
    <div ref="panel" class="deck-modal legend-modal" role="dialog" aria-modal="true" :aria-label="`${leader}: most played cards`" tabindex="-1">
      <button type="button" class="detail-close" aria-label="Close" @click="emit('close')">×</button>
      <header class="deck-modal-head">
        <p class="deck-note">Top-8 decks{{ rangeLabel ? `, last ${rangeLabel}` : '' }}</p>
        <h2><LegendLabel :leader="leader" :index="legendIndex" /></h2>
        <p class="deck-note">
          From <b>{{ data.decks }}</b> {{ data.decks === 1 ? 'decklist' : 'decklists' }}. Champion and main deck cards, by the share of decks
          that run them, with the most common number of copies (hover a card for every count).
        </p>
      </header>

      <p v-if="!data.decks" class="status">No published decklists for this legend in this period.</p>
      <template v-else>
        <!-- The legend and the champion its decks chose, large, as in the deck builder -->
        <div class="legend-modal-hero">
          <figure v-if="legendCard" class="legend-hero-card">
            <figcaption>Legend</figcaption>
            <DeckTile :card="legendCard" :id="legendCard.id" :label="`${legendCard.name}: details`" @open="selected = legendCard" />
          </figure>
          <figure v-if="topChampion?.card" class="legend-hero-card">
            <figcaption>Champion · {{ Math.round(topChampion.share * 100) }}% of decks</figcaption>
            <DeckTile :card="topChampion.card" :id="topChampion.card.id" :label="`${topChampion.card.name}: details`" @open="selected = topChampion.card" />
          </figure>
          <div v-if="otherChampions.length" class="legend-hero-others">
            <p class="deck-note">Other champions</p>
            <figure v-for="c in otherChampions" :key="c.card.id" class="breakdown-card">
              <DeckTile :card="c.card" :id="c.card.id" :label="`${c.card.name}: details`" @open="selected = c.card" />
              <figcaption>{{ Math.round(c.share * 100) }}% of decks</figcaption>
            </figure>
          </div>
        </div>
        <section v-for="s in data.sections" :key="s.domain" class="legend-modal-section">
          <h3><GlyphIcon v-if="s.domain !== 'Colorless'" :glyph="glyphStore.domainGlyph(s.domain)" /> {{ s.domain }}</h3>
          <div v-if="s.cards.length" class="breakdown-cards">
            <figure v-for="c in s.cards" :key="c.card.id" class="breakdown-card" :title="`${c.card.name}: in ${c.decks} of ${data.decks} decks. ${spreadLabel(c)}`">
              <DeckTile :card="c.card" :id="c.card.id" :label="`${c.card.name}: details`" :prices="pricesOn" @open="selected = c.card" />
              <figcaption>{{ shareLabel(c) }}</figcaption>
            </figure>
          </div>
          <p v-else class="deck-note">No data</p>
        </section>

        <section class="legend-modal-section">
          <h3>Battlefields</h3>
          <div v-if="data.battlefields.length" class="breakdown-cards battlefields">
            <figure v-for="b in data.battlefields" :key="b.name" class="breakdown-card battlefield" :title="`${b.name}: in ${b.decks} of ${data.decks} decks`">
              <DeckTile v-if="b.card" :card="b.card" :id="b.card.id" :label="`${b.card.name}: details`" :prices="pricesOn" @open="selected = b.card" />
              <span v-else class="deck-modal-text">{{ b.name }}</span>
              <figcaption>{{ pct(b.share) }}</figcaption>
            </figure>
          </div>
          <p v-else class="deck-note">No data</p>
        </section>
      </template>
    </div>
    <CardDetail v-if="selected" :card="selected" :printings="cardStore.printingsOf(selected)" @select="selected = $event" @close="selected = null" />
  </div>
</template>
