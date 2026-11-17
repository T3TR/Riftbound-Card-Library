<script setup>
// Each card's base printing is one tile, with a ×N badge when N standard printings
// (reprints) are behind it (card._n.groupSize, set by the printings filter).
// Variant printings shown through the Printings options get their own tile and a label.
defineProps({
  cards: { type: Array, required: true },
});

function variantLabel(card) {
  const n = card._n;
  if (!n.isVariant || n.isBase) return null;
  return [
    n.isSpecial ? 'Special' : n.isAlt && 'Alt art',
    n.isSig && 'Signature',
    n.isOver && 'Overnumbered',
    n.isPromo && 'Promo',
  ]
    .filter(Boolean)
    .join(' · ');
}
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
          <span v-if="card._n.groupSize > 1" class="printing-badge" :title="`${card._n.groupSize} printings`">
            ×{{ card._n.groupSize }}
          </span>
          <span v-if="variantLabel(card)" class="variant-label">{{ variantLabel(card) }}</span>
        </span>
        <span class="card-name">{{ card.name }}</span>
      </button>
    </li>
  </ul>
</template>
