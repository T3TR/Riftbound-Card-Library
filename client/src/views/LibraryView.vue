<script setup>
// The Library tab: a subheader with the Decks / Synergies sub-tabs, a picker for the
// saved decks or synergies (plus New), and the open one's name with a ☰ menu (Copy
// list, Rename, Delete). Below it, the deck builder or the synergy builder.
import { computed, nextTick, ref, watch } from 'vue';
import { cardStore } from '../stores/cards.js';
import { deckStore, synergyStore } from '../stores/library.js';
import { router } from '../tabs/router.js';
import { deckText } from '../library/deck.js';
import { synergyText } from '../library/synergy.js';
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
async function createNew() {
  await store.value.create(`New ${sub.value.noun}`);
  startRename();
}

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
const menuItems = [
  { id: 'copy', label: 'Copy list' },
  { id: 'rename', label: 'Rename' },
  { id: 'delete', label: 'Delete', danger: true },
];
const onMenu = (id) => ({ copy: copyList, rename: startRename, delete: remove })[id]();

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
          <option v-for="x in store.state.list" :key="x.id" :value="x.id">{{ x.name }}</option>
        </select>
      </label>
      <button type="button" class="deck-button" @click="createNew">New {{ sub.noun }}</button>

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
        <ItemMenu :items="menuItems" :label="`${item.name}: options`" @select="onMenu" />
      </div>

      <span :class="['deck-status', store.state.status]" role="status">{{ statusText }}</span>
    </div>
  </div>

  <main class="container deck-view">
    <p v-if="store.state.status === 'loading' && !item" class="status">Loading…</p>
    <p v-else-if="!item" class="status">
      No {{ sub.noun }} open.
      <button type="button" class="link-button" @click="createNew">Create a {{ sub.noun }}</button>
    </p>
    <DeckBuilder v-else-if="sub.id === 'decks'" :key="item.id" :lookup="lookup" />
    <SynergyBuilder v-else :key="item.id" :lookup="lookup" />
  </main>
</template>
