<script setup>
// A card's price badges (TCGplayer $, Cardmarket €), each a link that opens where to buy the
// card in a new tab: the product page when OpenRift or PokéWallet has one, else a search by name and set.
// They sit over the bottom-right of the card image but outside the tile's own button, so a
// click buys rather than opens, adds or drags the card. Foil copies show the foil price.
import { computed } from 'vue';
import { tilePrices } from '../prices.js';

const props = defineProps({
  card: { type: Object, required: true },
  foil: { type: Boolean, default: undefined }, // default: the card's own `_foil`
});
const badges = computed(() => tilePrices(props.card, props.foil ?? Boolean(props.card?._foil)));
</script>

<template>
  <span v-if="badges.length" class="price-labels">
    <a
      v-for="p in badges"
      :key="p.id"
      class="price-label"
      :href="p.url"
      target="_blank"
      rel="noopener noreferrer"
      draggable="false"
      :title="`${p.label} price${p.approx ? ' (no foil price: the normal one)' : ''}: buy on ${p.market}`"
      @click.stop
      @mousedown.stop
      @dragstart.prevent
    >
      <img :src="p.logo" alt="" width="14" height="14" />{{ p.text }}
    </a>
  </span>
</template>
