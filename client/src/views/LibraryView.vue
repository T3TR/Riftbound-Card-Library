<script setup>
// The Library: decks, combos and synergies (#/library/decks/<id>, #/library/combos/<id>,
// #/library/synergies/<id>). There is no header: decks and groups are picked and
// created in the side nav, and the open one's name and ☰ menu sit in the display
// (ItemHeader). Combos and synergies share the groups store; the stored type
// ("combo" / "synergy") decides which list a group is in.
import DeckOwned from '../components/DeckOwned.vue';
import { computed, watch } from 'vue';
import { cardStore } from '../stores/cards.js';
import { deckStore, pendingRename, groupStore } from '../stores/library.js';
import { router } from '../tabs/router.js';
import { itemHref, listOfType, typeOfList } from '../nav/tree.js';
import DeckBuilder from '../components/DeckBuilder.vue';
import ItemHeader from '../components/ItemHeader.vue';
import RecentTrail from '../components/RecentTrail.vue';
import GroupBuilder from '../components/GroupBuilder.vue';

const KINDS = { decks: 'deck', combos: 'combo', synergies: 'synergy' };
const kind = computed(() => (KINDS[router.activeSub.value] ? router.activeSub.value : 'decks'));
const isDeck = computed(() => kind.value === 'decks');
const store = computed(() => (isDeck.value ? deckStore : groupStore));
const fits = (x) => x && (isDeck.value || listOfType(x.type) === kind.value);
const item = computed(() => {
  const x = store.value.state.item;
  return fits(x) && (!router.activeItem.value || x.id === router.activeItem.value) ? x : null;
});
const lookup = computed(() => new Map(cardStore.cards.value.map((c) => [c.id, c])));

// Open what the route names; without an id, the last one of this kind, else the newest.
watch(
  () => [kind.value, router.activeItem.value, router.activeTabId.value],
  async ([k, id, tab]) => {
    if (tab !== 'library') return; // kept alive while another page is showing
    const s = store.value;
    await s.init();
    if (id) {
      if (s.state.item?.id !== id) await s.open(id);
      return;
    }
    const pick = fits(s.state.item) ? s.state.item : s.state.list.find((x) => isDeck.value || listOfType(x.type) === k);
    if (!pick) return;
    window.history.replaceState(null, '', itemHref(k, pick.id));
    router.activeItem.value = pick.id;
    if (pick.id !== s.state.item?.id) await s.open(pick.id);
  },
  { immediate: true },
);

async function addNew() {
  const created = await store.value.create(`New ${KINDS[kind.value]}`, isDeck.value ? {} : { type: typeOfList(kind.value) });
  if (!created) return;
  pendingRename.value = created.id;
  window.location.hash = itemHref(kind.value, created.id);
}
const label = computed(() => ({ decks: 'Decks', combos: 'Combos', synergies: 'Synergies' })[kind.value]);
</script>

<template>
  <main class="container deck-view library-page">
    <RecentTrail />
    <p v-if="store.state.status === 'loading' && !item" class="status">Loading…</p>
    <p v-else-if="store.state.status === 'error' && !item" class="error">{{ store.state.error }}</p>
    <div v-else-if="!item" class="library-empty">
      <h1 class="item-title"><img class="page-logo" src="/rbdb-logo.png" alt="" width="480" height="772" /><span>{{ label }}</span></h1>
      <p class="status">
        Nothing open. Pick one from the side nav (hover the left edge › Library), or
        <button type="button" class="link-button" @click="addNew">add a new {{ KINDS[kind] }}</button>.
      </p>
    </div>
    <DeckBuilder v-else-if="isDeck" :key="item.id" :lookup="lookup">
      <template #header>
        <ItemHeader kind="decks" :lookup="lookup"><DeckOwned :deck="item" :lookup="lookup" /></ItemHeader>
      </template>
    </DeckBuilder>
    <GroupBuilder v-else :key="item.id" :lookup="lookup">
      <template #header><ItemHeader :kind="kind" :lookup="lookup" /></template>
    </GroupBuilder>
  </main>
</template>
