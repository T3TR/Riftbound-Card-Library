<script setup>
// A card in the deck builder (search results and deck slots): the card image with
// its badges but no prices, an optional ×N copies badge and small action buttons.
// `card` is null for an id that is no longer in the card data.
import { imageSrcset, sizedImage } from '../images.js';
import CardBadges from './CardBadges.vue';

defineProps({
  card: { type: Object, default: null },
  id: { type: String, required: true },
  qty: { type: Number, default: 1 },
  label: { type: String, default: '' }, // accessible name for the main button
});
defineEmits(['open']);

const WIDTHS = [160, 240, 360];
const SIZES = '(max-width: 520px) 30vw, 130px';
</script>

<template>
  <div class="deck-tile">
    <button type="button" class="deck-tile-card" :aria-label="label || card?.name || `Unknown card ${id}`" @click="$emit('open', $event)">
      <span class="card-img-wrap">
        <img
          v-if="card"
          :src="sizedImage(card.media?.image_url, 240)"
          :srcset="imageSrcset(card.media?.image_url, WIDTHS) || undefined"
          :sizes="SIZES"
          alt=""
          :class="['card-img', card.orientation]"
          loading="lazy"
          decoding="async"
          draggable="false"
          width="744"
          height="1039"
        />
        <span v-else class="card-img deck-unknown">Unknown card<br /><small>{{ id }}</small></span>
        <CardBadges v-if="card" :card="card" :count="qty" :count-title="`${qty} copies`" />
      </span>
    </button>
    <span v-if="$slots.default" class="deck-tile-actions"><slot /></span>
  </div>
</template>
