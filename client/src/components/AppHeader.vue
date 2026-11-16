<script setup>
import { computed } from 'vue';

const props = defineProps({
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
  </header>
</template>
