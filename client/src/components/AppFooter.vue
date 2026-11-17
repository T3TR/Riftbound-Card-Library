<script setup>
// Footer: card data status (printings, last sync, offline note, Sync now), the
// PokéWallet credit (required by its terms when prices are shown) and the Riot credit.
import { computed } from 'vue';

const props = defineProps({
  cardCount: { type: Number, default: 0 },
  syncedAt: { type: String, default: null },
  syncing: { type: Boolean, default: false },
  meta: { type: Object, default: null }, // /api/meta: source, sourceOrigin, sourceFetchedAt
});
defineEmits(['sync']);

const syncedLabel = computed(() => (props.syncedAt ? new Date(props.syncedAt).toLocaleString() : 'never'));
// Shown when the last sync couldn't reach the source and used a saved copy instead.
const offlineNote = computed(() => {
  const m = props.meta;
  if (!m?.sourceOrigin || m.sourceOrigin === 'live') return null;
  const when = m.sourceFetchedAt ? new Date(m.sourceFetchedAt).toLocaleDateString() : 'an earlier date';
  return `Offline copy from ${when}`;
});
</script>

<template>
  <footer class="app-footer">
    <div class="container footer-inner">
      <div class="footer-status">
        <span>{{ cardCount.toLocaleString() }} printings</span>
        <span :title="meta?.source ? `Source: ${meta.source}` : undefined">Last synced: {{ syncedLabel }}</span>
        <span v-if="offlineNote" class="offline-note" :title="`Using the ${meta.sourceOrigin}`">{{ offlineNote }}</span>
        <button type="button" class="sync-button" :disabled="syncing" @click="$emit('sync')">
          {{ syncing ? 'Syncing…' : 'Sync now' }}
        </button>
      </div>
      <p v-if="meta?.prices?.enabled" class="footer-credit">
        Card prices: Data by <a href="https://pokewallet.io" target="_blank" rel="noopener noreferrer">PokéWallet</a>
        (TCGplayer and Cardmarket).
      </p>
      <p class="footer-credit">
        Riftbound Card Library was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot
        Games. Riot Games does not endorse or sponsor this project.
      </p>
    </div>
  </footer>
</template>
