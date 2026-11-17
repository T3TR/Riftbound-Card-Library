<script setup>
// Header: the title and the tab bar. Card data status and Sync now live in the footer.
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
    </div>
    <nav v-if="tabs.length" class="container header-tabs" aria-label="Sections">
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
  </header>
</template>
