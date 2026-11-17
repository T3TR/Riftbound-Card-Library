<script setup>
import { onMounted } from 'vue';
import { cardStore } from './stores/cards.js';
import { glyphStore } from './stores/glyphs.js';
import { TABS } from './tabs/index.js';
import { router } from './tabs/router.js';
import AppHeader from './components/AppHeader.vue';
import AppFooter from './components/AppFooter.vue';
import ScrollButtons from './components/ScrollButtons.vue';

const { state, cards } = cardStore;
const { activeTab } = router;

// Card data is app-wide (the footer shows its count), so it loads once here
// rather than in a tab.
onMounted(() => {
  cardStore.loadCards();
  glyphStore.loadGlyphs();
});
</script>

<template>
  <AppHeader :tabs="TABS" :active-tab-id="activeTab.id" />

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
</template>
