<script setup>
// The Meta Breakdown page (#/meta/breakdown), for a period (1 month, 6 months, all time).
// From the top: the legends in the top 8 (top-8 places and wins) beside a bar chart of their
// domains; every legend played in the period (all players, not just the top 8: top-8
// places, wins, meta share and average deck price); then for each domain the 10 cards most
// decks run (champion and main deck), in a row that scrolls sideways. Click a legend for
// its most played cards and battlefields, a card for its details.
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { cardStore } from '../stores/cards.js';
import { DEFAULT_RANGE, RANGES, cardIndex, legendIndex, rangeOf } from '../tournaments/tournaments.js';
import { ALL_TABLE, DOMAINS, TOP8_TABLE, copiesLabel, deckEntries, deckFraction, domainCounts, legendCosts, legendTable, topCards, topEntries } from '../tournaments/breakdown.js';
import { readQuery, writeQuery } from '../tournaments/pageQuery.js';
import { glyphStore } from '../stores/glyphs.js';
import DomainChart from '../components/DomainChart.vue';
import DeckTile from '../components/DeckTile.vue';
import GlyphIcon from '../components/GlyphIcon.vue';
import LegendsTable from '../components/LegendsTable.vue';
import LegendBreakdownModal from '../components/LegendBreakdownModal.vue';

const CardDetail = defineAsyncComponent(() => import('../components/CardDetail.vue'));

const state = ref({ loading: true, enabled: true, error: null, tournaments: [], decks: [] });
onMounted(async () => {
  try {
    const [list, decks] = await Promise.all(['/api/tournaments', '/api/tournaments/decklists'].map((u) => fetch(u).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))));
    state.value = { loading: false, enabled: list.enabled, error: null, tournaments: list.tournaments ?? [], decks: decks.decks ?? [] };
  } catch (err) {
    state.value = { ...state.value, loading: false, error: `Could not load tournaments: ${err.message}` };
  }
});

const range = ref(rangeOf(readQuery('range')));
watch(range, (r) => writeQuery('range', r === DEFAULT_RANGE ? null : r));
onBeforeUnmount(() => writeQuery('range', null));

const legends = computed(() => legendIndex(cardStore.cards.value));
const cardsByName = computed(() => cardIndex(cardStore.cards.value));
// The top 8 (the first table and the chart) and every published decklist (the rest of the page)
const entries = computed(() => topEntries(state.value.tournaments, range.value, legends.value));
const deckList = computed(() => deckEntries(state.value.tournaments, state.value.decks, range.value, legends.value));
const tournamentCount = computed(() => new Set([...entries.value, ...deckList.value].map((e) => e.tid)).size);
const domains = computed(() => domainCounts(entries.value));
const topTable = computed(() => legendTable(entries.value));
const allTable = computed(() => legendTable(deckList.value));
const costs = computed(() => legendCosts(deckList.value, state.value.decks, cardsByName.value));
const cards = computed(() => topCards(deckList.value, state.value.decks, cardsByName.value));
const top8Decks = computed(() => deckList.value.filter((e) => e.top8).length);
const pricesOn = computed(() => Boolean(cardStore.state.meta?.prices?.enabled));
const allColumns = computed(() => (pricesOn.value ? ALL_TABLE.columns : ALL_TABLE.columns.filter((c) => c !== 'price')));
const rangeLabel = computed(() => RANGES.find((r) => r.value === range.value)?.label.toLowerCase());
const legendOpen = ref(null); // the leader whose popup is open

const selected = ref(null);
</script>

