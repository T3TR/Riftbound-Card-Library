<script setup>
// The group builder (Library > Groups > Combos / Synergies): name search (no
// domain limit) on the left; the cards grouped by domain, sorted by energy then might,
// with their prices and the total at the top. Click or drag a card in.
//   Combo: domain columns (cost top to bottom); up to 3 copies of a card (− / +).
//   Synergy: domain rows (cost left to right); one copy of
//   each, and each card has a + to add it to a deck.
// Drag a card back onto the search to remove a copy.
import { computed, defineAsyncComponent, ref } from 'vue';
import { cardStore } from '../stores/cards.js';
import { glyphStore } from '../stores/glyphs.js';
import { groupStore } from '../stores/library.js';
import { MAX_COMBO_COPIES, addToGroup, removeFromGroup, replaceInGroup, roomFor, groupColumns, groupTotals } from '../library/group.js';
import { dragging, endDrag, startDrag } from '../library/drag.js';
import { formatEur, formatUsd } from '../prices.js';
import CardSearch from './CardSearch.vue';
import DeckTile from './DeckTile.vue';
import GlyphIcon from './GlyphIcon.vue';
import DomainPill from './DomainPill.vue';
const CardDetail = defineAsyncComponent(() => import('./CardDetail.vue'));
const AddToLibrary = defineAsyncComponent(() => import('./AddToLibrary.vue'));

const props = defineProps({
  lookup: { type: Map, required: true },
});

const { cards } = cardStore;
const group = computed(() => groupStore.state.item);
const combo = computed(() => group.value?.type === 'combo');
const pricesOn = computed(() => Boolean(cardStore.state.meta?.prices?.enabled));

const message = ref('');
let messageTimer = 0;
function say(text) {
  message.value = text;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => (message.value = ''), 3500);
}

function add(card) {
  const r = addToGroup(group.value, card, props.lookup);
  if (r.error) say(r.error);
  else groupStore.update(r.group);
}
const remove = (id) => groupStore.update(removeFromGroup(group.value, id));
const canAddCopy = (card) => card && roomFor(group.value, card, props.lookup) > 0;

const columns = computed(() => (group.value ? groupColumns(group.value, props.lookup) : []));
const totals = computed(() => (group.value ? groupTotals(group.value, props.lookup) : null));
const hint = computed(() =>
  combo.value
    ? `Click or drag a card to add it (up to ${MAX_COMBO_COPIES} copies in a combo).`
    : 'Click or drag a card to add it (each card once). Use + on a card to add it to a deck.',
);

// Drop a search result anywhere on the board to add it
const dropping = ref(false);
function onOver(e) {
  if (dragging.value?.from !== 'search') return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
  dropping.value = true;
}
function onDrop(e) {
  dropping.value = false;
  const d = dragging.value;
  endDrag();
  if (d?.from !== 'search') return;
  e.preventDefault();
  const card = props.lookup.get(d.id);
  if (card) add(card);
}

const detail = ref(null); // { card, inGroup }
function choosePrinting(p) {
  const d = detail.value;
  if (d.inGroup && p.id !== d.card.id) groupStore.update(replaceInGroup(group.value, d.card.id, p.id));
  detail.value = { ...d, card: p };
}

// Synergies: each card's + adds it to a deck
const adding = ref(null); // { card, el: the + button }
const toast = ref('');
let toastTimer = 0;
function added(text) {
  adding.value = null;
  toast.value = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.value = ''), 3500);
}
</script>

