<script setup>
// The deck builder (Library > Decks): search on the left, the deck's sections in the
// middle, the text list with price totals on the right.
//
// Cards can be clicked in (they go where they belong), dragged from the search onto a
// slot, or dragged within and between sections to reorder; drops follow the slot rules
// (deck.js) and the target highlights green or red while hovering. Dragging a deck card
// back onto the search removes it. Sections can go past their size, to make adding and
// cutting easy; an over-full section gets a red flag, and the summary at the top lists
// it with the rule warnings (short sections are listed there too, muted). Beside the
// legend and champion, the energy curve of the main deck and champion.
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { cardStore } from '../stores/cards.js';
import { deckStore, groupStore } from '../stores/library.js';
import {
  GROUPED,
  LABEL,
  LIMIT,
  addCard,
  deckList,
  deckTotals,
  deckWarnings,
  groupIds,
  idsOf,
  insertSummary,
  insertCombo,
  moveCard,
  placeCard,
  removeCard,
  replacePrinting,
  sectionStatus,
  slotProblem,
} from '../library/deck.js';
import { dragging, endDrag, startDrag } from '../library/drag.js';
import { formatEur, formatUsd } from '../prices.js';
import { stackGap } from '../library/stack.js';
import CardSearch from './CardSearch.vue';
import DeckCurve from './DeckCurve.vue';
import DeckTile from './DeckTile.vue';
import FlagIcon from './FlagIcon.vue';
const CardDetail = defineAsyncComponent(() => import('./CardDetail.vue'));

const props = defineProps({
  lookup: { type: Map, required: true },
});

const { cards } = cardStore;
const deck = computed(() => deckStore.state.item);
const legend = computed(() => props.lookup.get(deck.value?.legend) ?? null);
const pricesOn = computed(() => Boolean(cardStore.state.meta?.prices?.enabled));
const update = (next) => next && deckStore.update(next);

const message = ref('');
let messageTimer = 0;
function say(text) {
  message.value = text;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => (message.value = ''), 4000);
}
const apply = (r) => (r.error ? say(r.error) : update(r.deck));

// --- adding by click ----------------------------------------------------------------------
const add = (card, sideboard = false) => apply(addCard(deck.value, card, props.lookup, { sideboard }));


// --- sections --------------------------------------------------------------------------------
const slot = (section) => idsOf(deck.value ?? {}, section);
const tiles = (section) => (GROUPED.has(section) ? groupIds(slot(section)) : slot(section).map((id) => ({ id, qty: 1 })));
const empties = (section) => Math.max(0, LIMIT[section] - slot(section).length);

// The runes stack: its top and bottom line up with the legend's card image. The tiles keep
// their width (the column's), and the space between them (negative: overlapping) is what
// makes the stack exactly as tall as the legend.
const legendSlots = ref(null);
const runeSlots = ref(null);
const runeGap = ref(8);
// (the runes block sits in a v-for, so its template ref is a list)
const one = (r) => (Array.isArray(r) ? r[0] : r) ?? null;
function fitRunes() {
  const target = one(legendSlots.value)?.firstElementChild?.getBoundingClientRect().height;
  const box = one(runeSlots.value);
  const items = box ? [...box.children] : [];
  if (!target || !items.length) return;
  const h = items[0].getBoundingClientRect().height;
  runeGap.value = items.length > 1 ? stackGap(target, h, items.length) : 0;
}
let fitObserver = null;
onMounted(() => {
  fitObserver = new ResizeObserver(() => fitRunes());
  for (const el of [one(legendSlots.value), one(runeSlots.value)]) if (el) fitObserver.observe(el);
  nextTick(fitRunes);
});
onBeforeUnmount(() => fitObserver?.disconnect());
watch(() => [deck.value?.runes?.length, deck.value?.legend], () => nextTick(fitRunes));

function addCopy(section, id) {
  const card = props.lookup.get(id);
  if (card) apply(placeCard(deck.value, card, section, Infinity, props.lookup));
}
const remove = (section, id, index) => update(removeCard(deck.value, section, id, index));

