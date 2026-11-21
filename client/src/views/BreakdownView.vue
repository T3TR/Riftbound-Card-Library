<script setup>
// The Meta Breakdown page (#/meta/breakdown): who made top 8 in a period (1 month,
// 6 months, all time). From the top: a bar chart of the domains among those legends,
// the legends by top-8 appearances (click one for its most played cards and
// battlefields), then for each domain the 10 cards most of their decks run (champion
// and main deck), in a row that scrolls sideways. Click a card for its details.
import { hoverPreview } from '../library/hoverPreview.js';
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { cardStore } from '../stores/cards.js';
import { DEFAULT_RANGE, RANGES, cardIndex, legendIndex, rangeOf } from '../tournaments/tournaments.js';
import { DOMAINS, LEGEND_SORTS, fractionLabel, domainCounts, legendCosts, legendTable, sortLegendTable, topCards, topEntries } from '../tournaments/breakdown.js';
import { formatEur, formatUsd } from '../prices.js';
import { readQuery, writeQuery } from '../tournaments/pageQuery.js';
import { glyphStore } from '../stores/glyphs.js';
import DomainChart from '../components/DomainChart.vue';
import DeckTile from '../components/DeckTile.vue';
import GlyphIcon from '../components/GlyphIcon.vue';
import LegendLabel from '../components/LegendLabel.vue';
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
const entries = computed(() => topEntries(state.value.tournaments, range.value, legends.value));
const tournamentCount = computed(() => new Set(entries.value.map((e) => e.tid)).size);
const domains = computed(() => domainCounts(entries.value));
const costs = computed(() => legendCosts(entries.value, state.value.decks, cardsByName.value));
// Sort by one column at a time: Top 8 placements (most first) unless a header is clicked
const sortKey = ref('count');
const sortDir = ref('desc');
function sortBy(key) {
  if (sortKey.value === key) sortDir.value = sortDir.value === 'desc' ? 'asc' : 'desc';
  else {
    sortKey.value = key;
    sortDir.value = 'desc';
  }
}
const ariaSort = (key) => (sortKey.value === key ? (sortDir.value === 'desc' ? 'descending' : 'ascending') : 'none');
const table = computed(() => sortLegendTable(legendTable(entries.value), sortKey.value, sortDir.value, costs.value));
const cards = computed(() => topCards(entries.value, state.value.decks, cardsByName.value));
const pricesOn = computed(() => Boolean(cardStore.state.meta?.prices?.enabled));
const whole = (fmt, v) => fmt(v)?.replace(/\.00$/, '') ?? '–';
const approxTip = (c) => `About ${Math.round(c.unpriced)} cards per deck have no price and count as $0`;
// Hover a legend's name for a large image of its card (the deck builder's hover preview)
const at = (e) => ({ x: e.clientX, y: e.clientY });
const legendCardOf = (r) => r.legends?.[0]?.card ?? null;
const rangeLabel = computed(() => RANGES.find((r) => r.value === range.value)?.label.toLowerCase());
const percent = (x) => `${(x * 100).toFixed(1)}%`;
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
        From <b>{{ tournamentCount.toLocaleString() }}</b> tournaments: <b>{{ entries.length.toLocaleString() }}</b> top-8 places,
        <b>{{ cards.deckCount.toLocaleString() }}</b> decklists
      </span>
    </div>

    <p v-if="state.error" class="error">{{ state.error }}</p>
    <p v-else-if="state.loading" class="status">Loading tournaments…</p>
    <div v-else-if="!state.enabled" class="tournaments-setup">
      <p>The breakdown is built from TopDeck.gg tournament results. Add <code>TOPDECK_API_KEY</code> to <code>.env</code> (see the Tournaments page) and restart the server.</p>
    </div>
    <p v-else-if="!entries.length" class="status">No top-8 results with a known legend in the last {{ rangeLabel }}. Try a longer time range.</p>

    <template v-else>
      <section class="breakdown-panel">
        <h2>Domains in the top 8</h2>
        <p class="deck-note" title="A two-domain legend counts for both of its domains">Domain distribution of legends in the top 8</p>
        <DomainChart :counts="domains" :total="entries.length" />
      </section>

      <section class="breakdown-panel">
        <h2>Legends in the top 8</h2>
        <p class="deck-note">Click a legend for its most played cards and battlefields.</p>
        <table class="breakdown-table">
          <thead>
            <tr>
              <th scope="col">Legend</th>
              <th
                v-for="(col, key) in LEGEND_SORTS"
                v-show="key !== 'price' || pricesOn"
                :key="key"
                scope="col"
                :class="['num', { cost: key === 'price' }]"
                :aria-sort="ariaSort(key)"
              >
                <button type="button" :class="['sort-head', { active: sortKey === key }]" :title="`Sort by ${col.label.toLowerCase()}`" @click="sortBy(key)">
                  {{ col.label }}
                  <span class="sort-arrow" aria-hidden="true">{{ sortKey === key ? (sortDir === 'desc' ? '▼' : '▲') : '↕' }}</span>
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in table" :key="r.leader">
              <th scope="row">
                <button
                  type="button"
                  class="breakdown-legend"
                  :aria-label="`${r.leader}: most played cards and battlefields`"
                  @click="legendOpen = r.leader"
                  @mouseenter="legendCardOf(r) && hoverPreview.enter(legendCardOf(r), at($event), $event.currentTarget)"
                  @mousemove="hoverPreview.move(at($event))"
                  @mouseleave="hoverPreview.leave()"
                >
                  <LegendLabel :leader="r.leader" :index="legends" />
                </button>
              </th>
              <td class="num">{{ r.count }}</td>
              <td class="num">{{ r.wins }}</td>
              <td class="num">{{ percent(r.share) }}</td>
              <td v-if="pricesOn" class="num cost">
                <template v-if="costs.get(r.leader)">
                  <span v-if="costs.get(r.leader).unpriced >= 0.5" class="cost-approx" :title="approxTip(costs.get(r.leader))">~</span>
                  <span class="cost-price" title="TCGplayer market price"><img src="/brand/tcgplayer.png" alt="TCGplayer" width="16" height="16" />{{ whole(formatUsd, costs.get(r.leader).usd) }}</span>
                  <span class="cost-sep" aria-hidden="true">/</span>
                  <span class="cost-price" title="Cardmarket low price"><img src="/brand/cardmarket.png" alt="Cardmarket" width="16" height="16" />{{ whole(formatEur, costs.get(r.leader).eur) }}</span>
                </template>
                <template v-else>–</template>
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section class="breakdown-panel">
        <h2>Most played cards by domain</h2>
        <p class="deck-note">
          From the top-8 decklists: the champion and main deck (not legends, battlefields, runes or the sideboard), ranked by
          how many decks run the card. Colorless cards aren't a domain, so they're left out.
        </p>
        <div v-for="d in DOMAINS" :key="d" class="breakdown-domain">
          <h3><GlyphIcon :glyph="glyphStore.domainGlyph(d)" /> {{ d }}</h3>
          <div v-if="cards.byDomain[d].length" class="breakdown-cards">
            <figure v-for="c in cards.byDomain[d]" :key="c.card.id" class="breakdown-card">
              <DeckTile :card="c.card" :id="c.card.id" :label="`${c.card.name}: details`" :prices="pricesOn" @open="selected = c.card" />
              <figcaption>{{ fractionLabel(c, cards.deckCount) }}</figcaption>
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
    :entries="entries"
    :decks="state.decks"
    :card-index="cardsByName"
    :legend-index="legends"
    :range-label="rangeLabel"
    @close="legendOpen = null"
  />
  <CardDetail v-if="selected" :card="selected" :printings="cardStore.printingsOf(selected)" @select="selected = $event" @close="selected = null" />
</template>
