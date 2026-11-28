<script setup>
// The deck page's Overview tab, each part in a box:
//
//   [Legend | Champion | Runes (a pile as big as them)] [Energy Curve  ]
//   [                                                 ] [Power Costs   ]
//   [                                                 ] [Average Energy, types]
//   [Battlefields: Blind Pick | Going 1st | Going 2nd ]  (space left free here for now)
//   (the right-hand stack as tall as the legend's row)
//   [Mainboard: main deck and champion in columns by energy cost, stacked] [Decklist: two columns]
//   [Sideboard: stacks in the order the cards were added               ]
//
// In a stack each copy sits a little lower than the one before (10% of a card's height) and the
// next card starts 60% down the previous one, just under its name bar. Hovering a card shows a
// larger image over it, fixed in place (not following the pointer); leaving the card hides it.
// Clicking a card opens its details (`open`).
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { glyphStore } from '../stores/glyphs.js';
import { sizedImage } from '../images.js';
import { deckSections, deckStats } from '../builder/deckView.js';
import { deckList, deckText } from '../library/deck.js';
import { NAV_OPEN, anchoredPosition, previewSize } from '../library/hoverPreview.js';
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
// The battlefields one by one, in the deck's order: Blind Pick, Going 1st, Going 2nd
const BF_ROLES = ['Blind Pick', 'Going 1st', 'Going 2nd'];
const battlefields = computed(() => (sections.value.battlefields?.rows ?? []).flatMap((r) => Array.from({ length: r.qty }, () => r)));
// Runes: a pile as big as the legend's card, the most copies at the top left and the fewest at
// the bottom right (as in the deck view)
const runes = computed(() => {
  const s = sections.value.runes;
  if (!s) return null;
  const rows = [...s.rows].sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
  const step = rows.length > 1 ? 1 / (rows.length - 1) : 0;
  return { ...s, rows: rows.map((r, i) => ({ ...r, style: { '--at': i * step, zIndex: i + 1 } })) };
});
// The decklist beside the stacks, in two columns: Legend over the main deck; Champion,
// Battlefields, Runes and Sideboard beside them. Copying it gives the usual text list.
const LIST_COLUMNS = [['legend', 'main'], ['champion', 'battlefields', 'runes', 'sideboard']];
const list = computed(() => {
  const byId = Object.fromEntries(deckList(props.deck, props.lookup).map((s) => [s.id, s]));
  return LIST_COLUMNS.map((ids) => ids.map((id) => (id === 'main' ? { ...byId[id], label: 'Mainboard' } : byId[id])).filter((s) => s?.rows.length));
});
const copied = ref('');
let copiedTimer = 0;
async function copyList() {
  try {
    await navigator.clipboard.writeText(deckText(props.deck, props.lookup, { ordered: true }));
    copied.value = 'Copied';
  } catch {
    copied.value = "Couldn't copy";
  }
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => (copied.value = ''), 2000);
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
// (as the app's other previews: 300px wide, a landscape battlefield as wide as a card is tall)
const pop = reactive({ card: null, left: 0, top: 0, width: 0, height: 0, failed: false });
let popOwner = null;
function show(card, e) {
  if (!card?.media?.image_url) return hide();
  popOwner = e.currentTarget;
  const r = popOwner.getBoundingClientRect();
  const size = previewSize(card);
  pop.card = card;
  pop.failed = false;
  pop.width = size.width;
  pop.height = size.height;
  Object.assign(pop, anchoredPosition(r, size, { width: window.innerWidth, height: window.innerHeight }));
}
function hide() {
  pop.card = null;
  popOwner = null;
}
// The side nav opening over the card moves what's under the pointer without a mouseleave
const hideOutside = (e) => pop.card && popOwner && !popOwner.contains(e.target) && hide();
const popSrc = computed(() => (pop.failed ? thumb(pop.card) : pop.card?.media?.image_url));
// Scrolling would leave it behind its card
onMounted(() => {
  window.addEventListener('scroll', hide, { capture: true, passive: true });
  window.addEventListener(NAV_OPEN, hide);
  window.addEventListener('pointerover', hideOutside, { capture: true, passive: true });
});
onBeforeUnmount(() => {
  window.removeEventListener('scroll', hide, { capture: true });
  window.removeEventListener(NAV_OPEN, hide);
  window.removeEventListener('pointerover', hideOutside, { capture: true });
  clearTimeout(copiedTimer);
});
</script>

