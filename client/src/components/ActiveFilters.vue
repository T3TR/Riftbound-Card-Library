<script setup>
defineProps({
  chips: { type: Array, required: true }, // [{ key, label, filterId, value }]
});
const emit = defineEmits(['remove', 'clear']);
</script>

<template>
  <div v-if="chips.length" class="active-filters" aria-label="Active filters">
    <button
      v-for="chip in chips"
      :key="chip.key"
      type="button"
      class="chip"
      :aria-label="`Remove filter ${chip.label}`"
      @click="emit('remove', chip)"
    >
      {{ chip.label }} <span aria-hidden="true">×</span>
    </button>
    <button type="button" class="link-button" @click="emit('clear')">Clear all</button>
  </div>
</template>
