<script setup>
// The deck page's Overview tab:
//
//   Legend | Champion | Runes (a pile as big as them) | Energy curve
//                                                       | Average energy, types | Power costs
//   (the curve and the two boxes beneath it together as tall as the legend)
//   Main deck: the main deck and champion in columns by energy cost, stacked   | Deck list
//   Sideboard: stacks in the order the cards were added                         | (fixed width)
//
// In a stack each copy sits a little lower than the one before (10% of a card's height) and the
// next card starts 60% down the previous one, just under its name bar. Hovering a card shows a
// larger image over it, fixed in place (not following the pointer); leaving the card hides it.
// Clicking a card opens its details (`open`).
import { computed, onBeforeUnmount, onMounted, reactive } from 'vue';
import { glyphStore } from '../stores/glyphs.js';
import { sizedImage } from '../images.js';
import { deckSections, deckStats } from '../builder/deckView.js';
import { deckList } from '../library/deck.js';
import { hoverPreview } from '../library/hoverPreview.js';
import DeckTile from './DeckTile.vue';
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
const sections = computed(() => deckSections(props.deck, props.lookup));
const heroes = computed(() => ['legend', 'champion'].map((id) => ({ id, label: id === 'legend' ? 'Legend' : 'Champion', row: sections.value[id]?.rows[0] ?? null })));
// Runes: a pile as big as the legend's card, the most copies at the top left and the fewest at
// the bottom right (as in the deck view)
const runes = computed(() => {
  const s = sections.value.runes;
  if (!s) return null;
  const rows = [...s.rows].sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
  const step = rows.length > 1 ? 1 / (rows.length - 1) : 0;
  return { ...s, rows: rows.map((r, i) => ({ ...r, style: { '--at': i * step, zIndex: i + 1 } })) };
});
// The deck list beside the stacks: every section with cards, as in Copy list
const list = computed(() => deckList(props.deck, props.lookup).filter((s) => s.rows.length));
const at = (e) => ({ x: e.clientX, y: e.clientY });
const listHover = (id) => ({
  mouseenter: (e) => {
    const c = props.lookup.get(id);
    if (c) hoverPreview.enter(c, at(e), e.currentTarget);
  },
  mousemove: (e) => hoverPreview.move(at(e)),
  mouseleave: () => hoverPreview.leave(),
});
function openRow(id) {
  hoverPreview.leave();
  const c = props.lookup.get(id);
  if (c) emit('open', c);
}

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
    <p v-if="!stats.counted && !sideboardCount && !sections.legend" class="status">This deck has no cards yet.</p>
    <template v-else>
      <div class="ov-top">
        <div v-for="h in heroes" :key="h.id" class="ov-hero">
          <button
            v-if="h.row?.card"
            type="button"
            class="ov-card ov-hero-card"
            :aria-label="`${h.label}: ${h.row.name}, details`"
            @mouseenter="show(h.row.card, $event)"
            @mouseleave="hide"
            @click="hide(); emit('open', h.row.card)"
          >
            <img :src="thumb(h.row.card)" alt="" draggable="false" width="744" height="1039" />
          </button>
          <div v-else class="ov-card ov-hero-card ov-empty">{{ h.row ? h.row.name : `No ${h.label.toLowerCase()}` }}</div>
        </div>
        <div class="ov-runes">
          <div v-if="runes" class="dv-rune-stack" :aria-label="`Runes: ${runes.count}`">
            <div v-for="r in runes.rows" :key="r.id" class="dv-rune" :style="r.style">
              <DeckTile v-if="r.card" :card="r.card" :id="r.id" :qty="r.qty" :label="`${r.qty} ${r.name}: details`" preview @open="emit('open', r.card)" />
              <span v-else class="deck-modal-text">{{ r.qty }} {{ r.name }}</span>
            </div>
          </div>
          <div v-else class="ov-card ov-hero-card ov-empty">No runes</div>
        </div>
        <div class="ov-side">
          <DeckCurve class="ov-curve" :deck="deck" :lookup="lookup" trim no-power />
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
          <aside class="dv-stats ov-box ov-power" aria-label="Power costs">
            <span class="dv-stat-label" title="Power symbols in the main deck and champion, every copy. A hybrid card's can be paid with either domain, so they count once.">Power costs</span>
            <ul class="dv-types">
              <li v-for="p in power.rows" :key="p.key">
                <span class="ov-power-icons">
                  <template v-for="d in p.domains" :key="d"><GlyphIcon v-if="glyphStore.domainGlyph(d)" :glyph="glyphStore.domainGlyph(d)" /></template>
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
      </div>

      <div class="ov-body">
        <div class="ov-cards">
          <section v-if="mainCols.length" class="ov-section" aria-label="Main deck by energy cost">
            <div class="section-head"><h3>Main deck</h3></div>
            <div class="ov-columns" :style="{ '--cols': mainCols.length }">
              <div v-for="c in mainCols" :key="c.label" class="ov-column">
                <div class="ov-stack">
                  <button
                    v-for="x in c.cards"
                    :key="x.key"
                    type="button"
                    class="ov-card"
                    :style="{ '--lift': x.lift }"
                    :aria-label="`${x.name} (${c.label} energy): details`"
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
            <div class="section-head"><h3>Sideboard</h3></div>
            <div class="ov-sideboard">
              <div v-for="sb in sideCards" :key="sb.key" class="ov-column">
                <div class="ov-stack">
                  <button
                    v-for="x in sb.cards"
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
        </div>

        <!-- The deck list: fixed width; the stacks beside it shrink to make room -->
        <aside class="ov-list" aria-label="Deck list">
          <div class="section-head"><h3>Deck list</h3></div>
          <section v-for="sec in list" :key="sec.id" class="ov-list-section">
            <h4>{{ sec.label }} <span class="deck-count">{{ sec.count }}</span></h4>
            <ul>
              <li v-for="r in sec.rows" :key="r.id">
                <button type="button" class="ov-list-row" v-on="listHover(r.id)" @click="openRow(r.id)">
                  <span class="ov-list-qty">{{ r.qty }}</span>
                  <span class="ov-list-name">{{ r.name }}</span>
                </button>
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </template>

    <Teleport to="body">
      <div v-if="pop.card" class="ov-pop" :style="{ left: `${pop.left}px`, top: `${pop.top}px`, width: `${POP_W}px`, height: `${POP_H}px` }" aria-hidden="true">
        <img :src="popSrc" alt="" @error="pop.failed = true" />
      </div>
    </Teleport>
  </div>
</template>
