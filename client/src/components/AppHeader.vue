<script setup>
import { computed } from 'vue';

const props = defineProps({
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
  </header>
</template>
