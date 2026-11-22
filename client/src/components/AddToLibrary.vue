<script setup>
// The "+" menu (Cards tab tiles, synergy cards): add a card (that printing) to a deck,
// combo or synergy, or to a new one. Picking a deck or a combo turns its row into a
// split button (×1 ×2 ×3: how many copies; a combo holds at most 3 of a card); each
// deck copy goes where a click in the deck builder would put it. A synergy holds each
// card once, so picking one adds it straight away. `decksOnly` lists just the decks.
// Emits `done` with a message for the toast.
import { finishFor, foilOnly } from '../library/collection.js';
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { anchorPopover } from '../anchor.js';
import { cardStore } from '../stores/cards.js';
import { deckStore, groupStore } from '../stores/library.js';
import { LABEL, addCard, emptyDeck } from '../library/deck.js';
import { TYPE_LABEL, addToGroup } from '../library/group.js';
import { collectionStore } from '../stores/collection.js';

const props = defineProps({
  card: { type: Object, required: true },
  anchor: { type: Object, required: true }, // the + button (the menu follows it)
  decksOnly: { type: Boolean, default: false }, // synergy cards: decks only (no collection, no groups)
  collection: { type: Boolean, default: false }, // the Cards page: also "add to my collection"
});
const emit = defineEmits(['close', 'done']);

// The menu stays attached to its + button: it follows the button when the page (or a
// scrolling panel) scrolls, closes if the button scrolls out of view, opens on the
// side with more room, and is never taller than that room (its list scrolls).
const style = ref({ visibility: 'hidden' });
let release = () => {};
onMounted(() => {
  deckStore.init();
  groupStore.init();
  deckStore.refreshList().catch(() => {});
  groupStore.refreshList().catch(() => {});
  document.addEventListener('pointerdown', onOutside);
  release = anchorPopover(props.anchor, menu.value, { width: WIDTH, onStyle: (s) => (style.value = s), onLost: () => emit('close') });
  menu.value?.querySelector('button')?.focus({ preventScroll: true });
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onOutside);
  release();
});

const menu = ref(null);
const picking = ref(null); // 'deck:<id>' or 'group:<id>': the row showing its ×1 ×2 ×3 split
function onOutside(e) {
  if (!menu.value?.contains(e.target)) emit('close');
  else if (picking.value && !e.target.closest('.add-menu-split, .add-menu-custom')) picking.value = null; // elsewhere in the menu: back to the list
}
async function pick(key) {
  picking.value = key;
  await nextTick();
  menu.value?.querySelector('.split-count')?.focus();
}
async function unpick() {
  const key = picking.value;
  picking.value = null;
  await nextTick();
  menu.value?.querySelector(`[data-pick="${key}"]`)?.focus();
}
const onEscape = () => (picking.value ? unpick() : emit('close'));

const WIDTH = 240;

// The collection: ×1 ×2 ×3, or any number
const customQty = ref('');
const foil = ref(false); // add foil copies
async function toCollection(n) {
  const count = Math.floor(Number(n));
  if (!Number.isFinite(count) || count < 1) return;
  busy.value = true;
  const asFoil = finishFor(props.card, foil.value); // Rare and above are always foil
  const r = await collectionStore.add(props.card.id, count, { foil: asFoil });
  busy.value = false;
  emit('done', r.error ? r.error : `Added ${count > 1 ? `${count}× ` : ''}${asFoil ? 'foil ' : ''}${props.card.name} to your collection (${r.qty} owned)`);
}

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
async function toGroup(id, times = 1) {
  busy.value = true;
  let added = 0;
  let stop = null;
  const r = await groupStore.editById(id, (syn) => {
    let next = syn;
    for (let i = 0; i < times; i++) {
      const res = addToGroup(next, props.card, lookup.value);
      if (res.error) {
        stop = res.error;
        break;
      }
      next = res.group;
      added++;
    }
    return added ? { item: next } : { error: stop };
  });
  busy.value = false;
  if (r.error) return emit('done', r.error);
  const note = added < times ? ` (${stop})` : '';
  emit('done', `Added ${added > 1 ? `${added}× ` : ''}${props.card.name} to ${r.name}${note}`);
}
// Groups by kind: combos and synergies
const groups = computed(() => [
  { key: 'combos', label: 'Combos', type: 'combo', items: groupStore.state.list.filter((s) => s.type === 'combo') },
  { key: 'synergies', label: 'Synergies', type: 'synergy', items: groupStore.state.list.filter((s) => s.type !== 'combo') },
]);
const comboRoom = (s) => (s.type === 'combo' ? 3 : 1);
function onGroup(s) {
  if (s.type === 'combo') pick(`group:${s.id}`);
  else toGroup(s.id);
}
async function newDeck() {
  busy.value = true;
  const r = addCard(emptyDeck(), props.card, lookup.value);
  const created = await deckStore.create(`${props.card.name} deck`, r.deck ?? {});
  busy.value = false;
  emit('done', created ? `Added ${props.card.name} to a new deck, "${created.name}"` : "Couldn't create the deck");
}
async function newGroup(type) {
  busy.value = true;
  const created = await groupStore.create(`${props.card.name} ${TYPE_LABEL[type].toLowerCase()}`, { type, cards: [props.card.id] });
  busy.value = false;
  emit('done', created ? `Added ${props.card.name} to a new ${TYPE_LABEL[type].toLowerCase()}, "${created.name}"` : `Couldn't create the ${TYPE_LABEL[type].toLowerCase()}`);
}
</script>

