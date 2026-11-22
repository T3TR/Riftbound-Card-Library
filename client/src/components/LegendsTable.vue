<script setup>
// A Meta Breakdown legends table: one row per legend, sortable by one column at a time
// (click a header; again to reverse), striped, with a large card preview on hover. Click a
// legend to open its popup.
import { computed, ref } from 'vue';
import { LEGEND_SORTS, sortLegendTable } from '../tournaments/breakdown.js';
import { formatEur, formatUsd } from '../prices.js';
import { hoverPreview } from '../library/hoverPreview.js';
import LegendLabel from './LegendLabel.vue';

const props = defineProps({
  rows: { type: Array, required: true }, // legendTable()
  columns: { type: Array, required: true }, // LEGEND_SORTS keys, in order
  defaultSort: { type: Object, required: true }, // { key, dir }
  costs: { type: Map, default: () => new Map() }, // legendCosts()
  legendIndex: { type: Map, required: true },
  label: { type: String, default: 'Legends' },
});
const emit = defineEmits(['open']);

const sortKey = ref(props.defaultSort.key);
const sortDir = ref(props.defaultSort.dir);
function sortBy(key) {
  if (sortKey.value === key) sortDir.value = sortDir.value === 'desc' ? 'asc' : 'desc';
  else {
    sortKey.value = key;
    sortDir.value = 'desc';
  }
}
const ariaSort = (key) => (sortKey.value === key ? (sortDir.value === 'desc' ? 'descending' : 'ascending') : 'none');
const sorted = computed(() => sortLegendTable(props.rows, sortKey.value, sortDir.value, props.costs));

const whole = (fmt, v) => fmt(v)?.replace(/\.00$/, '') ?? '–';
const approxTip = (c) => `About ${Math.round(c.unpriced)} cards per deck have no price and count as $0`;
const percent = (x) => `${(x * 100).toFixed(1)}%`;
const at = (e) => ({ x: e.clientX, y: e.clientY });
const legendCardOf = (r) => r.legends?.[0]?.card ?? null;
</script>

<template>
  <table class="breakdown-table" :aria-label="label">
    <thead>
      <tr>
        <th scope="col">Legend</th>
        <th v-for="key in columns" :key="key" scope="col" :class="['num', { cost: key === 'price' }]" :aria-sort="ariaSort(key)">
          <button type="button" :class="['sort-head', { active: sortKey === key }]" :title="LEGEND_SORTS[key].tip ? `${LEGEND_SORTS[key].tip}. Click to sort.` : `Sort by ${LEGEND_SORTS[key].label.toLowerCase()}`" @click="sortBy(key)">
            {{ LEGEND_SORTS[key].label }}
            <span class="sort-arrow" aria-hidden="true">{{ sortKey === key ? (sortDir === 'desc' ? '▼' : '▲') : '↕' }}</span>
          </button>
        </th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="r in sorted" :key="r.leader">
        <th scope="row">
          <button
            type="button"
            class="breakdown-legend"
            :aria-label="`${r.leader}: most played cards and battlefields`"
            @click="emit('open', r.leader)"
            @mouseenter="legendCardOf(r) && hoverPreview.enter(legendCardOf(r), at($event), $event.currentTarget)"
            @mousemove="hoverPreview.move(at($event))"
            @mouseleave="hoverPreview.leave()"
          >
            <LegendLabel :leader="r.leader" :index="legendIndex" />
          </button>
        </th>
        <template v-for="key in columns" :key="key">
          <td v-if="key === 'top8'" class="num">{{ r.top8 }}</td>
          <td v-else-if="key === 'winRate'" class="num" :title="`${r.matches.wins}-${r.matches.losses}-${r.matches.draws} (wins-losses-draws)`">{{ r.winRate === null ? '–' : percent(r.winRate) }}</td>
          <td v-else-if="key === 'wins'" class="num">{{ r.wins }}</td>
          <td v-else-if="key === 'share'" class="num">{{ percent(r.share) }}</td>
          <td v-else-if="key === 'price'" class="num cost">
            <template v-if="costs.get(r.leader)">
              <span v-if="costs.get(r.leader).unpriced >= 0.5" class="cost-approx" :title="approxTip(costs.get(r.leader))">~</span>
              <span class="cost-price" title="TCGplayer market price"><img src="/brand/tcgplayer.png" alt="TCGplayer" width="16" height="16" />{{ whole(formatUsd, costs.get(r.leader).usd) }}</span>
              <span class="cost-sep" aria-hidden="true">/</span>
              <span class="cost-price" title="Cardmarket low price"><img src="/brand/cardmarket.png" alt="Cardmarket" width="16" height="16" />{{ whole(formatEur, costs.get(r.leader).eur) }}</span>
            </template>
            <template v-else>–</template>
          </td>
        </template>
      </tr>
    </tbody>
  </table>
</template>
