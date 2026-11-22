<script setup>
// A card in the deck builder (search results and deck slots): the card image with
// its badges, an optional ×N copies badge and small action buttons. Prices only with
// `prices` (the Meta Breakdown), as the same badges as the Card Gallery's tiles.
// `card` is null for an id that is no longer in the card data.
import { imageSrcset, sizedImage } from '../images.js';
import CardBadges from './CardBadges.vue';
import { onBeforeUnmount, ref } from 'vue';
import { hoverPreview } from '../library/hoverPreview.js';
import PriceLinks from './PriceLinks.vue';
import { foilTiming } from '../library/foilTiming.js';

defineProps({
  card: { type: Object, default: null },
  id: { type: String, required: true },
  qty: { type: Number, default: 1 },
  label: { type: String, default: '' }, // accessible name for the main button
  prices: { type: Boolean, default: false }, // show the TCGplayer / Cardmarket badges
  preview: { type: Boolean, default: false }, // hover for a larger image (the deck builder)
  legality: { type: Boolean, default: true }, // the BANNED badge
  foil: { type: Boolean, default: false }, // a foil copy: the shimmer
});
defineEmits(['open']);
const at = (e) => ({ x: e.clientX, y: e.clientY });
// The hover preview belongs to this tile while it's hovered: hide it if the tile goes away
const root = ref(null);
onBeforeUnmount(() => hoverPreview.leaveIf(root.value));

const WIDTHS = [160, 240, 360];
const SIZES = '(max-width: 520px) 30vw, 130px';
</script>

<template>
  <div
    ref="root"
    class="deck-tile"
    @mouseenter="preview && card && hoverPreview.enter(card, at($event), root)"
    @mousemove="preview && hoverPreview.move(at($event))"
    @mouseleave="preview && hoverPreview.leave()"
    @mousedown="preview && hoverPreview.leave()"
    @dragstart="preview && hoverPreview.leave()"
  >
    <button type="button" class="deck-tile-card" :aria-label="label || card?.name || `Unknown card ${id}`" @click="$emit('open', $event)">
      <span :class="['card-img-wrap', { 'foil-shimmer': foil }]" :style="foil ? foilTiming(`pet:${id}`) : undefined">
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
        <CardBadges v-if="card" :card="card" :count="qty" :count-title="`${qty} copies`" :legality="legality" />
      </span>
    </button>
    <PriceLinks v-if="prices && card?.price" :card="card" />
    <span v-if="$slots.default" class="deck-tile-actions"><slot /></span>
  </div>
</template>
