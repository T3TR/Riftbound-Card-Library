<script setup>
// The Deck Builder's quick view: a saved deck in a popup (DeckView). Click the name to rename it;
// Edit opens the deck builder, Copy list copies the text list, Duplicate saves a copy named with
// the next Roman numeral ("Ornn" -> "Ornn I" -> "Ornn II"), Delete asks first (the page does).
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue';
import { cardStore } from '../stores/cards.js';
import { deckStore } from '../stores/library.js';
import { deckText, withSections } from '../library/deck.js';
import { duplicateName } from '../builder/deckView.js';
import DeckView from './DeckView.vue';

const props = defineProps({
  deckId: { type: String, required: true },
});
const emit = defineEmits(['close', 'delete', 'renamed']); // delete: { id, name }; renamed: the new id
// A rename moves the deck to a file named after it: its id changes
const id = ref(props.deckId);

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
    const res = await fetch(`/api/decks/${encodeURIComponent(id.value)}`);
    if (!res.ok) throw new Error(`${res.status}`);
    deck.value = withSections(await res.json());
  } catch (err) {
    error.value = `Couldn't open the deck (${err.message})`;
  }
}

async function rename(name) {
  const r = await deckStore.editById(id.value, (d) => ({ item: { ...d, name } }));
  if (r.error) return say(r.error);
  deck.value = { ...deck.value, name };
  if (r.id && r.id !== id.value) {
    id.value = r.id;
    emit('renamed', r.id);
  }
}
async function copy() {
  try {
    await navigator.clipboard.writeText(deckText(deck.value, lookup.value, { ordered: true }));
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
const edit = () => (window.location.hash = `#/builder/decks/${encodeURIComponent(id.value)}`);

const view = ref(null);
const selected = ref(null); // the card whose details are open
const onKey = (e) => e.key === 'Escape' && !e.defaultPrevented && !selected.value && !view.value?.renaming && emit('close');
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
      <template v-if="!deck">
        <button type="button" class="detail-close" aria-label="Close" @click="emit('close')">×</button>
        <p v-if="error" class="error">{{ error }}</p>
        <p v-else class="status">Loading…</p>
      </template>
      <DeckView
        v-else
        ref="view"
        :deck="deck"
        :lookup="lookup"
        renamable
        closable
        editable
        deletable
        duplicate-title="Save a copy of this deck"
        :duplicate-busy="duplicating"
        :notice="notice"
        @rename="rename"
        @edit="edit"
        @copy="copy"
        @duplicate="duplicate"
        @delete="emit('delete', { id, name: deck.name })"
        @close="emit('close')"
        @open="selected = $event"
      />
    </div>
    <CardDetail v-if="selected" :card="selected" :printings="cardStore.printingsOf(selected)" @select="selected = $event" @close="selected = null" />
  </div>
</template>