<template>
  <main class="container breakdown-page">
    <div class="tournaments-bar breakdown-bar">
      <h1 class="item-title tournaments-title">Meta Breakdown</h1>
      <div class="segmented" role="group" aria-label="Time">
        <button v-for="r in RANGES" :key="r.value" type="button" :class="{ active: range === r.value }" :aria-pressed="range === r.value" @click="range = r.value">
          {{ r.label }}
        </button>
      </div>
      <span v-if="!state.loading && state.enabled && !state.error" class="collection-count" role="status">
        From <b>{{ tournamentCount.toLocaleString() }}</b> tournaments, <b>{{ cards.deckCount.toLocaleString() }}</b> decklists
        ({{ top8Decks.toLocaleString() }} in the top 8)
      </span>
    </div>

    <p v-if="state.error" class="error">{{ state.error }}</p>
    <p v-else-if="state.loading" class="status">Loading tournaments…</p>
    <div v-else-if="!state.enabled" class="tournaments-setup">
      <p>The breakdown is built from TopDeck.gg tournament results. Add <code>TOPDECK_API_KEY</code> to <code>.env</code> (see the Tournaments page) and restart the server.</p>
    </div>
    <p v-else-if="!entries.length" class="status">No top-8 results with a known legend in the last {{ rangeLabel }}. Try a longer time range.</p>

    <template v-else>
      <!-- The top 8: its legends beside their domains -->
      <div class="breakdown-top">
        <section class="breakdown-panel breakdown-top8">
          <h2>Legends in the top 8</h2>
          <p class="deck-note">Click a legend for its most played cards and battlefields.</p>
          <div class="breakdown-scroll-wrap">
            <div class="breakdown-scroll">
              <LegendsTable :rows="topTable" :columns="TOP8_TABLE.columns" :default-sort="TOP8_TABLE.sort" :legend-index="legends" label="Legends in the top 8" @open="legendOpen = $event" />
            </div>
          </div>
        </section>
        <section class="breakdown-panel breakdown-domains">
          <h2>Domains in the top 8</h2>
          <p class="deck-note" title="A two-domain legend counts for both of its domains">Domain distribution of legends in the top 8</p>
          <DomainChart :counts="domains" :total="entries.length" />
        </section>
      </div>

      <section class="breakdown-panel">
        <h2>All legends</h2>
        <p class="deck-note">
          One row per legend, from every published decklist in the period, top 8 or not
          (<b>{{ deckList.length.toLocaleString() }}</b> decklists). Meta share is the legend's share of those decklists.
        </p>
        <LegendsTable :rows="allTable" :columns="allColumns" :default-sort="ALL_TABLE.sort" :costs="costs" :legend-index="legends" label="All legends" @open="legendOpen = $event" />
      </section>

      <section class="breakdown-panel">
        <h2>Most played cards by domain</h2>
        <p class="deck-note">
          From every published decklist in the period: the champion and main deck (not legends, battlefields, runes or the sideboard), ranked by
          how many decks run the card. Colorless cards aren't a domain, so they're left out.
        </p>
        <div v-for="d in DOMAINS" :key="d" class="breakdown-domain">
          <h3><GlyphIcon :glyph="glyphStore.domainGlyph(d)" /> {{ d }}</h3>
          <div v-if="cards.byDomain[d].length" class="breakdown-cards">
            <figure v-for="c in cards.byDomain[d]" :key="c.card.id" class="breakdown-card">
              <DeckTile :card="c.card" :id="c.card.id" :label="`${c.card.name}: details`" :prices="pricesOn" preview @open="selected = c.card" />
              <figcaption>
                <span>{{ deckFraction(c.decks, cards.deckCount) }}</span>
                <span>{{ copiesLabel(c) }}</span>
              </figcaption>
            </figure>
          </div>
          <p v-else class="deck-note">No data</p>
        </div>
      </section>
    </template>
  </main>
  <LegendBreakdownModal
    v-if="legendOpen"
    :leader="legendOpen"
    :entries="deckList"
    :decks="state.decks"
    :card-index="cardsByName"
    :legend-index="legends"
    :range-label="rangeLabel"
    @close="legendOpen = null"
  />
  <CardDetail v-if="selected" :card="selected" :printings="cardStore.printingsOf(selected)" @select="selected = $event" @close="selected = null" />
</template>
