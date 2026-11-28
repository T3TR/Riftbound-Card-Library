<script setup>
// One half of the Overview's Power Costs | Rune Split box: the title and Total, beneath it each domain as
// its pill with the count (a hybrid's two pills together; `named`: "Fury: 5", "Hybrid: 3"), then the pie chart filling the rest,
// each slice's share written on it. A two-domain slice is striped in both colours.
import { computed } from 'vue';
import { DOMAIN_COLORS } from '../library/curve.js';
import { pieSlices } from '../builder/overview.js';
import DomainPill from './DomainPill.vue';

const props = defineProps({
  title: { type: String, required: true },
  /** [{ key, domains, count, pct }] */
  rows: { type: Array, required: true },
  total: { type: Number, required: true },
  hint: { type: String, default: '' },
  empty: { type: String, default: 'None' },
  /** Name each entry: "Fury: 5", a hybrid "Hybrid: 3" */
  named: { type: Boolean, default: false },
});
const uid = `pie-${Math.random().toString(36).slice(2, 8)}`;
const patternId = (key) => `${uid}-${String(key).replace(/[^a-z]/gi, '')}`;
const fillFor = (r) => (r.domains.length > 1 ? `url(#${patternId(r.key)})` : DOMAIN_COLORS[r.domains[0]] ?? DOMAIN_COLORS.Colorless);
const slices = computed(() => pieSlices(props.rows).map((s) => ({ ...s, fill: fillFor(s) })));
const hybrids = computed(() => props.rows.filter((r) => r.domains.length > 1));
const name = (r) => (r.domains.length ? r.domains.join(' / ') : 'Any');
const pct = (v) => `${Math.round(v)}%`;
</script>

<template>
  <section class="ov-pie" :aria-label="title">
    <div class="ov-pie-head">
      <span class="dv-stat-label" :title="hint">{{ title }}</span>
      <span v-if="rows.length" class="ov-pie-total">Total <b>{{ total }}</b></span>
    </div>
    <ul v-if="rows.length" class="ov-pie-key">
      <li v-for="r in rows" :key="r.key" :title="`${name(r)}: ${r.count} (${pct(r.pct)})`">
        <span class="ov-pie-pills">
          <DomainPill v-for="d in r.domains.length ? r.domains : ['Colorless']" :key="d" :domain="d" />
        </span>
        <span v-if="named" class="ov-pie-name">{{ r.domains.length > 1 ? 'Hybrid' : r.domains[0] ?? 'Any' }}:</span>
        <b>{{ r.count }}</b>
      </li>
    </ul>
    <p v-if="!rows.length" class="deck-note ov-pie-empty">{{ empty }}</p>
    <div v-else class="ov-pie-chart">
      <svg viewBox="0 0 100 100" class="ov-pie-svg" role="img" :aria-label="`${title}: ${rows.map((r) => `${name(r)} ${r.count} (${pct(r.pct)})`).join(', ')}`">
        <defs>
          <pattern v-for="h in hybrids" :id="patternId(h.key)" :key="h.key" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect v-for="(d, i) in h.domains" :key="d" :x="(8 / h.domains.length) * i" y="0" :width="8 / h.domains.length" height="8" :fill="DOMAIN_COLORS[d]" />
          </pattern>
        </defs>
        <path v-for="s in slices" :key="s.key" :d="s.d" :fill="s.fill" class="ov-pie-slice">
          <title>{{ name(s) }}: {{ s.count }} ({{ pct(s.pct) }})</title>
        </path>
        <template v-for="s in slices" :key="`t-${s.key}`">
          <text v-if="s.pct >= 5" :x="s.lx" :y="s.ly" text-anchor="middle" dominant-baseline="central" class="ov-pie-pct">{{ pct(s.pct) }}</text>
        </template>
      </svg>
    </div>
  </section>
</template>
