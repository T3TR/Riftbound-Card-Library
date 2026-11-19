<script setup>
// Each card's base printing is one tile, with a ×N badge when N standard printings
// (reprints) are behind it (card._n.groupSize, set by the printings filter).
// Variant printings shown through the Printings options get their own tile and one
// small badge per kind (ALT, SIG, OVN), matching the codes in the Printings dropdown.
//
// The Collection reuses it: `countOf` gives the ×N badge (copies owned), the
// `actions` slot adds controls under each tile's image (− / +), `addButton: false`
// hides the "+ add to a deck" button, and `draggable` lets tiles be dragged (the
// `drag` event carries the card).
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import CardBadges from './CardBadges.vue';
import { imageSrcset, sizedImage } from '../images.js';
import PriceLinks from './PriceLinks.vue';

// Tiles are ~160-230px wide (two columns on phones); the browser picks the width.
const TILE_WIDTHS = [240, 360, 480];
const TILE_SIZES = '(max-width: 520px) 46vw, 200px';

const props = defineProps({
  cards: { type: Array, required: true },
  countOf: { type: Function, default: null }, // card -> the ×N badge (default: printings behind the tile)
  countTitle: { type: Function, default: null },
  addButton: { type: Boolean, default: true },
  draggable: { type: Boolean, default: false },
  legality: { type: Boolean, default: true }, // BANNED badges
});
const count = (card) => (props.countOf ? props.countOf(card) : card._n.groupSize ?? 0);
const countLabel = (card) => (props.countTitle ? props.countTitle(card) : `${card._n.groupSize} printings`);

// Incremental rendering: the first tiles render at once and the rest follow in
// chunks over the next frames, so showing ~1,100 tiles (e.g. clearing a filter)
// paints immediately instead of blocking for a quarter of a second.
const FIRST_CHUNK = 84; // a few screens of tiles
const CHUNK = 220;
const limit = ref(FIRST_CHUNK);
const shown = computed(() => (limit.value >= props.cards.length ? props.cards : props.cards.slice(0, limit.value)));
let frame = 0;
function grow() {
  cancelAnimationFrame(frame);
  if (limit.value >= props.cards.length) return;
  frame = requestAnimationFrame(() => {
    limit.value += CHUNK;
    grow();
  });
}
watch(
  () => props.cards,
  (cards, previous) => {
    // Keep at least as many tiles as were already on screen: a shorter list renders
    // in one go, and only a list that grows is filled in chunk by chunk.
    const onScreen = previous ? Math.min(previous.length, limit.value) : 0;
    limit.value = Math.max(FIRST_CHUNK, onScreen);
    grow();
  },
  { immediate: true },
);
onBeforeUnmount(() => cancelAnimationFrame(frame));

defineEmits(['select', 'add', 'drag', 'dragend']);
</script>

<template>
  <ul class="card-grid">
    <li
      v-for="card in shown"
      :key="card._key ?? card.id"
      class="card-cell"
      :draggable="draggable ? 'true' : undefined"
      @dragstart="draggable && $emit('drag', { card, event: $event })"
      @dragend="draggable && $emit('dragend')"
    >
      <div class="card-face">
      <button type="button" class="card-tile" :aria-label="card._foil ? `${card.name} (foil)` : card.name" @click="$emit('select', card)">
        <span class="card-img-wrap">
          <img
            :src="sizedImage(card.media?.image_url, 360)"
            :srcset="imageSrcset(card.media?.image_url, TILE_WIDTHS) || undefined"
            :sizes="TILE_SIZES"
            :alt="card.name"
            :class="['card-img', card.orientation]"
            loading="lazy"
            decoding="async"
            width="744"
            height="1039"
            :draggable="draggable ? 'false' : undefined"
          />
          <CardBadges :card="card" :count="count(card)" :count-title="countLabel(card)" :legality="legality" />
        </span>
      </button>
      <!-- Outside the button: links to buy, and the tile's own controls (e.g. the collection's + − ×) -->
      <PriceLinks v-if="card.price" :card="card" />
      <slot name="overlay" :card="card" />
      </div>
      <span v-if="$slots.actions" class="card-actions"><slot name="actions" :card="card" /></span>
      <button
        v-if="addButton"
        type="button"
        class="card-add"
        :aria-label="`Add ${card.name} to your collection, a deck or a group`"
        title="Add to your collection, a deck or a group"
        @click="$emit('add', { card, el: $event.currentTarget })"
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path d="M8 2.5v11M2.5 8h11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
        </svg>
      </button>
    </li>
  </ul>
</template>
