<script setup>
// The deck page's Overview tab:
//
//   [Average energy + card types] [Energy curve                ] [Power costs + total]
//   0        1        2        3  ...   the main deck and champion by energy cost, copies stacked
//   Sideboard: stacks in the order the cards were added
//
// In a stack each copy sits a little lower than the one before (10% of a card's height) and the
// next card starts 60% down the previous one, just under its name bar. Hovering a card shows a
// larger image over it, fixed in place (not following the pointer); leaving the card hides it.
// Clicking a card opens its details (`open`).
import { computed, onBeforeUnmount, onMounted, reactive } from 'vue';
import { glyphStore } from '../stores/glyphs.js';
import { sizedImage } from '../images.js';
import { deckStats } from '../builder/deckView.js';
import { costColumns, powerSummary, sideboardStacks } from '../builder/overview.js';
import DeckCurve from './DeckCurve.vue';
import GlyphIcon from './GlyphIcon.vue';

const props = defineProps({
  deck: { type: Object, required: true },
  lookup: { type: Map, required: true },
});
const emit = defineEmits(['open']);

const stats = computed(() => deckStats(props.deck, props.lookup));
const power = computed(() => powerSummary(props.deck, props.lookup));
const columns = computed(() => costColumns(props.deck, props.lookup));
const sideboard = computed(() => sideboardStacks(props.deck, props.lookup));
const sideboardCount = computed(() => props.deck.sideboard?.length ?? 0);

// Each card's place in its column: how far it tucks under the card above (as a share of a card's
// height): copies 90% (10% of the one below shows), a new card 40% (60% shows)
const COPY_LIFT = 0.9;
const NEXT_LIFT = 0.4;
const placed = (stacks) =>
  stacks.flatMap((s, si) =>
    s.copies.map((c, ci) => ({ ...c, key: `${s.key}-${ci}`, name: s.name, lift: ci ? COPY_LIFT : si ? NEXT_LIFT : 0 })),
  );
const mainCols = computed(() => columns.value.map((c) => ({ ...c, cards: placed(c.stacks) })));
const sideCards = computed(() => sideboard.value.map((s) => ({ ...s, cards: placed([s]) })));
const thumb = (card) => sizedImage(card?.media?.image_url, 240);

// --- the larger image, over the hovered card ------------------------------------------------
const POP_W = 300;
const POP_H = Math.round((POP_W * 1039) / 744);
const pop = reactive({ card: null, left: 0, top: 0, failed: false });
function show(card, e) {
  if (!card?.media?.image_url) return hide();
  const r = e.currentTarget.getBoundingClientRect();
  const margin = 8;
  pop.card = card;
  pop.failed = false;
  pop.left = Math.round(Math.max(margin, Math.min(r.left + r.width / 2 - POP_W / 2, window.innerWidth - POP_W - margin)));
  pop.top = Math.round(Math.max(margin, Math.min(r.top + r.height / 2 - POP_H / 2, window.innerHeight - POP_H - margin)));
}
function hide() {
  pop.card = null;
}
const popSrc = computed(() => (pop.failed ? thumb(pop.card) : pop.card?.media?.image_url));
// Scrolling would leave it behind its card
onMounted(() => window.addEventListener('scroll', hide, { capture: true, passive: true }));
onBeforeUnmount(() => window.removeEventListener('scroll', hide, { capture: true }));
</script>

<template>
  <div class="ov-root">
    <p v-if="!stats.counted && !sideboardCount" class="status">This deck has no main deck cards yet.</p>
    <template v-else>
      <div class="ov-widgets">
        <aside class="dv-stats ov-box" aria-label="Average energy and card types">
          <div class="dv-average">
            <span class="dv-stat-label">Average energy</span>
            <b>{{ stats.average === null ? '–' : stats.average.toFixed(2) }}</b>
          </div>
          <ul class="dv-types">
            <li v-for="t in stats.types" :key="t.type">
              <GlyphIcon v-if="glyphStore.cardTypeGlyph(t.type)" :glyph="glyphStore.cardTypeGlyph(t.type)" />
              <span>{{ t.label }}</span>
              <b>{{ t.count }}</b>
            </li>
          </ul>
        </aside>
        <DeckCurve class="ov-curve" :deck="deck" :lookup="lookup" trim no-power />
        <aside class="dv-stats ov-box ov-power" aria-label="Power costs">
          <span class="dv-stat-label" title="Power symbols in the main deck and champion, every copy. A hybrid card's can be paid with either domain, so they count once.">Power costs</span>
          <ul class="dv-types">
            <li v-for="p in power.rows" :key="p.key">
              <span class="ov-power-icons">
                <template v-if="p.domains.length">
                  <template v-for="d in p.domains" :key="d"><GlyphIcon v-if="glyphStore.domainGlyph(d)" :glyph="glyphStore.domainGlyph(d)" /></template>
                </template>
              </span>
              <span>{{ p.domains.length ? p.domains.join(' / ') : 'Any' }}</span>
              <b>{{ p.count }}</b>
            </li>
            <li v-if="!power.rows.length" class="deck-note">None</li>
            <li class="ov-power-total">
              <span></span>
              <span>Total</span>
              <b>{{ power.total }}</b>
            </li>
          </ul>
        </aside>
      </div>

      <section v-if="mainCols.length" class="ov-section" aria-label="Main deck by energy cost">
        <h3>Main deck <span class="deck-count">{{ stats.counted }}</span></h3>
        <div class="ov-columns" :style="{ '--cols': mainCols.length }">
          <div v-for="c in mainCols" :key="c.label" class="ov-column">
            <div class="ov-column-head" :title="`${c.count} card${c.count === 1 ? '' : 's'} costing ${c.label === '–' ? 'no energy' : `${c.label} energy`}`">
              <span class="ov-cost">{{ c.label }}</span>
              <span class="deck-count">{{ c.count }}</span>
            </div>
            <div class="ov-stack">
              <button
                v-for="x in c.cards"
                :key="x.key"
                type="button"
                class="ov-card"
                :style="{ '--lift': x.lift }"
                :aria-label="`${x.name}: details`"
                @mouseenter="show(x.card, $event)"
                @mouseleave="hide"
                @click="hide(); x.card && emit('open', x.card)"
              >
                <img v-if="x.card" :src="thumb(x.card)" alt="" draggable="false" width="744" height="1039" />
                <span v-else class="ov-unknown">{{ x.name }}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <section v-if="sideCards.length" class="ov-section" aria-label="Sideboard">
        <h3>Sideboard <span class="deck-count">{{ sideboardCount }}</span></h3>
        <div class="ov-sideboard">
          <div v-for="s in sideCards" :key="s.key" class="ov-column">
            <div class="ov-stack">
              <button
                v-for="x in s.cards"
                :key="x.key"
                type="button"
                class="ov-card"
                :style="{ '--lift': x.lift }"
                :aria-label="`${x.name}: details`"
                @mouseenter="show(x.card, $event)"
                @mouseleave="hide"
                @click="hide(); x.card && emit('open', x.card)"
              >
                <img v-if="x.card" :src="thumb(x.card)" alt="" draggable="false" width="744" height="1039" />
                <span v-else class="ov-unknown">{{ x.name }}</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </template>

    <Teleport to="body">
      <div v-if="pop.card" class="ov-pop" :style="{ left: `${pop.left}px`, top: `${pop.top}px`, width: `${POP_W}px`, height: `${POP_H}px` }" aria-hidden="true">
        <img :src="popSrc" alt="" @error="pop.failed = true" />
      </div>
    </Teleport>
  </div>
</template>
