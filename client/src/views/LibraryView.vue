<script setup>
// The Library: combos and synergies (#/library/combos/<id>, #/library/synergies/<id>).
// There is no header: groups are picked and created in the side nav, and the open one's
// name and ☰ menu sit in the display (ItemHeader). Both share the groups store; the stored
// type ("combo" / "synergy") decides which list a group is in. Decks live in the Deck
// Builder (#/builder/decks/<id>); old #/library/decks links are redirected there.
import { computed, watch } from 'vue';
import { cardStore } from '../stores/cards.js';
import { pendingRename, groupStore } from '../stores/library.js';
import { router } from '../tabs/router.js';
import { itemHref, listOfType, typeOfList } from '../nav/tree.js';
import ItemHeader from '../components/ItemHeader.vue';
import RecentTrail from '../components/RecentTrail.vue';
import GroupBuilder from '../components/GroupBuilder.vue';

const KINDS = { combos: 'combo', synergies: 'synergy' };
const kind = computed(() => (KINDS[router.activeSub.value] ? router.activeSub.value : 'combos'));
const fits = (x) => x && listOfType(x.type) === kind.value;
const item = computed(() => {
  const x = groupStore.state.item;
  return fits(x) && (!router.activeItem.value || x.id === router.activeItem.value) ? x : null;
});
const lookup = computed(() => new Map(cardStore.cards.value.map((c) => [c.id, c])));

// Open what the route names; without an id, the last one of this kind, else the newest.
watch(
  () => [kind.value, router.activeItem.value, router.activeTabId.value],
  async ([k, id, tab]) => {
    if (tab !== 'library') return; // kept alive while another page is showing
    const s = groupStore;
    await s.init();
    if (id) {
      if (s.state.item?.id !== id) await s.open(id);
      return;
    }
    const pick = fits(s.state.item) ? s.state.item : s.state.list.find((x) => listOfType(x.type) === k);
    if (!pick) return;
    window.history.replaceState(null, '', itemHref(k, pick.id));
    router.activeItem.value = pick.id;
    if (pick.id !== s.state.item?.id) await s.open(pick.id);
  },
  { immediate: true },
);

async function addNew() {
  const created = await groupStore.create(`New ${KINDS[kind.value]}`, { type: typeOfList(kind.value) });
  if (!created) return;
  pendingRename.value = created.id;
  window.location.hash = itemHref(kind.value, created.id);
}
const label = computed(() => ({ combos: 'Combos', synergies: 'Synergies' })[kind.value]);
</script>

<template>
  <main class="container deck-view library-page">
    <RecentTrail />
    <p v-if="groupStore.state.status === 'loading' && !item" class="status">Loading…</p>
    <p v-else-if="groupStore.state.status === 'error' && !item" class="error">{{ groupStore.state.error }}</p>
    <div v-else-if="!item" class="library-empty">
      <h1 class="item-title"><img class="page-logo" src="/rbdb-logo.png" alt="" width="480" height="772" /><span>{{ label }}</span></h1>
      <p class="status">
        Nothing open. Pick one from the side nav (hover the left edge › Card Groups), or
        <button type="button" class="link-button" @click="addNew">add a new {{ KINDS[kind] }}</button>.
      </p>
    </div>
    <GroupBuilder v-else :key="item.id" :lookup="lookup">
      <template #header><ItemHeader :kind="kind" :lookup="lookup" /></template>
    </GroupBuilder>
  </main>
</template>
