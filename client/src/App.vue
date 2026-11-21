<script setup>
import HoverPreview from './components/HoverPreview.vue';
import { onBeforeUnmount, onMounted } from 'vue';
import { cardStore } from './stores/cards.js';
import { tournamentStore } from './tournaments/store.js';
import { glyphStore } from './stores/glyphs.js';
import { router } from './tabs/router.js';
import SideNav from './components/SideNav.vue';
import AppFooter from './components/AppFooter.vue';
import ScrollButtons from './components/ScrollButtons.vue';

const { state, cards } = cardStore;
const { activeTab } = router;

// Card data is app-wide (the footer shows its count), so it loads once here
// rather than in a tab.
// The server refreshes cards and prices on a schedule; an open page checks every
// few minutes (and when it becomes visible again) and reloads only if they changed.
const UPDATE_CHECK_MS = 3 * 60 * 1000;
let updateTimer = 0;
const onVisible = () => !document.hidden && cardStore.checkForUpdates();
// After the first paint, when the browser is idle: the tournament data and the Meta pages'
// code, so opening Tournaments or the Meta Breakdown doesn't wait for them
const whenIdle = (fn) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 1500));
onMounted(() => {
  cardStore.loadCards();
  whenIdle(() => {
    tournamentStore.prefetch();
    import('./views/TournamentsView.vue');
    import('./views/BreakdownView.vue');
  });
  glyphStore.loadGlyphs();
  updateTimer = setInterval(cardStore.checkForUpdates, UPDATE_CHECK_MS);
  document.addEventListener('visibilitychange', onVisible);
});
onBeforeUnmount(() => {
  clearInterval(updateTimer);
  document.removeEventListener('visibilitychange', onVisible);
});
</script>

<template>
  <!-- No header: a side nav on the left edge (Card Gallery, Decks, Card Groups, Collection, Tournaments, Meta Breakdown); each page has its own top bar. -->
  <SideNav />

  <!-- KeepAlive keeps each tab's state (filters, scroll, open card) when switching tabs. -->
  <KeepAlive>
    <component :is="activeTab.component" :key="activeTab.id" />
  </KeepAlive>

  <ScrollButtons />

  <AppFooter
    :card-count="cards.length"
    :synced-at="state.meta?.syncedAt"
    :meta="state.meta"
    :syncing="state.syncing"
    @sync="cardStore.syncNow"
  />
  <HoverPreview />
</template>
