<script setup>
// The Deck Builder's "New deck" (or synergy, combo) popup, centred: a name and its tags, then
// Create (or Enter). Escape, Cancel or a click outside closes it. Emits `create` with { name, tags }.
// The tags are the kind's own (Default, then Custom); "+ New Tag" opens the New tag popup, and
// the tag made there is saved to the Custom list and switched on here.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { toggleTag } from '../builder/tags.js';
import { tagStore } from '../stores/tags.js';
import TagChip from './TagChip.vue';
import NewTagModal from './NewTagModal.vue';

const props = defineProps({
  busy: { type: Boolean, default: false },
  error: { type: String, default: '' },
  noun: { type: String, default: 'deck' }, // 'deck' | 'synergy' | 'combo'
});
const emit = defineEmits(['create', 'close']);
const kind = computed(() => ({ deck: 'decks', synergy: 'synergies', combo: 'combos' })[props.noun] ?? 'decks');
const options = computed(() => tagStore.listFor(kind.value));
const name = ref('');
const tags = ref([]);
const input = ref(null);
const has = (t) => tags.value.includes(t);
const toggle = (t) => (tags.value = toggleTag(tags.value, t, options.value));

// + New Tag
const newTag = ref(false);
const tagBusy = ref(false);
const tagError = ref('');
async function createTag(tag) {
  tagBusy.value = true;
  tagError.value = '';
  const r = await tagStore.add(kind.value, tag);
  tagBusy.value = false;
  if (r.error) return (tagError.value = `Couldn't save the tag: ${r.error}`);
  newTag.value = false;
  if (!has(r.tag.name)) toggle(r.tag.name);
}
function submit() {
  const trimmed = name.value.trim();
  if (trimmed) emit('create', { name: trimmed, tags: tags.value });
}
const onKey = (e) => e.key === 'Escape' && !newTag.value && emit('close');
onMounted(() => {
  tagStore.load();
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
          <TagChip v-for="t in options" :key="t.name" :name="t.name" :color="t.color" toggle :on="has(t.name)" @click="toggle(t.name)" />
          <button type="button" class="b-tag b-tag-toggle b-tag-new" @click="(tagError = ''), (newTag = true)">+ New Tag</button>
        </div>
      </div>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="confirm-actions">
        <button type="submit" class="deck-button" :disabled="busy || !name.trim()">{{ busy ? 'Creating…' : 'Create' }}</button>
        <button type="button" class="deck-button" :disabled="busy" @click="emit('close')">Cancel</button>
      </div>
    </form>
    <NewTagModal v-if="newTag" :noun="noun" :taken="options.map((t) => t.name)" :busy="tagBusy" :error="tagError" @create="createTag" @close="newTag = false" />
  </div>
</template>
