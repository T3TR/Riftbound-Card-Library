<script setup>
// Name-only card search for the Library: one tile per card, in pages. Click a tile
// to add it (Shift+click: `alt` add, e.g. to the sideboard), drag it onto a slot, or
// use the tile buttons. Dropping a Library card back here removes it (`remove`).
import { computed, ref, watch } from 'vue';
import { searchDeckCards } from '../library/deck.js';
import { dragging, endDrag, startDrag } from '../library/drag.js';
import DeckTile from './DeckTile.vue';

const props = defineProps({
  cards: { type: Array, required: true },
  limitTo: { type: Object, default: null }, // a legend: only cards in its domains
  hint: { type: String, default: '' },
  altLabel: { type: String, default: '' }, // e.g. "SB": a second add button
  message: { type: String, default: '' },
});
const emit = defineEmits(['add', 'alt', 'details', 'remove']);

const query = ref('');
const PAGE = 60;
const shown = ref(PAGE);
watch([query, () => props.limitTo], () => (shown.value = PAGE));
const results = computed(() => searchDeckCards(props.cards, query.value, props.limitTo));
const visible = computed(() => results.value.slice(0, shown.value));

// A card dragged out of a deck or group and dropped here is removed.
const dropping = ref(false);
const fromLibrary = () => dragging.value && dragging.value.from !== 'search';
function onOver(e) {
  if (!fromLibrary()) return;
  e.preventDefault();
  dropping.value = true;
}
function onDrop(e) {
  dropping.value = false;
  if (!fromLibrary()) return;
  e.preventDefault();
  emit('remove', dragging.value);
  endDrag();
}
</script>

<template>
  <aside
    :class="['deck-search', { 'drop-remove': dropping }]"
    aria-label="Add cards"
    @dragover="onOver"
    @dragleave="dropping = false"
    @drop="onDrop"
  >
    <input v-model="query" type="search" class="search" placeholder="Search card names…" aria-label="Search card names" />
    <p class="deck-hint">{{ hint }}</p>
    <p v-if="message" class="deck-message" role="alert">{{ message }}</p>
    <div class="deck-results">
      <DeckTile
        preview
        v-for="c in visible"
        :key="c.id"
        :card="c"
        :id="c.id"
        :label="`Add ${c.name}`"
        draggable="true"
        @dragstart="startDrag($event, { id: c.id, from: 'search' })"
        @dragend="endDrag"
        @open="(e) => emit(e.shiftKey && altLabel ? 'alt' : 'add', c)"
      >
        <button v-if="altLabel" type="button" class="tile-action" :title="`${altLabel}: ${c.name}`" @click="emit('alt', c)">{{ altLabel }}</button>
        <button type="button" class="tile-action" :title="`${c.name}: details`" @click="emit('details', c)">i</button>
      </DeckTile>
    </div>
    <p v-if="!results.length" class="status">No cards match.</p>
    <button v-else-if="results.length > shown" type="button" class="deck-button more" @click="shown += PAGE">
      Show more ({{ results.length - shown }})
    </button>
    <p v-if="dropping" class="drop-remove-note">Drop to remove</p>
  </aside>
</template>
