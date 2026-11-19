<script setup>
// Name-only card search for decks and card groups: one tile per card, every result (drawn a
// batch per frame, so long lists don't block). Drag a tile onto a slot, or use its buttons.
// A click adds the card (Shift+click or the `altLabel` button: `alt`, e.g. the sideboard); "i"
// opens the details unless `details` is off (the deck builder). Dropping a deck or group card
// here removes it. A drag never counts as a click.
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { searchDeckCards } from '../library/deck.js';
import { dragging, endDrag, startDrag } from '../library/drag.js';
import DeckTile from './DeckTile.vue';

const props = defineProps({
  cards: { type: Array, required: true },
  limitTo: { type: Object, default: null }, // a legend: only cards in its domains
  hint: { type: String, default: '' },
  altLabel: { type: String, default: '' }, // e.g. "SB": a second add button
  message: { type: String, default: '' },
  details: { type: Boolean, default: true }, // the "i" details button
});
const emit = defineEmits(['add', 'alt', 'details', 'remove']);

const query = ref('');
const results = computed(() => searchDeckCards(props.cards, query.value, props.limitTo));
// Every result, drawn BATCH tiles per frame
const BATCH = 80;
const shown = ref(BATCH);
let frame = 0;
function grow() {
  cancelAnimationFrame(frame);
  if (shown.value >= results.value.length) return;
  frame = requestAnimationFrame(() => {
    shown.value += BATCH;
    grow();
  });
}
watch(
  results,
  () => {
    shown.value = BATCH;
    grow();
  },
  { immediate: true },
);
onBeforeUnmount(() => cancelAnimationFrame(frame));
const visible = computed(() => results.value.slice(0, shown.value));
const onTile = (e, c) => emit(e.shiftKey && props.altLabel ? 'alt' : 'add', c);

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
    <p v-if="hint" class="deck-hint">{{ hint }}</p>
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
        @open="(e) => onTile(e, c)"
      >
        <button v-if="altLabel" type="button" class="tile-action" :title="`${altLabel}: ${c.name}`" @click="emit('alt', c)">{{ altLabel }}</button>
        <button v-if="details" type="button" class="tile-action" :title="`${c.name}: details`" @click="emit('details', c)">i</button>
      </DeckTile>
    </div>
    <p v-if="!results.length" class="status">No cards match.</p>
    <p v-if="dropping" class="drop-remove-note">Drop to remove</p>
  </aside>
</template>
