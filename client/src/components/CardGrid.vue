<script setup>
defineProps({
  cards: { type: Array, required: true },
});
defineEmits(['select']);
</script>

<template>
  <ul class="card-grid">
    <li v-for="card in cards" :key="card.id">
      <button type="button" class="card-tile" @click="$emit('select', card)">
        <img
          :src="card.media?.image_url"
          :alt="card.name"
          :class="['card-img', card.orientation]"
          loading="lazy"
          decoding="async"
          width="744"
          height="1039"
        />
        <span class="card-name">{{ card.name }}</span>
      </button>
    </li>
  </ul>
</template>
