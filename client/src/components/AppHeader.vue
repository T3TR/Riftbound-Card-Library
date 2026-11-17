<script setup>
import { computed } from 'vue';
import { tabHref } from '../tabs/router.js';

const props = defineProps({
  tabs: { type: Array, default: () => [] }, // entries from src/tabs/index.js
  activeTabId: { type: String, default: null },
  cardCount: { type: Number, default: 0 },
  syncedAt: { type: String, default: null },
  syncing: { type: Boolean, default: false },
});
defineEmits(['sync']);

const syncedLabel = computed(() =>
  props.syncedAt ? new Date(props.syncedAt).toLocaleString() : 'never',
);
</script>

<template>
  <header class="app-header">
    <div class="container header-inner">
      <h1>Riftbound Card Library</h1>
      <div class="header-meta">
        <span>{{ cardCount.toLocaleString() }} cards</span>
        <span>Last synced: {{ syncedLabel }}</span>
        <button type="button" :disabled="syncing" @click="$emit('sync')">
          {{ syncing ? 'Syncing…' : 'Sync now' }}
        </button>
      </div>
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
