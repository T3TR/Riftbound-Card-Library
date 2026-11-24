<script setup>
// A small centred "Are you sure?" popup with Yes and No. No (or Escape, or a click outside)
// answers no; focus starts on No.
import { onBeforeUnmount, onMounted, ref } from 'vue';

defineProps({
  title: { type: String, default: 'Are you sure?' },
  message: { type: String, default: '' },
  busy: { type: Boolean, default: false },
});
const emit = defineEmits(['yes', 'no']);
const no = ref(null);
const onKey = (e) => e.key === 'Escape' && emit('no');
onMounted(() => {
  window.addEventListener('keydown', onKey);
  no.value?.focus();
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="detail-backdrop confirm-backdrop" @click.self="emit('no')">
    <div class="confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" :aria-describedby="message ? 'confirm-message' : undefined">
      <h2 id="confirm-title">{{ title }}</h2>
      <p v-if="message" id="confirm-message">{{ message }}</p>
      <div class="confirm-actions">
        <button type="button" class="deck-button danger" :disabled="busy" @click="emit('yes')">{{ busy ? 'Deleting…' : 'Yes' }}</button>
        <button ref="no" type="button" class="deck-button" :disabled="busy" @click="emit('no')">No</button>
      </div>
    </div>
  </div>
</template>