<template>
  <Teleport to="body">
    <div ref="menu" class="add-menu" :style="style" role="dialog" :aria-label="`Add ${card.name}`" @keydown.esc.stop="onEscape">
      <p class="add-menu-title">Add <b>{{ card.name }}</b> to…</p>
      <div class="add-menu-body">
      <template v-if="collection && !decksOnly">
        <p class="add-menu-head">Collection</p>
        <div v-if="picking === 'collection'" class="add-menu-split" role="group" :aria-label="`How many copies of ${card.name} to add to your collection`">
          <span class="add-menu-split-name">My collection</span>
          <button v-for="n in 3" :key="n" type="button" class="split-count" :disabled="busy" :aria-label="`Add ${n}`" @click="toCollection(n)">×{{ n }}</button>
        </div>
        <button v-else type="button" class="add-menu-item" data-pick="collection" :disabled="busy" @click="pick('collection')">My collection</button>
        <form v-if="picking === 'collection'" class="add-menu-custom" @submit.prevent="toCollection(customQty)">
          <label class="visually-hidden" for="add-custom-qty">How many</label>
          <input id="add-custom-qty" v-model="customQty" type="number" min="1" max="9999" inputmode="numeric" placeholder="Other amount" />
          <button type="submit" class="split-count" :disabled="busy || !(Number(customQty) >= 1)">Add</button>
        </form>
        <label v-if="picking === 'collection' && !foilOnly(card)" class="add-menu-foil inline-check">
          <input v-model="foil" type="checkbox" /> Foil
        </label>
        <p v-else-if="picking === 'collection'" class="add-menu-foil deck-note">Foil (Rare and above are always foil)</p>
      </template>
      <p class="add-menu-head">Decks</p>
      <template v-for="d in deckStore.state.list" :key="d.id">
        <div v-if="picking === `deck:${d.id}`" class="add-menu-split" role="group" :aria-label="`How many copies of ${card.name} to add to ${d.name}`">
          <span class="add-menu-split-name">{{ d.name }}</span>
          <button v-for="n in 3" :key="n" type="button" class="split-count" :disabled="busy" :aria-label="`Add ${n}`" @click="toDeck(d.id, n)">×{{ n }}</button>
        </div>
        <button v-else type="button" class="add-menu-item" :data-pick="`deck:${d.id}`" :disabled="busy" @click="pick(`deck:${d.id}`)">{{ d.name }}</button>
      </template>
      <button type="button" class="add-menu-item new" :disabled="busy" @click="newDeck">+ New deck</button>
      <template v-if="!decksOnly">
        <template v-for="g in groups" :key="g.key">
          <p class="add-menu-head">{{ g.label }}</p>
          <template v-for="s in g.items" :key="s.id">
            <div v-if="picking === `group:${s.id}`" class="add-menu-split" role="group" :aria-label="`How many copies of ${card.name} to add to ${s.name}`">
              <span class="add-menu-split-name">{{ s.name }}</span>
              <button v-for="n in comboRoom(s)" :key="n" type="button" class="split-count" :disabled="busy" :aria-label="`Add ${n}`" @click="toGroup(s.id, n)">×{{ n }}</button>
            </div>
            <button v-else type="button" class="add-menu-item" :data-pick="`group:${s.id}`" :disabled="busy" @click="onGroup(s)">{{ s.name }}</button>
          </template>
          <button type="button" class="add-menu-item new" :disabled="busy" @click="newGroup(g.type)">+ New {{ g.type === 'combo' ? 'combo' : 'synergy' }}</button>
        </template>
      </template>
      </div>
    </div>
  </Teleport>
</template>
 