<template>
  <div class="ov-root">
    <p v-if="!stats.counted && !sideboardCount && !sections.legend" class="status">This deck has no cards yet.</p>
    <template v-else>
      <div class="ov-top">
        <div class="ov-box ov-heroes">
          <div v-for="h in heroes" :key="h.id" class="ov-hero">
            <span class="dv-stat-label">{{ h.label }}</span>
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
          <div class="ov-hero ov-runes">
            <span class="dv-stat-label">Runes</span>
            <div v-if="runes" class="dv-rune-stack" :aria-label="`Runes: ${runes.count}`">
              <div v-for="r in runes.rows" :key="r.id" class="dv-rune" :style="r.style">
                <DeckTile v-if="r.card" :card="r.card" :id="r.id" :qty="r.qty" :label="`${r.qty} ${r.name}: details`" preview @open="emit('open', r.card)" />
                <span v-else class="deck-modal-text">{{ r.qty }} {{ r.name }}</span>
              </div>
            </div>
            <div v-else class="ov-card ov-hero-card ov-runes-empty">No Runes</div>
          </div>
          <!-- The battlefields beneath, as wide as the cards above, in the deck's order -->
          <div class="ov-bfs">
            <span class="dv-stat-label">Battlefields</span>
            <div class="ov-bf-row">
              <div v-for="(b, i) in battlefields" :key="`${b.id}-${i}`" class="ov-bf">
                <button
                  v-if="b.card"
                  type="button"
                  class="ov-card ov-bf-card"
                  :aria-label="`${b.name} (${BF_ROLES[i] ?? 'extra'}): details`"
                  @mouseenter="show(b.card, $event)"
                  @mouseleave="hide"
                  @click="hide(); emit('open', b.card)"
                >
                  <img :src="thumb(b.card)" alt="" draggable="false" width="1039" height="744" />
                </button>
                <div v-else class="ov-card ov-bf-card ov-empty">{{ b.name }}</div>
                <span v-if="BF_ROLES[i]" class="dv-bf-role">{{ BF_ROLES[i] }}</span>
              </div>
              <div v-if="!battlefields.length" class="ov-card ov-bf-card ov-empty">No battlefields</div>
            </div>
          </div>
        </div>
        <div class="ov-side">
          <DeckCurve class="ov-curve" :deck="deck" :lookup="lookup" trim no-power />
          <aside class="dv-stats ov-box ov-compact ov-power" aria-label="Power costs">
            <span class="dv-stat-label" title="Power symbols in the main deck and champion, every copy. A hybrid card's can be paid with either domain, so they count once.">Power Costs</span>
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
          <aside class="dv-stats ov-box ov-compact ov-average" aria-label="Average energy and card types">
            <div class="dv-average">
              <span class="dv-stat-label">Average Energy</span>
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
        </div>
      </div>

      <div class="ov-body">
        <div class="ov-cards">
          <section v-if="mainCols.length" class="ov-box ov-section" aria-label="Mainboard by energy cost">
            <h3 class="dv-stat-label">Mainboard</h3>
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

          <section v-if="sideCards.length" class="ov-box ov-section" aria-label="Sideboard">
            <h3 class="dv-stat-label">Sideboard</h3>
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

        <!-- The decklist: fixed width; the stacks beside it shrink to make room -->
        <aside class="ov-box ov-list" aria-label="Decklist">
          <div class="ov-list-head">
            <h3 class="dv-stat-label">Decklist</h3>
            <button type="button" class="ov-icon-button" title="Copy the list" aria-label="Copy the list" @click="copyList">
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="2" /><path d="M5 15V5a2 2 0 0 1 2-2h8" fill="none" stroke="currentColor" stroke-width="2" /></svg>
            </button>
            <span v-if="copied" class="deck-note" role="status">{{ copied }}</span>
          </div>
          <div class="ov-list-cols">
            <div v-for="(col, i) in list" :key="i" class="ov-list-col">
              <section v-for="sec in col" :key="sec.id" class="ov-list-section">
                <h4>{{ sec.label }}</h4>
                <ul>
                  <li v-for="r in sec.rows" :key="r.id">
                    <span class="ov-list-row">
                      <span class="ov-list-name">{{ r.name }}</span>
                      <span class="ov-list-qty">×{{ r.qty }}</span>
                    </span>
                  </li>
                </ul>
              </section>
            </div>
          </div>
        </aside>
      </div>
    </template>

    <Teleport to="body">
      <div v-if="pop.card" class="ov-pop" :style="{ left: `${pop.left}px`, top: `${pop.top}px`, width: `${pop.width}px`, height: `${pop.height}px` }" aria-hidden="true">
        <img :src="popSrc" alt="" @error="pop.failed = true" />
      </div>
    </Teleport>
  </div>
</template>
