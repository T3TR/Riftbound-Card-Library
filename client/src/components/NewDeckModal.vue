<script setup>
// The Deck Builder's "New deck" (or synergy, combo) popup, centred: a name and its tags, then
// Create (or Enter). Escape, Cancel or a click outside closes it. Emits `create` with { name, tags }.
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { DECK_TAGS, tagClass, toggleTag } from '../builder/tags.js';

defineProps({
  busy: { type: Boolean, default: false },
  error: { type: String, default: '' },
  noun: { type: String, default: 'deck' }, // 'deck' | 'synergy' | 'combo'
});
const emit = defineEmits(['create', 'close']);
const name = ref('');
const tags = ref([]);
const input = ref(null);
const has = (t) => tags.value.includes(t);
function submit() {
  const trimmed = name.value.trim();
  if (trimmed) emit('create', { name: trimmed, tags: tags.value });
}
const onKey = (e) => e.key === 'Escape' && emit('close');
onMounted(() => {
  window.addEventListener('keydown', onKey);
  input.value?.focus();
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="detail-backdrop confirm-backdrop" @click.self="emit('close')">
    <form class="confirm-modal new-deck-modal" role="dialog" aria-modal="true" aria-labelledby="new-deck-title" @submit.prevent="submit">
      <h2 id="new-deck-title">New {{ noun }}</h2>
      <label class="new-deck-field">
        <span>Name</span>
        <input ref="input" v-model="name" type="text" class="search" maxlength="80" :placeholder="`${noun[0].toUpperCase()}${noun.slice(1)} name`" />
      </label>
      <div class="new-deck-field">
        <span id="new-deck-tags">Tags</span>
        <div class="new-deck-tags" role="group" aria-labelledby="new-deck-tags">
          <button
            v-for="t in DECK_TAGS"
            :key="t.id"
            type="button"
            :class="['b-tag', 'b-tag-toggle', has(t.id) ? tagClass(t.id) : 'off']"
            :aria-pressed="has(t.id)"
            @click="tags = toggleTag(tags, t.id)"
          >
            {{ t.id }}
          </button>
        </div>
      </div>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="confirm-actions">
        <button type="submit" class="deck-button" :disabled="busy || !name.trim()">{{ busy ? 'Creating…' : 'Create' }}</button>
        <button type="button" class="deck-button" :disabled="busy" @click="emit('close')">Cancel</button>
      </div>
    </form>
  </div>
</template>
