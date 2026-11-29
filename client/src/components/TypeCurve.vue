<script setup>
// The deck page's Energy Curve box: the main deck and champion by energy cost, always the
// columns 0 to 7 and 8+, each bar stacked by card type from the bottom: Units (rose), Gear
// (sand) and Spells (silver), its top corners slightly rounded. Beneath, in the same box, Average
// Energy and each type in a bubble of its colour (icon, name, count). Hover a segment for its cards.
// `compact`: the same, smaller, for the deck view's (quick view) curve quadrant.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { CURVE_TYPES, typeCurve } from '../builder/overview.js';
import { deckStats } from '../builder/deckView.js';
import { glyphStore } from '../stores/glyphs.js';
import GlyphIcon from './GlyphIcon.vue';

const props = defineProps({
  deck: { type: Object, required: true },
  lookup: { type: Map, required: true },
  compact: { type: Boolean, default: false },
});
/** Muted colours that aren't any domain's: Units rose, Gear sand, Spells silver */
const FILL = { Unit: '#E27D9F', Gear: '#C9A97E', Spell: '#B9C2CF' };
const RADIUS = 3; // the bars' top corners

const uid = `tc-${Math.random().toString(36).slice(2, 8)}`;
const curve = computed(() => typeCurve(props.deck, props.lookup));
const average = computed(() => deckStats(props.deck, props.lookup).average);

const plot = ref(null);
const W = ref(420);
const H = ref(150);
let observer = null;
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    W.value = Math.max(80, Math.round(entry.contentRect.width));
    H.value = Math.max(50, Math.round(entry.contentRect.height));
  });
  observer.observe(plot.value);
});
onBeforeUnmount(() => observer?.disconnect());

const TOP = 16; // room for the counts
const BOTTOM = 18; // room for the costs
const GAP = 1;
const PLOT = computed(() => Math.max(10, H.value - TOP - BOTTOM));
const SLOT = computed(() => W.value / curve.value.bars.length);
const BAR = computed(() => Math.max(4, SLOT.value - Math.min(14, Math.max(4, Math.round(SLOT.value * 0.2)))));
const unit = computed(() => PLOT.value / Math.max(4, curve.value.max));

const bars = computed(() =>
  curve.value.bars.map((b, i) => {
    const x = i * SLOT.value + (SLOT.value - BAR.value) / 2;
    let y = TOP + PLOT.value;
    const segments = b.segments.map((s) => {
      const h = s.count * unit.value;
      y -= h;
      return { ...s, y: y + GAP, h: Math.max(0.5, h - GAP * 2) };
    });
    return { ...b, i, x, top: TOP + PLOT.value - b.total * unit.value, segments };
  }),
);
const tip = (b, s) => `${b.label} energy · ${s.label} · ${s.count}\n${s.names.join('\n')}`;
</script>

<template>
  <figure :class="['ov-box', 'ov-type-curve', { 'ov-type-compact': compact }]" :aria-labelledby="`${uid}-title`">
    <span :id="`${uid}-title`" class="dv-stat-label">Energy Curve</span>
    <div ref="plot" class="ov-type-curve-plot">
      <svg :viewBox="`0 0 ${W} ${H}`" :width="W" :height="H" role="img" :aria-label="`Energy curve by card type: ${curve.bars.map((b) => `${b.label}: ${b.total}`).join(', ')}`">
        <defs>
          <clipPath v-for="b in bars" :id="`${uid}-${b.i}`" :key="b.label">
            <rect :x="b.x + 0.5" :y="b.top + GAP" :width="BAR - 1" :height="b.total * unit + RADIUS" :rx="RADIUS" />
          </clipPath>
        </defs>
        <line :x1="0" :x2="W" :y1="TOP + PLOT + 0.5" :y2="TOP + PLOT + 0.5" class="deck-curve-axis" />
        <g v-for="b in bars" :key="b.label">
          <g :clip-path="`url(#${uid}-${b.i})`">
            <rect v-for="s in b.segments" :key="s.type" :x="b.x + 0.5" :y="s.y" :width="BAR - 1" :height="s.h" :fill="FILL[s.type]">
              <title>{{ tip(b, s) }}</title>
            </rect>
          </g>
          <text v-if="b.total" :x="b.x + BAR / 2" :y="b.top - 4" text-anchor="middle" class="deck-curve-count">{{ b.total }}</text>
          <text :x="b.x + BAR / 2" :y="H - 5" text-anchor="middle" class="deck-curve-label">{{ b.label }}</text>
        </g>
      </svg>
    </div>
    <div class="ov-type-foot">
      <div class="ov-type-average">
        <span class="dv-stat-label">Average Energy</span>
        <b>{{ average === null ? '–' : average.toFixed(2) }}</b>
      </div>
      <ul class="ov-type-key" aria-label="Card types">
        <li v-for="t in CURVE_TYPES" :key="t.type" class="ov-type-chip" :style="{ '--type': FILL[t.type] }">
          <GlyphIcon v-if="glyphStore.cardTypeGlyph(t.type)" :glyph="glyphStore.cardTypeGlyph(t.type)" />
          <span>{{ t.label }}</span>
          <b>{{ curve.counts[t.type] }}</b>
        </li>
      </ul>
    </div>
  </figure>
</template>