<template>
  <div v-if="group" class="group-layout">
    <CardSearch
      :cards="cards"
      :hint="hint"
      :message="message"
      @add="add"
      @details="detail = { card: $event, inGroup: false }"
      @remove="(d) => remove(d.id)"
    />

    <section
      :class="['group-board', { 'drop-ok': dropping }]"
      :aria-label="combo ? 'Combo' : 'Synergy'"
      @dragover="onOver"
      @dragleave="(e) => !e.currentTarget.contains(e.relatedTarget) && (dropping = false)"
      @drop="onDrop"
    >
      <slot name="header" />
      <div v-if="totals?.count" class="group-totals">
        <span class="deck-count">{{ totals.count }} card{{ totals.count === 1 ? '' : 's' }}</span>
        <template v-if="pricesOn">
          <span class="deck-total"><img src="/brand/tcgplayer.png" alt="" width="18" height="18" />TCGplayer <small>market</small> <b>{{ formatUsd(totals.usd) }}</b></span>
          <span class="deck-total"><img src="/brand/cardmarket.png" alt="" width="18" height="18" />Cardmarket <small>low</small> <b>{{ formatEur(totals.eur) }}</b></span>
          <span v-if="totals.missingUsd || totals.missingEur" class="deck-note">
            Without a price: {{ totals.missingUsd }} on TCGplayer, {{ totals.missingEur }} on Cardmarket
          </span>
        </template>
      </div>

      <p v-if="!columns.length" class="status">Search for cards and click or drag them here. They're grouped by domain.</p>

      <div v-else :class="combo ? 'group-columns' : 'group-rows'">
        <div v-for="col in columns" :key="col.key" :class="combo ? 'group-column' : 'group-row'">
          <h3>
            <DomainPill v-if="col.domains.length > 1" :domains="col.domains" />
            <GlyphIcon v-else-if="col.domains.length" :glyph="glyphStore.domainGlyph(col.domains[0])" />
            <span class="group-column-label">{{ col.label }}</span>
            <span class="deck-count">{{ col.items.reduce((n, i) => n + i.qty, 0) }}</span>
          </h3>
          <div class="group-cards">
          <div v-for="item in col.items" :key="item.id" class="group-card">
            <DeckTile
              :card="item.card"
              :id="item.id"
              :qty="item.qty"
              :draggable="item.card ? 'true' : undefined"
              @dragstart="startDrag($event, { id: item.id, from: 'group' })"
              @dragend="endDrag"
              @open="item.card && (detail = { card: item.card, inGroup: true })"
            >
              <template v-if="combo">
                <button type="button" class="tile-action" title="Remove one" @click="remove(item.id)">−</button>
                <button type="button" class="tile-action" title="Add one" :disabled="!canAddCopy(item.card)" @click="add(item.card)">+</button>
              </template>
              <button v-else type="button" class="tile-action" title="Remove" @click="remove(item.id)">×</button>
            </DeckTile>
            <button
              v-if="!combo && item.card"
              type="button"
              class="card-add"
              :aria-label="`Add ${item.card.name} to a deck`"
              title="Add to a deck"
              @click="adding = { card: item.card, el: $event.currentTarget }"
            >
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <path d="M8 2.5v11M2.5 8h11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
              </svg>
            </button>
            <p v-if="pricesOn && item.card" class="group-price">
              <span :title="item.qty > 1 ? `TCGplayer market: ${item.qty} × ${formatUsd(item.card.price?.usd) ?? '–'}` : 'TCGplayer market'">
                <img src="/brand/tcgplayer.png" alt="TCGplayer" width="12" height="12" />{{ formatUsd(item.card.price?.usd == null ? null : item.card.price.usd * item.qty) ?? '–' }}
              </span>
              <span :title="item.qty > 1 ? `Cardmarket low: ${item.qty} × ${formatEur(item.card.price?.eur) ?? '–'}` : 'Cardmarket low'">
                <img src="/brand/cardmarket.png" alt="Cardmarket" width="12" height="12" />{{ formatEur(item.card.price?.eur == null ? null : item.card.price.eur * item.qty) ?? '–' }}
              </span>
            </p>
          </div>
          </div>
        </div>
      </div>
    </section>

    <CardDetail
      v-if="detail"
      :card="detail.card"
      :printings="cardStore.printingsOf(detail.card)"
      :printings-note="detail.inGroup ? `Choosing a printing swaps it in your ${combo ? 'combo' : 'synergy'}.` : ''"
      @select="choosePrinting"
      @close="detail = null"
    />
    <AddToLibrary v-if="adding" :card="adding.card" :anchor="adding.el" decks-only @close="adding = null" @done="added" />
    <p v-if="toast" class="toast" role="status">{{ toast }}</p>
  </div>
</template>
