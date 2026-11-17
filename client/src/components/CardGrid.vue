<script setup>
// Printings are always grouped: each tile is one card, with a ×N badge when
// N eligible printings are behind it (card._n.groupSize, set by the printings filter).
defineProps({
  cards: { type: Array, required: true },
});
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
        </span>
        <span class="card-name">{{ card.name }}</span>
      </button>
    </li>
  </ul>
</template>
