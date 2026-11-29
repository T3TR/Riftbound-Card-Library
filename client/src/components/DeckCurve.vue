<script setup>
// The deck's energy curve: one stacked bar per energy cost (0-12), stacked by domain,
// for the main deck plus the champion. Dual-domain cards are a striped segment in both
// colours. Hover a segment for its cost, domain and cards; a hidden table has the same
// data for screen readers.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { DOMAIN_COLORS, energyCurve, powerCosts, trimBars } from '../library/curve.js';
import { glyphStore } from '../stores/glyphs.js';
import GlyphIcon from './GlyphIcon.vue';
import DomainPill from './DomainPill.vue';

const props = defineProps({
  deck: { type: Object, required: true },
  lookup: { type: Map, required: true },
  /** Only the costs from the deck's cheapest to its dearest card (gaps inside kept) */
  trim: { type: Boolean, default: false },
  /** Small box (the deck view's quadrant): power costs as counts and icons only */
  compact: { type: Boolean, default: false },
  /** No power costs under the curve (the deck page shows them in a box of their own) */
  noPower: { type: Boolean, default: false },
});

const uid = `curve-${Math.random().toString(36).slice(2, 8)}`;
const curve = computed(() => energyCurve(props.deck, props.lookup));
const power = computed(() => powerCosts(props.deck, props.lookup));

// Geometry in real pixels: the chart fills its box (as tall as the legend and champion
// beside it), measured so text never stretches.
const plot = ref(null);
const W = ref(420);
const H = ref(150);
let observer = null;
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    // The box's own size, not a minimum: a viewBox larger than the box would be shrunk to fit
    // and centred, leaving empty space either side of the bars
    W.value = Math.max(80, Math.round(entry.contentRect.width));
    H.value = Math.max(50, Math.round(entry.contentRect.height));
  });
  observer.observe(plot.value);
});
onBeforeUnmount(() => observer?.disconnect());

const TOP = 16; // room for the count labels
const BOTTOM = 18; // room for the cost labels
const GAP = 2; // surface gap between stacked segments
const PLOT = computed(() => H.value - TOP - BOTTOM);
const shown = computed(() => (props.trim ? trimBars(curve.value.bars) : curve.value.bars));
const SLOT = computed(() => W.value / Math.max(1, shown.value.length));
// Bars fill their slots, whatever the width: a small gap between them, never wide empty gaps
const BAR_GAP = computed(() => Math.min(12, Math.max(4, Math.round(SLOT.value * 0.18))));
const BAR = computed(() => Math.max(4, SLOT.value - BAR_GAP.value));

const scale = computed(() => Math.max(4, curve.value.max)); // a few cards don't fill the height
const unit = computed(() => PLOT.value / scale.value);

const bars = computed(() =>
  shown.value.map((b, i) => {
    const x = i * SLOT.value + (SLOT.value - BAR.value) / 2;
    let y = TOP + PLOT.value;
    const segments = b.segments.map((s) => {
      const h = s.count * unit.value;
      y -= h;
      return { ...s, x, y, h: Math.max(0, h - GAP), fill: fillFor(s) };
    });
    return { ...b, i, x, top: TOP + PLOT.value - b.total * unit.value, segments };
  }),
);

const patternId = (key) => `${uid}-${key.replace(/[^a-z]/gi, '')}`;
const fillFor = (s) => (s.domains.length > 1 ? `url(#${patternId(s.key)})` : DOMAIN_COLORS[s.domains[0]] ?? DOMAIN_COLORS.Colorless);
const combos = computed(() => {
  const seen = new Map();
  for (const b of curve.value.bars) for (const s of b.segments) if (s.domains.length > 1) seen.set(s.key, s.domains);
  return [...seen].map(([key, domains]) => ({ key, domains }));
});

const tip = (b, s) => `${b.label} energy · ${s.domains.join(' + ')} · ${s.count} card${s.count === 1 ? '' : 's'}\n${s.names.join('\n')}`;
const barTip = (b) => `${b.label} energy · ${b.total} card${b.total === 1 ? '' : 's'}`;
</script>

