<script setup>
// The Cards tab's "+" menu: add a card (the printing shown on its tile) to a deck or
// synergy, or to a new one. Picking a deck turns its row into a split button (×1 ×2
// ×3: how many copies); each copy goes where a click in the deck builder would put
// it. Synergies take each card once, so picking one adds it straight away. Emits
// `done` with a message for the toast.
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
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
const picking = ref(null); // the deck id whose ×1 ×2 ×3 split is showing
function onOutside(e) {
  if (!menu.value?.contains(e.target)) emit('close');
  else if (picking.value && !e.target.closest('.add-menu-split')) picking.value = null; // elsewhere in the menu: back to the list
}
async function pick(id) {
  picking.value = id;
  await nextTick();
  menu.value?.querySelector('.split-count')?.focus();
}
async function unpick() {
  const id = picking.value;
  picking.value = null;
  await nextTick();
  menu.value?.querySelector(`[data-deck="${id}"]`)?.focus();
}
const onEscape = () => (picking.value ? unpick() : emit('close'));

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

async function toDeck(id, times) {
  busy.value = true;
  const sections = new Set();
  const skipped = [];
  const r = await deckStore.editById(id, (deck) => {
    let next = deck;
    for (let i = 0; i < times; i++) {
      const res = addCard(next, props.card, lookup.value);
      if (res.error) skipped.push(res.error.toLowerCase());
      else {
        next = res.deck;
        sections.add(LABEL[res.section]);
      }
    }
    return sections.size ? { item: next } : { error: skipped[0] ? `Not added: ${skipped[0]}` : 'Not added' };
  });
  busy.value = false;
  if (r.error) return emit('done', r.error);
  const added = times - skipped.length;
  const note = skipped.length ? `; ${skipped.length} not added: ${[...new Set(skipped)].join(', ')}` : '';
  emit('done', `Added ${added}× ${props.card.name} to ${r.name} (${[...sections].join(', ')})${note}`);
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
    <div ref="menu" class="add-menu" :style="style" role="dialog" :aria-label="`Add ${card.name}`" @keydown.esc.stop="onEscape">
      <p class="add-menu-title">Add <b>{{ card.name }}</b> to…</p>
      <p class="add-menu-head">Decks</p>
      <template v-for="d in deckStore.state.list" :key="d.id">
        <div v-if="picking === d.id" class="add-menu-split" role="group" :aria-label="`How many copies of ${card.name} to add to ${d.name}`">
          <span class="add-menu-split-name">{{ d.name }}</span>
          <button v-for="n in 3" :key="n" type="button" class="split-count" :disabled="busy" :aria-label="`Add ${n}`" @click="toDeck(d.id, n)">×{{ n }}</button>
        </div>
        <button v-else type="button" class="add-menu-item" :data-deck="d.id" :disabled="busy" @click="pick(d.id)">{{ d.name }}</button>
      </template>
      <button type="button" class="add-menu-item new" :disabled="busy" @click="newDeck">+ New deck</button>
      <p class="add-menu-head">Synergies</p>
      <button v-for="s in synergyStore.state.list" :key="s.id" type="button" class="add-menu-item" :disabled="busy" @click="toSynergy(s.id)">{{ s.name }}</button>
      <button type="button" class="add-menu-item new" :disabled="busy" @click="newSynergy">+ New synergy</button>
    </div>
  </Teleport>
</template>
