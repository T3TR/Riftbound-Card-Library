<script setup>
// Bar chart: how many times each domain appears among the top-8 legends (Meta Breakdown).
// One bar per domain in Riot's rune colours, the count above it and the domain's icon and
// name below (so it never relies on colour alone). Hover a bar for the exact figure; a
// hidden table has the same numbers for screen readers.
import { computed } from 'vue';
import { DOMAIN_COLORS } from '../library/curve.js';
import { glyphStore } from '../stores/glyphs.js';
import GlyphIcon from './GlyphIcon.vue';

const props = defineProps({
  counts: { type: Array, required: true }, // [{ domain, count }]
  total: { type: Number, default: 0 }, // top-8 places, for the share in the tooltip
});

const SLOT = 64; // px per domain
const BAR = 36;
const PLOT = 150;
const TOP = 22; // room for the count above the tallest bar
const max = computed(() => Math.max(1, ...props.counts.map((c) => c.count)));
const bars = computed(() =>
  props.counts.map((c, i) => {
    const h = c.count ? Math.max(4, Math.round((c.count / max.value) * PLOT)) : 0;
    return { ...c, x: i * SLOT + (SLOT - BAR) / 2, y: TOP + PLOT - h, h, cx: i * SLOT + SLOT / 2 };
  }),
);
const width = computed(() => props.counts.length * SLOT);
const pct = (n) => (props.total ? `${Math.round((n / props.total) * 100)}%` : '');
</script>

<template>
  <figure class="domain-chart">
    <!-- scales down to fit narrow screens; never wider than its natural size -->
    <svg :viewBox="`0 0 ${width} ${TOP + PLOT + 1}`" :style="{ maxWidth: `${width}px` }" width="100%" role="img" aria-label="Domains among the top 8 legends">
      <line :x1="0" :x2="width" :y1="TOP + PLOT + 0.5" :y2="TOP + PLOT + 0.5" class="domain-chart-axis" />
      <g v-for="b in bars" :key="b.domain">
        <title>{{ b.domain }}: {{ b.count }} top-8 places{{ total ? ` (${pct(b.count)} of ${total})` : '' }}</title>
        <!-- a hit area taller than the bar -->
        <rect :x="b.cx - SLOT / 2" y="0" :width="SLOT" :height="TOP + PLOT" fill="transparent" />
        <!-- rounded top, square base on the axis -->
        <path
          v-if="b.h"
          :d="`M${b.x},${b.y + b.h} V${b.y + Math.min(4, b.h)} Q${b.x},${b.y} ${b.x + 4},${b.y} H${b.x + BAR - 4} Q${b.x + BAR},${b.y} ${b.x + BAR},${b.y + Math.min(4, b.h)} V${b.y + b.h} Z`"
          :fill="DOMAIN_COLORS[b.domain]"
          class="domain-chart-bar"
        />
        <text :x="b.cx" :y="b.y - 6" text-anchor="middle" class="domain-chart-value">{{ b.count }}</text>
      </g>
    </svg>
    <div class="domain-chart-labels" :style="{ maxWidth: `${width}px` }" aria-hidden="true">
      <span v-for="b in bars" :key="b.domain">
        <GlyphIcon :glyph="glyphStore.domainGlyph(b.domain)" />
        {{ b.domain }}
      </span>
    </div>
    <table class="visually-hidden">
      <caption>Domains among the top 8 legends</caption>
      <tr><th scope="col">Domain</th><th scope="col">Top-8 places</th></tr>
      <tr v-for="b in bars" :key="b.domain"><td>{{ b.domain }}</td><td>{{ b.count }}</td></tr>
    </table>
  </figure>
</template>
