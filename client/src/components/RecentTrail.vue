<script setup>
// The recent-pages trail over a page's title: the last 4 places visited, oldest first, the
// current page last (not a link). Earlier entries are links back. Labels come from the decks'
// and groups' current names, so a rename shows straight away.
import { computed } from 'vue';
import { recentTrail } from '../stores/recent.js';
import { placeHref, placeLabel } from '../nav/recent.js';
import { deckStore, groupStore } from '../stores/library.js';

const nameOf = (kind, id) => {
  const store = kind === 'decks' ? deckStore : groupStore;
  if (store.state.item?.id === id) return store.state.item.name;
  return store.state.list.find((r) => r.id === id)?.name ?? null;
};
const entries = computed(() => recentTrail.value.map((p) => ({ href: placeHref(p), label: placeLabel(p, nameOf) })));
</script>

<template>
  <nav v-if="entries.length > 1" class="recent-trail" aria-label="Recently visited">
    <template v-for="(e, i) in entries" :key="e.href">
      <span v-if="i" class="recent-sep" aria-hidden="true">/</span>
      <a v-if="i < entries.length - 1" :href="e.href">{{ e.label }}</a>
      <span v-else aria-current="page">{{ e.label }}</span>
    </template>
  </nav>
</template>
