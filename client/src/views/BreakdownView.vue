<script setup>
// The Meta Breakdown page (#/meta/breakdown), for a period (1 month, 6 months, all time).
// From the top: the legends in the top 8 (top-8 places and wins) beside a bar chart of their
// domains; every legend played in the period (every player with a known legend, decklist or
// not: win rate, wins, meta share and average deck price); then for each domain the 10 cards most
// decks run (champion and main deck), in a row that scrolls sideways. Click a legend for
// its most played cards and battlefields, a card for its details.
import { computed, defineAsyncComponent, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef, watch } from 'vue';
import { tournamentStore } from '../tournaments/store.js';
import { cardStore } from '../stores/cards.js';
import { DEFAULT_RANGE, RANGES, rangeOf } from '../tournaments/tournaments.js';
import { ALL_TABLE, DOMAINS, TOP8_TABLE, domainCardTip, shareOfDecks } from '../tournaments/breakdown.js';
import { analysisFor, indexesOf } from '../tournaments/breakdownCache.js';
import { readQuery, writeQuery } from '../tournaments/pageQuery.js';
import { glyphStore } from '../stores/glyphs.js';
import DomainChart from '../components/DomainChart.vue';
import DeckTile from '../components/DeckTile.vue';
import GlyphIcon from '../components/GlyphIcon.vue';
import LegendsTable from '../components/LegendsTable.vue';
import LegendBreakdownModal from '../components/LegendBreakdownModal.vue';
import PageBar from '../components/PageBar.vue';

const CardDetail = defineAsyncComponent(() => import('../components/CardDetail.vue'));

// The data comes from the shared tournament store, for the selected range (every range is
// preloaded in the background after start-up; each is fetched once): the tournaments' top-cut legends and
// the published decklists
const error = ref(null);
const data = shallowRef(null); // { range, list, decks }
async function ensureData() {
  const r = range.value;
  try {
    const [list, decks] = await Promise.all([tournamentStore.loadMeta(r), tournamentStore.loadDecks(r)]);
    if (r === range.value) data.value = { range: r, list, decks };
    error.value = null;
  } catch (err) {
    error.value = `Could not load tournaments: ${err.message}`;
  }
}
onMounted(ensureData);
onActivated(ensureData); // reloads only what a finished refresh invalidated
const state = computed(() => {
  const d = data.value?.range === range.value ? data.value : null;
  return { loading: !error.value && !d, enabled: d?.list.enabled ?? true, error: error.value, tournaments: d?.list.tournaments ?? [], decks: d?.decks ?? [] };
});

// ?range= belongs to this page while it's shown (the page stays alive when hidden)
const range = ref(rangeOf(readQuery('range')));
const writeRange = (r) => writeQuery('range', r === DEFAULT_RANGE ? null : r);
watch(range, writeRange);
watch(range, ensureData);
onActivated(() => writeRange(range.value));
onDeactivated(() => writeQuery('range', null));
onBeforeUnmount(() => writeQuery('range', null));

// Indexes and each period's numbers are kept in breakdownCache.js (the app works them out in
// the background after start-up), so opening the page or switching periods is instant
const legends = computed(() => indexesOf(cardStore.cards.value).legends);
const cardsByName = computed(() => indexesOf(cardStore.cards.value).byName);
const analysis = computed(() => analysisFor({ range: range.value, tournaments: state.value.tournaments, decks: state.value.decks, cards: cardStore.cards.value }));
const entries = computed(() => analysis.value.entries);
const deckList = computed(() => analysis.value.deckList);
const tournamentCount = computed(() => analysis.value.tournamentCount);
const domains = computed(() => analysis.value.domains);
const topTable = computed(() => analysis.value.topTable);
const allTable = computed(() => analysis.value.allTable);
const costs = computed(() => analysis.value.costs);
const cards = computed(() => analysis.value.cards);
const top8Decks = computed(() => analysis.value.top8Decks);
const players = computed(() => analysis.value.players);
const pricesOn = computed(() => Boolean(cardStore.state.meta?.prices?.enabled));
const allColumns = computed(() => (pricesOn.value ? ALL_TABLE.columns : ALL_TABLE.columns.filter((c) => c !== 'price')));
const rangeLabel = computed(() => RANGES.find((r) => r.value === range.value)?.label.toLowerCase());
const legendOpen = ref(null); // the leader whose popup is open

const selected = ref(null);
</script>

<template>
  <PageBar title="Meta Breakdown" class="tournaments-bar breakdown-bar">
    <div class="segmented" role="group" aria-label="Time">
      <button v-for="r in RANGES" :key="r.value" type="button" :class="{ active: range === r.value }" :aria-pressed="range === r.value" @click="range = r.value">
        {{ r.label }}
      </button>
    </div>
    <!-- Tournaments and players: both sources. Decklists: only TopDeck publishes them (UVS has results only) -->
    <span v-if="!state.loading && state.enabled && !state.error" class="collection-count" role="status">
      From <b>{{ tournamentCount.toLocaleString() }}</b> tournaments and <b>{{ players.toLocaleString() }}</b> players with a known legend;
      <span title="Card lists come from TopDeck.gg only: UVS Games results have no decklists"><b>{{ cards.deckCount.toLocaleString() }}</b> decklists ({{ top8Decks.toLocaleString() }} in the top 8)</span>
    </span>
  </PageBar>

  <main class="container breakdown-page">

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
          <header class="section-head">
            <h2>Legends in the top 8</h2>
            <p class="deck-note">Click a legend for its most played cards and battlefields.</p>
          </header>
          <div class="breakdown-scroll-wrap">
            <div class="breakdown-scroll">
              <LegendsTable :rows="topTable" :columns="TOP8_TABLE.columns" :default-sort="TOP8_TABLE.sort" :legend-index="legends" label="Legends in the top 8" @open="legendOpen = $event" />
            </div>
          </div>
        </section>
        <section class="breakdown-panel breakdown-domains">
          <header class="section-head">
            <h2>Domains in the top 8</h2>
            <p class="deck-note" title="A two-domain legend counts for both of its domains">Domain distribution of legends in the top 8</p>
          </header>
          <DomainChart :counts="domains" :total="entries.length" />
        </section>
      </div>

      <section class="breakdown-panel">
        <header class="section-head"><h2>All legends</h2></header>
        <div class="breakdown-scroll breakdown-scroll-rows">
          <LegendsTable :rows="allTable" :columns="allColumns" :default-sort="ALL_TABLE.sort" :costs="costs" :legend-index="legends" label="All legends" @open="legendOpen = $event" />
        </div>
      </section>

      <section class="breakdown-panel">
        <header class="section-head"><h2>Most played cards by domain</h2></header>
        <div v-for="d in DOMAINS" :key="d" class="breakdown-domain">
          <h3><GlyphIcon :glyph="glyphStore.domainGlyph(d)" /> {{ d }}</h3>
          <div v-if="cards.byDomain[d].length" class="breakdown-cards">
            <figure v-for="c in cards.byDomain[d]" :key="c.card.id" class="breakdown-card">
              <DeckTile :card="c.card" :id="c.card.id" :label="`${c.card.name}: details`" :prices="pricesOn" preview @open="selected = c.card" />
              <figcaption :title="domainCardTip(c, d, cards.domainDecks[d])">{{ shareOfDecks(c) }}</figcaption>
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