// --- drag and drop -----------------------------------------------------------------------------
const over = ref(null); // { section, ok, reason }
const SINGLE = new Set(['legend', 'champion']);

function dropCheck(section) {
  const d = dragging.value;
  if (!d || !deck.value || d.from === 'group') return { ok: false };
  const card = props.lookup.get(d.id);
  const problem = slotProblem(card, section, deck.value, props.lookup);
  if (problem) return { ok: false, reason: problem };
  if (d.from === section) return { ok: true };
  if (SINGLE.has(section)) {
    // A legend from the search replaces the current one; a champion never does.
    const free = !deck.value[section] || (section === 'legend' && d.from === 'search');
    return free ? { ok: true } : { ok: false, reason: `Remove the current ${LABEL[section].toLowerCase()} first` };
  }
  return { ok: true }; // sections may go past their size (flagged)
}
function onOver(section, e) {
  const r = dropCheck(section);
  over.value = { section, ...r };
  if (r.ok) {
    e.preventDefault();
    e.dataTransfer.dropEffect = dragging.value.from === 'search' ? 'copy' : 'move';
  }
}
function onLeave(section, e) {
  if (over.value?.section === section && !e.currentTarget.contains(e.relatedTarget)) over.value = null;
}
function onDrop(section, index, e) {
  e.preventDefault();
  e.stopPropagation();
  const d = dragging.value;
  over.value = null;
  endDrag();
  if (!d || !deck.value) return;
  const card = props.lookup.get(d.id);
  if (d.from === 'search') apply(placeCard(deck.value, card, section, index, props.lookup));
  else apply(moveCard(deck.value, { section: d.from, id: d.id, index: d.index }, { section, index }, props.lookup));
}
const dropClass = (section) => (over.value?.section === section ? (over.value.ok ? 'drop-ok' : 'drop-bad') : '');
const dragTile = (e, section, id, index) => startDrag(e, { id, from: section, index });
function onDragEnd() {
  over.value = null;
  endDrag();
}
/** A deck card dropped on the search: remove one copy. */
const removeDragged = (d) => SINGLE.has(d.from) || d.from in LIMIT ? remove(d.from, d.id, d.index) : null;

// --- details and printing choice ------------------------------------------------------------
const detail = ref(null); // { card, section, id } (section null: a search result)
function openDetail(card, section = null) {
  if (card) detail.value = { card, section, id: card.id };
}
function choosePrinting(p) {
  const d = detail.value;
  if (d.section && p.id !== d.id) update(replacePrinting(deck.value, d.section, d.id, p.id));
  detail.value = { ...d, card: p, id: p.id };
}

// --- add a combo ------------------------------------------------------------------------------
const comboPicker = ref(false);
const combos = computed(() => groupStore.state.list.filter((s) => s.type === 'combo')); // synergies are added card by card, not whole
function toggleCombos() {
  comboPicker.value = !comboPicker.value;
  if (comboPicker.value) groupStore.init().then(() => groupStore.refreshList()).catch(() => {});
}
async function addCombo(id, times) {
  comboPicker.value = false;
  let combo = groupStore.state.item?.id === id ? groupStore.state.item : null;
  try {
    combo ??= await (await fetch(`/api/groups/${id}`)).json();
  } catch {
    return say("Couldn't load the combo");
  }
  const r = insertCombo(deck.value, combo.cards ?? [], times, props.lookup);
  update(r.deck);
  say(`${combo.name} ×${times}: ${insertSummary(r)}`);
}

