<script setup>
// The Deck Builder's quick view: a saved deck in a popup, like a tournament decklist. Click the
// name to rename it; the deck's tags sit beside it. Copy list copies the text list; Duplicate
// saves a copy named with the next Roman numeral ("Ornn" -> "Ornn I" -> "Ornn II").
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { cardStore } from '../stores/cards.js';
import { deckStore } from '../stores/library.js';
import { deckText, withSections } from '../library/deck.js';
import { duplicateName } from '../builder/deckView.js';
import DeckSections from './DeckSections.vue';

const props = defineProps({
  deckId: { type: String, required: true },
});
const emit = defineEmits(['close']);

const CardDetail = defineAsyncComponent(() => import('./CardDetail.vue'));
const lookup = computed(() => cardStore.lookup.value);
const deck = ref(null);
const error = ref('');
const notice = ref('');
let noticeTimer = 0;
const say = (text) => {
  notice.value = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (notice.value = ''), 4000);
};

async function load() {
  try {
    const res = await fetch(`/api/decks/${encodeURIComponent(props.deckId)}`);
    if (!res.ok) throw new Error(`${res.status}`);
    deck.value = withSections(await res.json());
  } catch (err) {
    error.value = `Couldn't open the deck (${err.message})`;
  }
}

// --- rename: click the name ---------------------------------------------------------------------
const renaming = ref(false);
const draft = ref('');
const input = ref(null);
async function startRename() {
  draft.value = deck.value.name;
  renaming.value = true;
  await nextTick();
  input.value?.select();
}
async function finishRename(keep) {
  if (!renaming.value) return;
  renaming.value = false;
  const name = draft.value.trim();
  if (!keep || !name || name === deck.value.name) return;
  const r = await deckStore.editById(props.deckId, (d) => ({ item: { ...d, name } }));
  if (r.error) say(r.error);
  else deck.value = { ...deck.value, name };
}

// --- Copy list and Duplicate ---------------------------------------------------------------------------
async function copy() {
  try {
    await navigator.clipboard.writeText(deckText(deck.value, lookup.value));
    say('List copied');
  } catch {
    say("Couldn't copy the list");
  }
}
const duplicating = ref(false);
async function duplicate() {
  if (duplicating.value) return;
  duplicating.value = true;
  try {
    await deckStore.refreshList();
    const name = duplicateName(deck.value.name, deckStore.state.list.map((d) => d.name));
    const { id, createdAt, updatedAt, ...content } = deck.value;
    const res = await fetch('/api/decks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...content, name }) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `${res.status}`);
    await deckStore.refreshList();
    say(`Saved a copy: "${name}"`);
  } catch (err) {
    say(`Couldn't duplicate the deck: ${err.message}`);
  } finally {
    duplicating.value = false;
  }
}

const selected = ref(null); // the card whose details are open
const onKey = (e) => e.key === 'Escape' && !selected.value && !renaming.value && emit('close');
const panel = ref(null);
onMounted(() => {
  load();
  window.addEventListener('keydown', onKey);
  panel.value?.focus();
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  clearTimeout(noticeTimer);
});
</script>

<template>
  <div class="detail-backdrop deck-modal-backdrop" @click.self="emit('close')">
    <div ref="panel" class="deck-modal" role="dialog" aria-modal="true" :aria-label="deck ? `${deck.name}: quick view` : 'Quick view'" tabindex="-1">
      <button type="button" class="detail-close" aria-label="Close" @click="emit('close')">×</button>
      <p v-if="error" class="error">{{ error }}</p>
      <p v-else-if="!deck" class="status">Loading…</p>
      <template v-else>
        <header class="deck-modal-head">
          <div class="deck-modal-title">
            <input
              v-if="renaming"
              ref="input"
              v-model="draft"
              class="quick-name-input"
              maxlength="100"
              aria-label="Deck name"
              @keydown.enter.prevent="finishRename(true)"
              @keydown.esc.stop.prevent="finishRename(false)"
              @blur="finishRename(true)"
            />
            <h2 v-else><button type="button" class="quick-name" title="Click to rename" @click="startRename">{{ deck.name }}</button></h2>
            <span v-if="deck.tags.length" class="quick-tags">
              <span v-for="t in deck.tags" :key="t" class="b-tag">{{ t }}</span>
            </span>
          </div>
          <div class="deck-modal-actions">
            <button type="button" class="deck-button" @click="copy">Copy list</button>
            <button type="button" class="deck-button" :disabled="duplicating" title="Save a copy of this deck" @click="duplicate">{{ duplicating ? 'Duplicating…' : 'Duplicate' }}</button>
            <span v-if="notice" class="deck-note" role="status">{{ notice }}</span>
          </div>
        </header>
        <DeckSections :deck="deck" :lookup="lookup" @open="selected = $event" />
      </template>
    </div>
    <CardDetail v-if="selected" :card="selected" :printings="cardStore.printingsOf(selected)" @select="selected = $event" @close="selected = null" />
  </div>
</template>
