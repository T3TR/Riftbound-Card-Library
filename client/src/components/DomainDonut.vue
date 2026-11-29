<script setup>
// The deck view's (quick view, tournament decklists) Power Costs and Rune Split in one chart: on the
// left each one's key stacked (its pill and count, the total beside the title), on the right a donut
// whose ring is the power costs, with the rune split as a pie in its middle. Each slice's share
// is written on it; a two-domain slice is striped in both colours.
import { computed } from 'vue';
import { DOMAIN_COLORS } from '../library/curve.js';
import { pieSlices } from '../builder/overview.js';
import DomainPill from './DomainPill.vue';

const props = defineProps({
  /** { rows: [{ key, domains, count, pct }], total } */
  power: { type: Object, required: true },
  runes: { type: Object, required: true },
  hint: { type: String, default: '' },
});
const RING = { r: 48, inner: 30 }; // the power ring, from the middle of the chart
const PIE = 27; // the rune pie inside it
const uid = `donut-${Math.random().toString(36).slice(2, 8)}`;
const patternId = (key) => `${uid}-${String(key).replace(/[^a-z]/gi, '')}`;
const fillFor = (r) => (r.domains.length > 1 ? `url(#${patternId(r.key)})` : DOMAIN_COLORS[r.domains[0]] ?? DOMAIN_COLORS.Colorless);
const ring = computed(() =>
  pieSlices(props.power.rows, { r: RING.r, labelAt: (RING.r + RING.inner) / 2 / RING.r }).map((s) => ({ ...s, fill: fillFor(s) })),
);
const pie = computed(() => pieSlices(props.runes.rows, { r: PIE }).map((s) => ({ ...s, fill: fillFor(s) })));
const hybrids = computed(() => props.power.rows.filter((r) => r.domains.length > 1));
const pct = (v) => `${Math.round(v)}%`;
const name = (r) => (r.domains.length ? r.domains.join('/') : 'Any');
const keys = computed(() => [
  { id: 'power', title: 'Power Costs', hint: props.hint, ...props.power },
  { id: 'runes', title: 'Rune Split', hint: 'Runes by domain', ...props.runes },
]);
const describe = (k) => `${k.title}: ${k.rows.length ? k.rows.map((r) => `${name(r)} ${r.count} (${pct(r.pct)})`).join(', ') : 'none'}`;
</script>

<template>
  <section class="dv-donut" aria-label="Power costs and rune split">
    <div class="dv-donut-keys">
      <div v-for="k in keys" :key="k.id" class="dv-donut-key">
        <span class="dv-stat-label" :title="k.hint">{{ k.title }} <b>{{ k.total }}</b></span>
        <ul v-if="k.rows.length">
          <li v-for="r in k.rows" :key="r.key" :title="`${name(r)}: ${r.count} (${pct(r.pct)})`">
            <DomainPill :domains="r.domains.length ? r.domains : ['Colorless']" />
            <b>{{ r.count }}</b>
          </li>
        </ul>
        <span v-else class="deck-note">{{ k.id === 'runes' ? 'No Runes' : 'None' }}</span>
      </div>
    </div>
    <div class="dv-donut-chart">
      <svg viewBox="0 0 100 100" class="ov-pie-svg" role="img" :aria-label="`${describe(keys[0])}. ${describe(keys[1])}.`">
        <defs>
          <pattern v-for="h in hybrids" :id="patternId(h.key)" :key="h.key" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect v-for="(d, i) in h.domains" :key="d" :x="(8 / h.domains.length) * i" y="0" :width="8 / h.domains.length" height="8" :fill="DOMAIN_COLORS[d]" />
          </pattern>
        </defs>
        <path v-for="s in ring" :key="s.key" :d="s.d" :fill="s.fill" class="ov-pie-slice">
          <title>Power: {{ name(s) }}: {{ s.count }} ({{ pct(s.pct) }})</title>
        </path>
        <circle cx="50" cy="50" :r="RING.inner" class="dv-donut-hole" />
        <path v-for="s in pie" :key="`r-${s.key}`" :d="s.d" :fill="s.fill" class="ov-pie-slice">
          <title>Runes: {{ name(s) }}: {{ s.count }} ({{ pct(s.pct) }})</title>
        </path>
        <template v-for="s in ring" :key="`t-${s.key}`">
          <text v-if="s.pct >= 6" :x="s.lx" :y="s.ly" text-anchor="middle" dominant-baseline="central" class="ov-pie-pct">{{ pct(s.pct) }}</text>
        </template>
        <template v-for="s in pie" :key="`rt-${s.key}`">
          <text v-if="s.pct >= 10" :x="s.lx" :y="s.ly" text-anchor="middle" dominant-baseline="central" class="ov-pie-pct">{{ pct(s.pct) }}</text>
        </template>
      </svg>
    </div>
  </section>
</template>
