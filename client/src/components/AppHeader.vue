<script setup>
// Header: one compact sticky row, the title on the left and the tabs to its right, so
// the tabs stay reachable while scrolling. Card data status and Sync now are in the footer.
import { tabHref } from '../tabs/router.js';

defineProps({
  tabs: { type: Array, default: () => [] }, // entries from src/tabs/index.js
  activeTabId: { type: String, default: null },
});
</script>

<template>
  <header class="app-header">
    <div class="container header-inner">
      <h1>Riftbound Card Library</h1>
      <nav v-if="tabs.length" class="header-tabs" aria-label="Sections">
        <a
          v-for="tab in tabs"
          :key="tab.id"
          class="header-tab"
          :class="{ active: tab.id === activeTabId }"
          :href="tabHref(tab.id)"
          :aria-current="tab.id === activeTabId ? 'page' : undefined"
        >
          {{ tab.label }}
        </a>
      </nav>
    </div>
  </header>
</template>
