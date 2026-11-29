<script setup>
// A pie chart of counts by domain, with a key beside it (icons, name, count, share): the
// Overview's Power Costs and Rune Split. A two-domain slice is striped in both colours.
import { computed } from 'vue';
import { DOMAIN_COLORS } from '../library/curve.js';
import { pieSlices } from '../builder/overview.js';
import { glyphStore } from '../stores/glyphs.js';
import GlyphIcon from './GlyphIcon.vue';

const props = defineProps({
  title: { type: String, required: true },
  /** [{ key, domains, count, pct }] */
  rows: { type: Array, required: true },
  total: { type: Number, required: true },
  /** e.g. "Power symbols in the main deck and champion" */
  hint: { type: String, default: '' },
  empty: { type: String, default: 'None' },
});
const uid = `pie-${Math.random().toString(36).slice(2, 8)}`;
const patternId = (key) => `${uid}-${String(key).replace(/[^a-z]/gi, '')}`;
const fillFor = (r) => (r.domains.length > 1 ? `url(#${patternId(r.key)})` : DOMAIN_COLORS[r.domains[0]] ?? DOMAIN_COLORS.Colorless);
const slices = computed(() => pieSlices(props.rows).map((s) => ({ ...s, fill: fillFor(s) })));
const hybrids = computed(() => props.rows.filter((r) => r.domains.length > 1));
const name = (r) => (r.domains.length ? r.domains.join(' / ') : 'Any');
const pct = (v) => `${Number.isInteger(v) ? v : v.toFixed(1)}%`;
</script>

<template>
  <section class="ov-box ov-pie" :aria-label="title">
    <span class="dv-stat-label" :title="hint">{{ title }}</span>
    <p v-if="!rows.length" class="deck-note ov-pie-empty">{{ empty }}</p>
    <div v-else class="ov-pie-body">
      <svg viewBox="0 0 100 100" class="ov-pie-svg" role="img" :aria-label="`${title}: ${rows.map((r) => `${name(r)} ${r.count} (${pct(r.pct)})`).join(', ')}`">
        <defs>
          <pattern v-for="h in hybrids" :id="patternId(h.key)" :key="h.key" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect v-for="(d, i) in h.domains" :key="d" :x="(8 / h.domains.length) * i" y="0" :width="8 / h.domains.length" height="8" :fill="DOMAIN_COLORS[d]" />
          </pattern>
        </defs>
        <path v-for="s in slices" :key="s.key" :d="s.d" :fill="s.fill" class="ov-pie-slice">
          <title>{{ name(s) }}: {{ s.count }} ({{ pct(s.pct) }})</title>
        </path>
      </svg>
      <ul class="ov-pie-key">
        <li v-for="r in rows" :key="r.key">
          <span class="ov-power-icons">
            <template v-for="d in r.domains" :key="d"><GlyphIcon v-if="glyphStore.domainGlyph(d)" :glyph="glyphStore.domainGlyph(d)" /></template>
          </span>
          <span class="ov-pie-name">{{ name(r) }}</span>
          <b>{{ r.count }}</b>
          <small>{{ pct(r.pct) }}</small>
        </li>
        <li class="ov-pie-total">
          <span></span>
          <span class="ov-pie-name">Total</span>
          <b>{{ total }}</b>
          <small></small>
        </li>
      </ul>
    </div>
  </section>
</template>