<template>
  <figure class="deck-curve" aria-labelledby="deck-curve-title">
    <div class="deck-curve-main">
    <div id="deck-curve-title" class="deck-curve-head" :title="`Main deck and champion: ${curve.counted} cards`">Energy Curve</div>
    <div ref="plot" class="deck-curve-plot">
    <svg :viewBox="`0 0 ${W} ${H}`" :width="W" :height="H" class="deck-curve-svg" role="img" :aria-label="`Energy curve: ${curve.counted} cards by energy cost`">
      <defs>
        <pattern
          v-for="c in combos"
          :id="patternId(c.key)"
          :key="c.key"
          width="8"
          height="8"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect v-for="(d, i) in c.domains" :key="d" :x="(8 / c.domains.length) * i" y="0" :width="8 / c.domains.length" height="8" :fill="DOMAIN_COLORS[d]" />
        </pattern>
        <clipPath v-for="b in bars" :id="`${uid}-clip-${b.energy}`" :key="b.energy">
          <rect :x="b.x" :y="b.top" :width="BAR" :height="b.total * unit + 4" rx="4" />
        </clipPath>
      </defs>

      <line :x1="0" :x2="W" :y1="TOP + PLOT + 0.5" :y2="TOP + PLOT + 0.5" class="deck-curve-axis" />
      <g v-for="b in bars" :key="b.energy">
        <!-- hit area: the whole column -->
        <rect :x="b.i * SLOT" :y="0" :width="SLOT" :height="TOP + PLOT" fill="transparent">
          <title>{{ barTip(b) }}</title>
        </rect>
        <g :clip-path="`url(#${uid}-clip-${b.energy})`">
          <rect v-for="s in b.segments" :key="s.key" :x="s.x" :y="s.y" :width="BAR" :height="s.h" :fill="s.fill" class="deck-curve-seg">
            <title>{{ tip(b, s) }}</title>
          </rect>
        </g>
        <text v-if="b.total" :x="b.x + BAR / 2" :y="b.top - 4" text-anchor="middle" class="deck-curve-count">{{ b.total }}</text>
        <text :x="b.x + BAR / 2" :y="H - 5" text-anchor="middle" class="deck-curve-label">{{ b.label }}</text>
      </g>
    </svg>
    </div>
    </div>

    <!-- Power costs: the power symbols the main deck + champion need, per domain -->
    <template v-if="!noPower">
    <div v-if="curve.domains.length" class="deck-power">
      <span class="deck-power-title" title="Power symbols in the main deck and champion, every copy; a two-domain card's can be paid with either">{{ compact ? 'Power Costs' : 'Power Costs:' }}</span>
      <ul v-if="power.length" class="deck-power-list">
        <li v-for="(p, i) in power" :key="p.key">
          <span v-if="i && !compact" class="deck-power-sep" aria-hidden="true">·</span>
          <b>{{ p.count }}</b>
          <template v-if="p.domains.length">
            <DomainPill v-if="p.domains.length > 1" :domains="p.domains" />
            <GlyphIcon v-else :glyph="glyphStore.domainGlyph(p.domains[0])" />
            <template v-if="!compact">{{ p.domains.join('/') }}</template>
          </template>
          <template v-else>Any</template>
        </li>
      </ul>
      <span v-else class="deck-note">none</span>
    </div>
    <p v-else class="deck-note">Add cards to see the curve.</p>
    </template>
    <p v-if="curve.noCost" class="deck-note">{{ curve.noCost }} card{{ curve.noCost === 1 ? '' : 's' }} without an energy cost not shown.</p>

    <div class="visually-hidden">
    <table>
      <caption>Cards by energy cost and domain (main deck and champion)</caption>
      <thead>
        <tr><th scope="col">Energy</th><th scope="col">Cards</th><th scope="col">By domain</th></tr>
      </thead>
      <tbody>
        <tr v-for="b in curve.bars" :key="b.energy">
          <th scope="row">{{ b.label }}</th>
          <td>{{ b.total }}</td>
          <td>{{ b.segments.map((s) => `${s.domains.join(' + ')}: ${s.count}`).join(', ') || 'none' }}</td>
        </tr>
      </tbody>
    </table>
    </div>
  </figure>
</template>
