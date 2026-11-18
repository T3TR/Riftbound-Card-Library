<script setup>
// The synergy builder (Library > Synergies): name search (no domain limit) on the
// left; the synergy's cards in rows by domain, sorted by energy then might, each
// with its prices, and the total at the top. Click or drag a card in to add it;
// each card goes in once. Drag a card back onto the search to remove it.
import { computed, defineAsyncComponent, ref } from 'vue';
import { cardStore } from '../stores/cards.js';
import { glyphStore } from '../stores/glyphs.js';
import { synergyStore } from '../stores/library.js';
import { addToSynergy, removeFromSynergy, replaceInSynergy, synergyRows, synergyTotals } from '../library/synergy.js';
import { dragging, endDrag, startDrag } from '../library/drag.js';
import { formatEur, formatUsd } from '../prices.js';
import CardSearch from './CardSearch.vue';
import DeckTile from './DeckTile.vue';
import GlyphIcon from './GlyphIcon.vue';
const CardDetail = defineAsyncComponent(() => import('./CardDetail.vue'));

const props = defineProps({
  lookup: { type: Map, required: true },
});

const { cards } = cardStore;
const synergy = computed(() => synergyStore.state.item);
const pricesOn = computed(() => Boolean(cardStore.state.meta?.prices?.enabled));

const message = ref('');
let messageTimer = 0;
function say(text) {
  message.value = text;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => (message.value = ''), 3500);
}

function add(card) {
  const r = addToSynergy(synergy.value, card, props.lookup);
  if (r.error) say(r.error);
  else synergyStore.update(r.synergy);
}
const remove = (id) => synergyStore.update(removeFromSynergy(synergy.value, id));

const rows = computed(() => (synergy.value ? synergyRows(synergy.value, props.lookup) : []));
const totals = computed(() => (synergy.value ? synergyTotals(synergy.value, props.lookup) : null));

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

const detail = ref(null); // { card, inSynergy }
function choosePrinting(p) {
  const d = detail.value;
  if (d.inSynergy && p.id !== d.card.id) synergyStore.update(replaceInSynergy(synergy.value, d.card.id, p.id));
  detail.value = { ...d, card: p };
}
</script>

<template>
  <div v-if="synergy" class="synergy-layout">
    <CardSearch
      :cards="cards"
      hint="Click or drag a card to add it (each card once)."
      :message="message"
      @add="add"
      @details="detail = { card: $event, inSynergy: false }"
      @remove="(d) => remove(d.id)"
    />

    <section
      :class="['synergy-board', { 'drop-ok': dropping }]"
      aria-label="Synergy"
      @dragover="onOver"
      @dragleave="(e) => !e.currentTarget.contains(e.relatedTarget) && (dropping = false)"
      @drop="onDrop"
    >
      <div v-if="pricesOn && totals?.count" class="synergy-totals">
        <span class="deck-count">{{ totals.count }} card{{ totals.count === 1 ? '' : 's' }}</span>
        <span class="deck-total"><img src="/brand/tcgplayer.png" alt="" width="18" height="18" />TCGplayer <small>market</small> <b>{{ formatUsd(totals.usd) }}</b></span>
        <span class="deck-total"><img src="/brand/cardmarket.png" alt="" width="18" height="18" />Cardmarket <small>low</small> <b>{{ formatEur(totals.eur) }}</b></span>
        <span v-if="totals.missingUsd || totals.missingEur" class="deck-note">
          Without a price: {{ totals.missingUsd }} on TCGplayer, {{ totals.missingEur }} on Cardmarket
        </span>
      </div>

      <p v-if="!rows.length" class="status">Search for cards and click or drag them here. They're grouped by domain.</p>

      <div v-for="row in rows" :key="row.key" class="synergy-row">
        <h3>
          <GlyphIcon v-for="d in row.domains" :key="d" :glyph="glyphStore.domainGlyph(d)" />
          {{ row.label }}
          <span class="deck-count">{{ row.cards.length || row.unknown?.length }}</span>
        </h3>
        <div class="synergy-cards">
          <div v-for="c in row.cards" :key="c.id" class="synergy-card">
            <DeckTile
              :card="c"
              :id="c.id"
              draggable="true"
              @dragstart="startDrag($event, { id: c.id, from: 'synergy' })"
              @dragend="endDrag"
              @open="detail = { card: c, inSynergy: true }"
            >
              <button type="button" class="tile-action" title="Remove" @click="remove(c.id)">×</button>
            </DeckTile>
            <p v-if="pricesOn" class="synergy-price">
              <span title="TCGplayer market"><img src="/brand/tcgplayer.png" alt="TCGplayer" width="12" height="12" />{{ formatUsd(c.price?.usd) ?? '–' }}</span>
              <span title="Cardmarket low"><img src="/brand/cardmarket.png" alt="Cardmarket" width="12" height="12" />{{ formatEur(c.price?.eur) ?? '–' }}</span>
            </p>
          </div>
          <div v-for="id in row.unknown ?? []" :key="id" class="synergy-card">
            <DeckTile :card="null" :id="id">
              <button type="button" class="tile-action" title="Remove" @click="remove(id)">×</button>
            </DeckTile>
          </div>
        </div>
      </div>
    </section>

    <CardDetail
      v-if="detail"
      :card="detail.card"
      :printings="cardStore.printingsOf(detail.card)"
      :printings-note="detail.inSynergy ? 'Choosing a printing swaps it in your synergy.' : ''"
      @select="choosePrinting"
      @close="detail = null"
    />
  </div>
</template>
