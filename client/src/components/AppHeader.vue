<script setup>
import { computed } from 'vue';
import { tabHref } from '../tabs/router.js';

const props = defineProps({
  tabs: { type: Array, default: () => [] }, // entries from src/tabs/index.js
  activeTabId: { type: String, default: null },
  cardCount: { type: Number, default: 0 },
  syncedAt: { type: String, default: null },
  syncing: { type: Boolean, default: false },
  meta: { type: Object, default: null }, // /api/meta: source, sourceOrigin, sourceFetchedAt
});
defineEmits(['sync']);

const syncedLabel = computed(() =>
  props.syncedAt ? new Date(props.syncedAt).toLocaleString() : 'never',
);
// Shown when the last sync couldn't reach the source and used a saved copy instead.
const offlineNote = computed(() => {
  const m = props.meta;
  if (!m?.sourceOrigin || m.sourceOrigin === 'live') return null;
  const when = m.sourceFetchedAt ? new Date(m.sourceFetchedAt).toLocaleDateString() : 'an earlier date';
  return `Offline copy from ${when}`;
});
</script>

<template>
  <header class="app-header">
    <div class="container header-inner">
      <h1>Riftbound Card Library</h1>
      <div class="header-meta">
        <span>{{ cardCount.toLocaleString() }} printings</span>
        <span :title="meta?.source ? `Source: ${meta.source}` : undefined">Last synced: {{ syncedLabel }}</span>
        <span v-if="offlineNote" class="offline-note" :title="`Using the ${meta.sourceOrigin}`">{{ offlineNote }}</span>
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
