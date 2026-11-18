<script setup>
// The Cards tab's "+" menu: add a card (the printing shown on its tile) to a deck or
// synergy, or to a new one. Decks put it where a click in the deck builder would;
// synergies take each card once. Emits `done` with a message for the toast.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { cardStore } from '../stores/cards.js';
import { deckStore, synergyStore } from '../stores/library.js';
import { LABEL, addCard, emptyDeck } from '../library/deck.js';
import { addToSynergy } from '../library/synergy.js';

const props = defineProps({
  card: { type: Object, required: true },
  anchor: { type: Object, required: true }, // the + button's DOMRect
});
const emit = defineEmits(['close', 'done']);

onMounted(() => {
  deckStore.init();
  synergyStore.init();
  deckStore.refreshList().catch(() => {});
  synergyStore.refreshList().catch(() => {});
  document.addEventListener('pointerdown', onOutside);
  menu.value?.querySelector('button')?.focus();
});
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside));

const menu = ref(null);
const onOutside = (e) => !menu.value?.contains(e.target) && emit('close');

const WIDTH = 240;
const style = computed(() => {
  const r = props.anchor;
  const left = Math.max(8, Math.min(r.right - WIDTH, window.innerWidth - WIDTH - 8));
  const below = r.bottom + 6;
  const up = below + 320 > window.innerHeight && r.top > 340;
  return up ? { left: `${left}px`, bottom: `${window.innerHeight - r.top + 6}px`, width: `${WIDTH}px` } : { left: `${left}px`, top: `${below}px`, width: `${WIDTH}px` };
});

const lookup = computed(() => new Map(cardStore.cards.value.map((c) => [c.id, c])));
const busy = ref(false);

async function toDeck(id) {
  busy.value = true;
  let section = null;
  const r = await deckStore.editById(id, (deck) => {
    const res = addCard(deck, props.card, lookup.value);
    section = res.section;
    return res.error ? { error: res.error } : { item: res.deck };
  });
  busy.value = false;
  emit('done', r.error ? r.error : `Added ${props.card.name} to ${r.name} (${LABEL[section]})`);
}
async function toSynergy(id) {
  busy.value = true;
  const r = await synergyStore.editById(id, (syn) => {
    const res = addToSynergy(syn, props.card, lookup.value);
    return res.error ? { error: res.error } : { item: res.synergy };
  });
  busy.value = false;
  emit('done', r.error ? r.error : `Added ${props.card.name} to ${r.name}`);
}
async function newDeck() {
  busy.value = true;
  const r = addCard(emptyDeck(), props.card, lookup.value);
  const created = await deckStore.create(`${props.card.name} deck`, r.deck ?? {});
  busy.value = false;
  emit('done', created ? `Added ${props.card.name} to a new deck, "${created.name}"` : "Couldn't create the deck");
}
async function newSynergy() {
  busy.value = true;
  const created = await synergyStore.create(`${props.card.name} synergy`, { cards: [props.card.id] });
  busy.value = false;
  emit('done', created ? `Added ${props.card.name} to a new synergy, "${created.name}"` : "Couldn't create the synergy");
}
</script>

<template>
  <Teleport to="body">
    <div ref="menu" class="add-menu" :style="style" role="dialog" :aria-label="`Add ${card.name}`" @keydown.esc="emit('close')">
      <p class="add-menu-title">Add <b>{{ card.name }}</b> to…</p>
      <p class="add-menu-head">Decks</p>
      <button v-for="d in deckStore.state.list" :key="d.id" type="button" class="add-menu-item" :disabled="busy" @click="toDeck(d.id)">{{ d.name }}</button>
      <button type="button" class="add-menu-item new" :disabled="busy" @click="newDeck">+ New deck</button>
      <p class="add-menu-head">Synergies</p>
      <button v-for="s in synergyStore.state.list" :key="s.id" type="button" class="add-menu-item" :disabled="busy" @click="toSynergy(s.id)">{{ s.name }}</button>
      <button type="button" class="add-menu-item new" :disabled="busy" @click="newSynergy">+ New synergy</button>
    </div>
  </Teleport>
</template>
