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
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import CardBadges from './CardBadges.vue';
import { hoverPreview } from '../library/hoverPreview.js';
import { foilTiming } from '../library/foilTiming.js';
import { BASE_TILE, SMALL_TILE, TINY_TILE, galleryZoom, tileWidth } from '../library/cardZoom.js';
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
  zoomable: { type: Boolean, default: false }, // follow the Card Gallery's magnifier (galleryZoom)
  preview: { type: Boolean, default: false }, // hover a tile for a large image (the deck builder's preview)
  bubblesOf: { type: Function, default: null }, // card -> quantity bubbles under the tags (the Collection), instead of the ×N tag
  secondary: { type: Boolean, default: false }, // right-click a tile: the `secondary` event (no browser menu) instead of the menu
  tileTitle: { type: String, default: '' }, // a tooltip on every tile (e.g. what the clicks do)
});
// The zoom is read from the shared ref here, not passed as a prop: a prop change would
// re-render every tile on each step of the slider
const zoom = computed(() => (props.zoomable ? galleryZoom.value : 100));
// Tile size: the grid's minimum column width follows the zoom (small tiles get compact badges,
// tiny ones none). Set straight on the grid element: a zoom change never re-renders the tiles,
// so dragging the slider only costs the browser's layout.
const gridEl = ref(null);
function applyZoom() {
  const el = gridEl.value;
  if (!el) return;
  const min = tileWidth(zoom.value);
  if (zoom.value === 100) {
    el.style.removeProperty('--tile-min');
    el.style.removeProperty('--tile-gap');
  } else {
    el.style.setProperty('--tile-min', `${min}px`);
    el.style.setProperty('--tile-gap', `${Math.max(4, Math.round(16 * Math.min(1, zoom.value / 100)))}px`);
  }
  el.classList.toggle('tiny', min < TINY_TILE);
  el.classList.toggle('small', min >= TINY_TILE && min < SMALL_TILE);
}
watch(zoom, applyZoom, { flush: 'post' });
onMounted(applyZoom);
// The image size the browser picks: in three steps, so it changes (and images reload) only
// when the zoom crosses one, not on every step of the slider
const sizes = computed(() => {
  const min = tileWidth(zoom.value);
  if (min < 110) return '(max-width: 520px) 30vw, 120px';
  if (min <= 200) return TILE_SIZES;
  return '(max-width: 520px) 46vw, 360px';
});
// The hover preview belongs to the hovered tile: hidden when it goes away
const at = (e) => ({ x: e.clientX, y: e.clientY });
let hovered = null;
function enter(card, e) {
  if (!props.preview) return;
  hovered = e.currentTarget;
  hoverPreview.enter(card, at(e), hovered);
}
onBeforeUnmount(() => hovered && hoverPreview.leaveIf(hovered));
const count = (card) => (props.countOf ? props.countOf(card) : card._n.groupSize ?? 0);
const countLabel = (card) => (props.countTitle ? props.countTitle(card) : `${card._n.groupSize} printings`);

// Incremental rendering: the first tiles render at once and the rest follow in
// chunks over the next frames, so showing ~1,100 tiles (e.g. clearing a filter)
// paints immediately instead of blocking for a quarter of a second.
// Smaller tiles fit more on a screen: the first chunk grows with the zoom (up to 600)
const FIRST_CHUNK = 84; // a few screens of tiles
const CHUNK = 220;
const firstChunk = () => Math.min(600, Math.round(FIRST_CHUNK * (BASE_TILE / Math.min(BASE_TILE, tileWidth(zoom.value))) ** 2));
const limit = ref(firstChunk());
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
  zoom,
  () => {
    limit.value = Math.max(limit.value, firstChunk());
    grow();
  },
);
watch(
  () => props.cards,
  (cards, previous) => {
    // Keep at least as many tiles as were already on screen: a shorter list renders
    // in one go, and only a list that grows is filled in chunk by chunk.
    const onScreen = previous ? Math.min(previous.length, limit.value) : 0;
    limit.value = Math.max(firstChunk(), onScreen);
    grow();
  },
  { immediate: true },
);
onBeforeUnmount(() => cancelAnimationFrame(frame));

defineEmits(['select', 'secondary', 'add', 'drag', 'dragend']);
</script>

<template>
  <ul ref="gridEl" class="card-grid">
    <li
      v-for="card in shown"
      :key="card._key ?? card.id"
      class="card-cell"
      :draggable="draggable ? 'true' : undefined"
      @dragstart="draggable && $emit('drag', { card, event: $event })"
      @dragend="draggable && $emit('dragend')"
    >
      <div
        class="card-face"
        @mouseenter="enter(card, $event)"
        @mousemove="preview && hoverPreview.move(at($event))"
        @mouseleave="preview && hoverPreview.leave()"
        @dragstart="preview && hoverPreview.leave()"
      >
      <button
        type="button"
        class="card-tile"
        :aria-label="card._foil ? `${card.name} (foil)` : card.name"
        :title="tileTitle || undefined"
        @click="$emit('select', card, $event)"
        @contextmenu="secondary && ($event.preventDefault(), $emit('secondary', card, $event))"
      >
        <span :class="['card-img-wrap', { 'foil-shimmer': card._foil }]" :style="card._foil ? foilTiming(card._key ?? card.id) : undefined">
          <img
            :src="sizedImage(card.media?.image_url, 360)"
            :srcset="imageSrcset(card.media?.image_url, TILE_WIDTHS) || undefined"
            :sizes="sizes"
            :alt="card.name"
            :class="['card-img', card.orientation]"
            loading="lazy"
            decoding="async"
            width="744"
            height="1039"
            :draggable="draggable ? 'false' : undefined"
          />
          <CardBadges :card="card" :count="count(card)" :count-title="countLabel(card)" :legality="legality" :bubbles="bubblesOf ? bubblesOf(card) : null" />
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
