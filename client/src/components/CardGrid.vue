<script setup>
// Each card's base printing is one tile, with a ×N badge when N standard printings
// (reprints) are behind it (card._n.groupSize, set by the printings filter).
// Variant printings shown through the Printings options get their own tile and one
// small badge per kind (ALT, SIG, OVN), matching the codes in the Printings dropdown.
import { printingCodes } from '../filters/printings.js';

defineProps({
  cards: { type: Array, required: true },
});

const variantCodes = (card) => (card._n.isVariant && !card._n.isBase ? printingCodes(card) : []);
defineEmits(['select']);
</script>

<template>
  <ul class="card-grid">
    <li v-for="card in cards" :key="card.id">
      <button type="button" class="card-tile" @click="$emit('select', card)">
        <span class="card-img-wrap">
          <img
            :src="card.media?.image_url"
            :alt="card.name"
            :class="['card-img', card.orientation]"
            loading="lazy"
            decoding="async"
            width="744"
            height="1039"
          />
          <span v-if="card._n.banned || variantCodes(card).length || card._n.groupSize > 1" class="variant-labels">
            <span v-if="card._n.banned" class="variant-label banned-label" title="Banned in Standard Constructed">BANNED</span>
            <span v-for="code in variantCodes(card)" :key="code" class="variant-label">{{ code }}</span>
            <span v-if="card._n.groupSize > 1" class="variant-label printing-badge" :title="`${card._n.groupSize} printings`">
              ×{{ card._n.groupSize }}
            </span>
          </span>
        </span>
        <span class="card-name">{{ card.name }}</span>
      </button>
    </li>
  </ul>
</template>
