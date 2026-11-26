<script setup>
// The open deck's or group's name (large), its ☰ menu (Copy list, Rename, Change
// type for groups, Delete) and the save status. It sits at the top of the deck or
// group display, since the Library has no header.
import { computed, nextTick, ref, watch } from 'vue';
import { deckText } from '../library/deck.js';
import { TYPE_LABEL, hasCopies, setGroupType, groupText } from '../library/group.js';
import { deckStore, pendingRename, groupStore } from '../stores/library.js';
import { itemHref, listOfType } from '../nav/tree.js';
import ItemMenu from './ItemMenu.vue';

const props = defineProps({
  kind: { type: String, required: true }, // 'decks' | 'combos' | 'synergies'
  lookup: { type: Map, required: true },
});

const isDeck = computed(() => props.kind === 'decks');
const store = computed(() => (isDeck.value ? deckStore : groupStore));
const item = computed(() => store.value.state.item);
const noun = computed(() => (isDeck.value ? 'deck' : TYPE_LABEL[item.value?.type]?.toLowerCase() ?? 'group'));

// --- rename ----------------------------------------------------------------------------------
const renaming = ref(false);
const draft = ref('');
const input = ref(null);
async function startRename() {
  draft.value = item.value?.name ?? '';
  renaming.value = true;
  await nextTick();
  input.value?.select();
}
function finishRename(save) {
  if (!renaming.value) return;
  renaming.value = false;
  if (save && draft.value.trim()) store.value.rename(draft.value);
}
// A new item from the side nav's "+ Add new" starts with its name selected
watch(
  () => item.value?.id,
  (id) => {
    renaming.value = false;
    if (id && pendingRename.value === id) {
      pendingRename.value = null;
      startRename();
    }
  },
  { immediate: true },
);

// --- menu ------------------------------------------------------------------------------------
const notice = ref('');
let noticeTimer = 0;
function say(text) {
  notice.value = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (notice.value = ''), 3000);
}
async function copyList() {
  const text = (isDeck.value ? deckText : groupText)(item.value, props.lookup); // the list only
  try {
    await navigator.clipboard.writeText(text);
    say('List copied');
  } catch {
    say("Couldn't copy the list");
  }
}
function changeType() {
  const s = item.value;
  const to = s.type === 'combo' ? 'synergy' : 'combo';
  if (to === 'synergy' && hasCopies(s, props.lookup) && !window.confirm(`A synergy holds one copy of each card. Make "${s.name}" a synergy and keep one copy of each?`)) return;
  groupStore.update(setGroupType(s, to, props.lookup));
  window.location.hash = itemHref(listOfType(to), s.id); // it now lives in the other list
}
function remove() {
  if (window.confirm(`Delete the ${noun.value} "${item.value.name}"? This can't be undone.`)) {
    store.value.remove(item.value.id).then(() => (window.location.hash = itemHref(props.kind)));
  }
}
const menuItems = computed(() => [
  { id: 'copy', label: 'Copy list' },
  { id: 'rename', label: 'Rename' },
  ...(isDeck.value ? [] : [{ id: 'type', label: item.value?.type === 'combo' ? 'Make it a synergy' : 'Make it a combo' }]),
  { id: 'delete', label: 'Delete', danger: true },
]);
const onMenu = (id) => ({ copy: copyList, rename: startRename, type: changeType, delete: remove })[id]();

const status = computed(() => {
  const s = store.value.state;
  return notice.value || ({ saving: 'Saving…', saved: 'Saved', error: s.error ?? 'Not saved' })[s.status] || '';
});
</script>

<template>
  <div v-if="item" class="item-header">
    <input
      v-if="renaming"
      ref="input"
      v-model="draft"
      class="item-title-input"
      maxlength="100"
      :aria-label="`${noun} name`"
      @keydown.enter.prevent="finishRename(true)"
      @keydown.esc.prevent="finishRename(false)"
      @blur="finishRename(true)"
    />
    <h1 v-else class="item-title" :title="item.name"><img class="page-logo" src="/rbdb-logo.png" alt="" width="480" height="772" /><span>{{ item.name }}</span></h1>
    <ItemMenu :items="menuItems" :label="`${item.name}: options`" @select="onMenu" />
    <slot /><!-- e.g. the deck's owned count -->
    <span :class="['deck-status', store.state.status]" role="status">{{ status }}</span>
  </div>
</template>
