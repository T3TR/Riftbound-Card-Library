<script setup>
// Each card's base printing is one tile, with a ×N badge when N standard printings
// (reprints) are behind it (card._n.groupSize, set by the printings filter).
// Variant printings shown through the Printings options get their own tile and one
// small badge per kind (ALT, SIG, OVN), matching the codes in the Printings dropdown.
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import CardBadges from './CardBadges.vue';
import { imageSrcset, sizedImage } from '../images.js';
import { tilePrices } from '../prices.js';

// Tiles are ~160-230px wide (two columns on phones); the browser picks the width.
const TILE_WIDTHS = [240, 360, 480];
const TILE_SIZES = '(max-width: 520px) 46vw, 200px';

const props = defineProps({
  cards: { type: Array, required: true },
});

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

defineEmits(['select', 'add']);
</script>

<template>
  <ul class="card-grid">
    <li v-for="card in shown" :key="card.id" class="card-cell">
      <button type="button" class="card-tile" :aria-label="card.name" @click="$emit('select', card)">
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
          />
          <CardBadges :card="card" :count="card._n.groupSize ?? 0" :count-title="`${card._n.groupSize} printings`" />
          <span v-if="card.price" class="price-labels">
            <span v-for="p in tilePrices(card)" :key="p.id" class="price-label" :title="`${p.label} price`">
              <img :src="p.logo" alt="" width="14" height="14" />{{ p.text }}
            </span>
          </span>
        </span>
      </button>
      <button
        type="button"
        class="card-add"
        :aria-label="`Add ${card.name} to a deck or synergy`"
        title="Add to a deck or synergy"
        @click="$emit('add', { card, rect: $event.currentTarget.getBoundingClientRect() })"
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path d="M8 2.5v11M2.5 8h11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
        </svg>
      </button>
    </li>
  </ul>
</template>
