<script setup>
defineProps({
  cards: { type: Array, required: true },
  showPrintingCount: { type: Boolean, default: false },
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
          <span
            v-if="showPrintingCount && card._n.printingCount > 1"
            class="printing-badge"
            :title="`${card._n.printingCount} printings`"
          >
            ×{{ card._n.printingCount }}
          </span>
        </span>
        <span class="card-name">{{ card.name }}</span>
      </button>
    </li>
  </ul>
</template>
