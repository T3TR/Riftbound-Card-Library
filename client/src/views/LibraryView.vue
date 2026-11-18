<script setup>
// The Library tab: a subheader with the Decks / Synergies sub-tabs, a picker for the
// saved decks or synergies, New (for synergies: New combo / New mechanical), and the
// open one's name with its type and a ☰ menu (Copy list, Rename, change type for a
// synergy, Delete). Below it, the deck builder or the synergy builder.
import { computed, nextTick, ref, watch } from 'vue';
import { cardStore } from '../stores/cards.js';
import { deckStore, synergyStore } from '../stores/library.js';
import { router } from '../tabs/router.js';
import { deckText } from '../library/deck.js';
import { TYPES, TYPE_LABEL, hasCopies, setSynergyType, synergyText } from '../library/synergy.js';
import DeckBuilder from '../components/DeckBuilder.vue';
import ItemMenu from '../components/ItemMenu.vue';
import SynergyBuilder from '../components/SynergyBuilder.vue';

const SUBS = [
  { id: 'decks', label: 'Decks', noun: 'deck', store: deckStore, text: deckText },
  { id: 'synergies', label: 'Synergies', noun: 'synergy', store: synergyStore, text: synergyText },
];
const sub = computed(() => SUBS.find((s) => s.id === router.activeSub.value) ?? SUBS[0]);
const store = computed(() => sub.value.store);
const item = computed(() => store.value.state.item);
watch(sub, (s) => s.store.init(), { immediate: true });

const lookup = computed(() => new Map(cardStore.cards.value.map((c) => [c.id, c])));

// --- picker and New ------------------------------------------------------------------------
async function createNew(type) {
  await store.value.create(type ? `New ${TYPE_LABEL[type].toLowerCase()}` : `New ${sub.value.noun}`, type ? { type } : {});
  startRename();
}
// The picker groups synergies by type
const groups = computed(() =>
  sub.value.id === 'synergies'
    ? TYPES.map((t) => ({ label: `${t.label}s`, items: store.value.state.list.filter((x) => (x.type ?? 'mechanical') === t.id) })).filter((g) => g.items.length)
    : [{ label: '', items: store.value.state.list }],
);

// --- name, rename and the menu ------------------------------------------------------------------
const renaming = ref(false);
const nameDraft = ref('');
const nameInput = ref(null);
async function startRename() {
  nameDraft.value = item.value?.name ?? '';
  renaming.value = true;
  await nextTick();
  nameInput.value?.select();
}
function finishRename(save) {
  if (!renaming.value) return;
  renaming.value = false;
  if (save && nameDraft.value.trim()) store.value.rename(nameDraft.value);
}
watch(item, (now, before) => now?.id !== before?.id && (renaming.value = false));

const notice = ref('');
let noticeTimer = 0;
function say(text) {
  notice.value = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (notice.value = ''), 3000);
}
async function copyList() {
  try {
    await navigator.clipboard.writeText(sub.value.text(item.value, lookup.value)); // the list only, starting with the legend
    say('List copied');
  } catch {
    say("Couldn't copy the list");
  }
}
function remove() {
  if (item.value && window.confirm(`Delete the ${sub.value.noun} "${item.value.name}"? This can't be undone.`)) store.value.remove(item.value.id);
}
function changeType() {
  const s = item.value;
  const to = s.type === 'combo' ? 'mechanical' : 'combo';
  if (to === 'mechanical' && hasCopies(s, lookup.value) && !window.confirm(`A mechanical synergy holds one copy of each card. Make "${s.name}" mechanical and keep one copy of each?`)) return;
  synergyStore.update(setSynergyType(s, to, lookup.value));
}
const menuItems = computed(() => [
  { id: 'copy', label: 'Copy list' },
  { id: 'rename', label: 'Rename' },
  ...(sub.value.id === 'synergies' && item.value ? [{ id: 'type', label: `Make it a ${item.value.type === 'combo' ? 'mechanical synergy' : 'combo'}` }] : []),
  { id: 'delete', label: 'Delete', danger: true },
]);
const onMenu = (id) => ({ copy: copyList, rename: startRename, type: changeType, delete: remove })[id]();

const statusText = computed(() => {
  const s = store.value.state;
  return notice.value || ({ saving: 'Saving…', saved: 'Saved', error: s.error ?? 'Not saved', loading: 'Loading…' })[s.status] || '';
});
</script>

<template>
  <div class="filter-bar library-bar">
    <div class="container filter-bar-row library-bar-row">
      <nav class="sub-tabs" aria-label="Library">
        <a v-for="s in SUBS" :key="s.id" :href="`#/library/${s.id}`" :class="['sub-tab', { active: s.id === sub.id }]" :aria-current="s.id === sub.id ? 'page' : undefined">
          {{ s.label }}
        </a>
      </nav>

      <label class="library-picker">
        <span class="visually-hidden">Open a {{ sub.noun }}</span>
        <select :value="item?.id ?? ''" :disabled="!store.state.list.length" @change="store.open($event.target.value)">
          <option v-if="!store.state.list.length" value="">No {{ sub.label.toLowerCase() }} yet</option>
          <template v-for="g in groups" :key="g.label">
            <optgroup v-if="g.label" :label="g.label">
              <option v-for="x in g.items" :key="x.id" :value="x.id">{{ x.name }}</option>
            </optgroup>
            <template v-else>
              <option v-for="x in g.items" :key="x.id" :value="x.id">{{ x.name }}</option>
            </template>
          </template>
        </select>
      </label>
      <template v-if="sub.id === 'synergies'">
        <button type="button" class="deck-button" @click="createNew('combo')">New combo</button>
        <button type="button" class="deck-button" @click="createNew('mechanical')">New mechanical</button>
      </template>
      <button v-else type="button" class="deck-button" @click="createNew()">New deck</button>

      <div v-if="item" class="library-name">
        <input
          v-if="renaming"
          ref="nameInput"
          v-model="nameDraft"
          class="deck-name"
          maxlength="100"
          :aria-label="`${sub.noun} name`"
          @keydown.enter.prevent="finishRename(true)"
          @keydown.esc.prevent="finishRename(false)"
          @blur="finishRename(true)"
        />
        <h2 v-else class="library-title" :title="item.name">{{ item.name }}</h2>
        <span v-if="sub.id === 'synergies'" :class="['type-badge', item.type]">{{ TYPE_LABEL[item.type] }}</span>
        <ItemMenu :items="menuItems" :label="`${item.name}: options`" @select="onMenu" />
      </div>

      <span :class="['deck-status', store.state.status]" role="status">{{ statusText }}</span>
    </div>
  </div>

  <main class="container deck-view">
    <p v-if="store.state.status === 'loading' && !item" class="status">Loading…</p>
    <p v-else-if="!item" class="status">
      No {{ sub.noun }} open.
      <template v-if="sub.id === 'synergies'">
        Create a <button type="button" class="link-button" @click="createNew('combo')">combo</button> or a
        <button type="button" class="link-button" @click="createNew('mechanical')">mechanical synergy</button>.
      </template>
      <button v-else type="button" class="link-button" @click="createNew()">Create a deck</button>
    </p>
    <DeckBuilder v-else-if="sub.id === 'decks'" :key="item.id" :lookup="lookup" />
    <SynergyBuilder v-else :key="item.id" :lookup="lookup" />
  </main>
</template>