// --- totals, warnings, list -----------------------------------------------------------------
const totals = computed(() => (deck.value ? deckTotals(deck.value, props.lookup) : null));
const warnings = computed(() => (deck.value ? deckWarnings(deck.value, props.lookup) : []));
const sizes = computed(() => (deck.value ? sectionStatus(deck.value) : []));
const status = (section) => sizes.value.find((x) => x.section === section)?.state ?? 'ok';
const overTitle = (section) => {
  const x = sizes.value.find((y) => y.section === section);
  return `${x.label} has ${x.count}; it should have ${x.limit}`;
};
// Red: over-full sections, then the rule warnings. Muted: what's still missing.
const problems = computed(() => [
  ...sizes.value.filter((x) => x.state === 'over').map((x) => `${x.label} has ${x.count}/${x.limit}`),
  ...warnings.value,
]);
const shorts = computed(() =>
  sizes.value.filter((x) => x.state === 'short').map((x) => (x.limit === 1 ? `no ${x.label.toLowerCase()}` : `${x.label} ${x.count}/${x.limit}`)),
);
const list = computed(() => (deck.value ? deckList(deck.value, props.lookup) : []));
</script>

<template>
  <div v-if="deck" class="deck-builder">
  <!-- Top row: name, ☰, owned (the header slot), then Saved and + Add combo at the far right -->
  <div class="deck-board-bar deck-head">
    <slot name="header" />
    <div class="combo-insert">
      <button type="button" class="deck-button" :aria-expanded="comboPicker ? 'true' : 'false'" @click="toggleCombos">+ Add combo</button>
      <div v-if="comboPicker" class="combo-picker" role="dialog" aria-label="Add a combo" @keydown.esc="comboPicker = false">
        <p v-if="!combos.length" class="deck-note">No combos yet: add one in the side nav (Card Groups › Combos).</p>
        <div v-for="s in combos" :key="s.id" class="combo-pick">
          <span>{{ s.name }} <small>{{ s.cardCount }} cards</small></span>
          <span class="combo-times">
            <button v-for="n in 3" :key="n" type="button" class="tile-action" :title="`Add ${s.name} ×${n}`" @click="addCombo(s.id, n)">×{{ n }}</button>
          </span>
        </div>
      </div>
    </div>
  </div>
  <div class="deck-layout">
    <CardSearch
      :cards="cards"
      :limit-to="legend"
      alt-label="+ Sideboard"
      :details="false"
      :message="message"
      @add="add($event)"
      @alt="add($event, true)"
      @remove="removeDragged"
    />

    <!-- Deck -->
    <section class="deck-board" aria-label="Deck">
      <!-- Problems first: sections over their size and rule warnings in red, short sections muted -->
      <div v-if="problems.length || shorts.length" class="deck-summary">
        <ul v-if="problems.length" class="deck-warnings">
          <li v-for="p in problems" :key="p"><FlagIcon />{{ p }}</li>
        </ul>
        <p v-if="shorts.length" class="deck-incomplete">Incomplete: {{ shorts.join(' · ') }}</p>
      </div>

      <div class="deck-top">
        <!-- Row 1: legend and champion (one slot each), then the runes in a column -->
        <div class="deck-row deck-row-1">
          <div class="deck-pair">
            <div
              v-for="section in ['legend', 'champion']"
              :key="section"
              :class="['deck-section', 'drop-zone', dropClass(section)]"
              @dragover="onOver(section, $event)"
              @dragleave="onLeave(section, $event)"
              @drop="onDrop(section, 0, $event)"
            >
              <h3>{{ LABEL[section] }} <span class="deck-count">{{ slot(section).length }}/1</span></h3>
              <div :ref="(el) => section === 'legend' && (legendSlots = el)" class="deck-slots">
                <DeckTile
                preview
                  v-if="deck[section]"
                  :card="lookup.get(deck[section])"
                  :id="deck[section]"
                  draggable="true"
                  @dragstart="dragTile($event, section, deck[section], 0)"
                  @dragend="onDragEnd"
                  @open="openDetail(lookup.get(deck[section]), section)"
                >
                  <button type="button" class="tile-action" title="Remove" @click="remove(section, deck[section])">×</button>
                </DeckTile>
                <div v-else class="deck-empty">{{ section === 'legend' ? 'Legend' : 'Champion unit' }}</div>
              </div>
              <p v-if="over?.section === section && over.reason" class="drop-reason">{{ over.reason }}</p>
            </div>
          </div>
          <div
            v-for="section in ['runes']"
            :key="section"
            :class="['deck-section', section, 'drop-zone', dropClass(section)]"
            :style="section === 'runes' ? { '--rune-cols': Math.max(1, tiles('runes').length + (empties('runes') ? 1 : 0)) } : null"
            @dragover="onOver(section, $event)"
            @dragleave="onLeave(section, $event)"
            @drop="onDrop(section, Infinity, $event)"
          >
            <h3>
              {{ LABEL[section] }}
              <span :class="['deck-count', { over: status(section) === 'over' }]">{{ slot(section).length }}/{{ LIMIT[section] }}</span>
              <FlagIcon v-if="status(section) === 'over'" :title="overTitle(section)" />
            </h3>
            <div ref="runeSlots" class="deck-slots" :style="{ '--rune-gap': `${runeGap}px` }">
              <DeckTile
                preview
                v-for="(t, i) in tiles(section)"
                :key="section === 'runes' ? t.id : `${t.id}-${i}`"
                :card="lookup.get(t.id)"
                :id="t.id"
                :qty="t.qty"
                draggable="true"
                @dragstart="dragTile($event, section, t.id, i)"
                @dragend="onDragEnd"
                @dragover="onOver(section, $event)"
                @drop="onDrop(section, i, $event)"
                @open="openDetail(lookup.get(t.id), section)"
              >
                <template v-if="section === 'runes'">
                  <button type="button" class="tile-action" title="Remove one" @click="remove(section, t.id)">−</button>
                  <button type="button" class="tile-action" title="Add one" :disabled="!lookup.get(t.id)" @click="addCopy(section, t.id)">+</button>
                </template>
                <button v-else type="button" class="tile-action" title="Remove" @click="remove(section, t.id, i)">×</button>
              </DeckTile>
              <div v-if="section === 'runes' && empties(section)" class="deck-empty">{{ empties(section) }} empty</div>
              <template v-if="section === 'battlefields'">
                <div v-for="n in empties(section)" :key="`empty-${n}`" class="deck-empty">Battlefield</div>
              </template>
            </div>
            <p v-if="over?.section === section && over.reason" class="drop-reason">{{ over.reason }}</p>
          </div>
        </div>

        <!-- Row 2: the energy curve and power costs, the full width -->
        <DeckCurve :deck="deck" :lookup="lookup" />

        <!-- Row 3: battlefields -->
        <div class="deck-row deck-row-2">
          <div
            v-for="section in ['battlefields']"
            :key="section"
            :class="['deck-section', section, 'drop-zone', dropClass(section)]"
            :style="section === 'runes' ? { '--rune-cols': Math.max(1, tiles('runes').length + (empties('runes') ? 1 : 0)) } : null"
            @dragover="onOver(section, $event)"
            @dragleave="onLeave(section, $event)"
            @drop="onDrop(section, Infinity, $event)"
          >
            <h3>
              {{ LABEL[section] }}
              <span :class="['deck-count', { over: status(section) === 'over' }]">{{ slot(section).length }}/{{ LIMIT[section] }}</span>
              <FlagIcon v-if="status(section) === 'over'" :title="overTitle(section)" />
            </h3>
            <div class="deck-slots">
              <DeckTile
                preview
                v-for="(t, i) in tiles(section)"
                :key="section === 'runes' ? t.id : `${t.id}-${i}`"
                :card="lookup.get(t.id)"
                :id="t.id"
                :qty="t.qty"
                draggable="true"
                @dragstart="dragTile($event, section, t.id, i)"
                @dragend="onDragEnd"
                @dragover="onOver(section, $event)"
                @drop="onDrop(section, i, $event)"
                @open="openDetail(lookup.get(t.id), section)"
              >
                <template v-if="section === 'runes'">
                  <button type="button" class="tile-action" title="Remove one" @click="remove(section, t.id)">−</button>
                  <button type="button" class="tile-action" title="Add one" :disabled="!lookup.get(t.id)" @click="addCopy(section, t.id)">+</button>
                </template>
                <button v-else type="button" class="tile-action" title="Remove" @click="remove(section, t.id, i)">×</button>
              </DeckTile>
              <div v-if="section === 'runes' && empties(section)" class="deck-empty">{{ empties(section) }} empty</div>
              <template v-if="section === 'battlefields'">
                <div v-for="n in empties(section)" :key="`empty-${n}`" class="deck-empty">Battlefield</div>
              </template>
            </div>
            <p v-if="over?.section === section && over.reason" class="drop-reason">{{ over.reason }}</p>
          </div>
        </div>
      </div>

      <!-- Main deck and sideboard: one tile per card, with copies -->
      <div
        v-for="section in ['main', 'sideboard']"
        :key="section"
        :class="['deck-section', 'drop-zone', dropClass(section)]"
        @dragover="onOver(section, $event)"
        @dragleave="onLeave(section, $event)"
        @drop="onDrop(section, Infinity, $event)"
      >
        <h3>
          {{ LABEL[section] }}
          <span :class="['deck-count', { over: status(section) === 'over' }]">{{ slot(section).length }}/{{ LIMIT[section] }}</span>
          <FlagIcon v-if="status(section) === 'over'" :title="overTitle(section)" />
        </h3>
        <div class="deck-slots grid">
          <DeckTile
                preview
            v-for="(t, i) in tiles(section)"
            :key="t.id"
            :card="lookup.get(t.id)"
            :id="t.id"
            :qty="t.qty"
            draggable="true"
            @dragstart="dragTile($event, section, t.id, i)"
            @dragend="onDragEnd"
            @dragover="onOver(section, $event)"
            @drop="onDrop(section, i, $event)"
            @open="openDetail(lookup.get(t.id), section)"
          >
            <button type="button" class="tile-action" title="Remove one" @click="remove(section, t.id)">−</button>
            <button type="button" class="tile-action" title="Add one" :disabled="!lookup.get(t.id)" @click="addCopy(section, t.id)">+</button>
          </DeckTile>
          <div v-if="empties(section)" class="deck-empty">{{ empties(section) }} empty</div>
        </div>
        <p v-if="over?.section === section && over.reason" class="drop-reason">{{ over.reason }}</p>
      </div>
    </section>

    <!-- Text list with totals -->
    <aside class="deck-list" aria-label="Deck list">
      <div v-if="pricesOn && totals" class="deck-totals">
        <div class="deck-total">
          <img src="/brand/tcgplayer.png" alt="" width="18" height="18" />
          <span>TCGplayer <small>market</small></span>
          <b>{{ formatUsd(totals.usd) }}</b>
        </div>
        <div class="deck-total">
          <img src="/brand/cardmarket.png" alt="" width="18" height="18" />
          <span>Cardmarket <small>low</small></span>
          <b>{{ formatEur(totals.eur) }}</b>
        </div>
        <p v-if="totals.missingUsd || totals.missingEur" class="deck-note">
          Without a price: {{ totals.missingUsd }} on TCGplayer, {{ totals.missingEur }} on Cardmarket
        </p>
      </div>
      <template v-for="s in list" :key="s.id">
        <h4 v-if="s.rows.length">{{ s.label }} <span class="deck-count">{{ s.count }}</span></h4>
        <ul v-if="s.rows.length">
          <li v-for="r in s.rows" :key="r.id">
            <span class="qty">{{ r.qty }}</span>
            <button type="button" class="link-button" :disabled="!lookup.get(r.id)" @click="openDetail(lookup.get(r.id), s.id)">{{ r.name }}</button>
          </li>
        </ul>
      </template>
      <p v-if="!list.some((s) => s.rows.length)" class="status">The deck is empty: search for cards to add them.</p>
    </aside>

    <CardDetail
      v-if="detail"
      :card="detail.card"
      :printings="cardStore.printingsOf(detail.card)"
      :printings-note="detail.section ? 'Choosing a printing swaps it in your deck.' : ''"
      @select="choosePrinting"
      @close="detail = null"
    />
  </div>
  </div>
</template>
