<script setup>
// Footer: card data status (printings, last sync, offline note, Sync now), the price credits
// (OpenRift, and PokéWallet: its terms require the credit when its prices are shown) and the Riot credit.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

const props = defineProps({
  cardCount: { type: Number, default: 0 },
  syncedAt: { type: String, default: null },
  syncing: { type: Boolean, default: false },
  meta: { type: Object, default: null }, // /api/meta: source, sourceOrigin, sourceFetchedAt
});
defineEmits(['sync']);

// "Next refresh in N min" (the server refreshes cards and prices on a schedule).
const now = ref(Date.now());
let clock = 0;
onMounted(() => (clock = setInterval(() => (now.value = Date.now()), 20 * 1000)));
onBeforeUnmount(() => clearInterval(clock));
const nextRefreshLabel = computed(() => {
  const at = Date.parse(props.meta?.nextRefreshAt ?? '');
  if (!Number.isFinite(at)) return null;
  const min = Math.ceil((at - now.value) / 60000);
  return min <= 1 ? 'Next refresh in under a minute' : `Next refresh in ${min} min`;
});

// Where prices come from: OpenRift first, PokéWallet for what OpenRift lacks (older servers: PokéWallet only)
const priceSources = computed(() => {
  const p = props.meta?.prices;
  if (Array.isArray(p?.sources) && p.sources.length) return p.sources;
  return [{ name: 'PokéWallet', url: 'https://pokewallet.io' }];
});
const pricesUpdated = computed(() => {
  const at = props.meta?.prices?.fetchedAt;
  return at ? new Date(at).toLocaleString() : null;
});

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
        <span v-if="nextRefreshLabel" :title="`Cards${meta?.prices?.enabled ? ' and prices' : ''} refresh every ${meta.refreshIntervalMinutes} minutes`">{{ nextRefreshLabel }}</span>
        <span v-if="offlineNote" class="offline-note" :title="`Using the ${meta.sourceOrigin}`">{{ offlineNote }}</span>
        <button type="button" class="sync-button" :disabled="syncing" @click="$emit('sync')">
          {{ syncing ? 'Syncing…' : 'Sync now' }}
        </button>
      </div>
      <p v-if="meta?.prices?.enabled" class="footer-credit">
        Card prices (TCGplayer and Cardmarket): Data by
        <template v-for="(s, i) in priceSources" :key="s.name"><template v-if="i > 0"> and </template><a :href="s.url" target="_blank" rel="noopener noreferrer">{{ s.name }}</a></template><template v-if="pricesUpdated">, updated {{ pricesUpdated }}</template>.
      </p>
      <p v-if="meta?.tournaments?.enabled" class="footer-credit">
        Tournament data by
        <template v-if="meta.tournaments.topdeck !== false"><a href="https://topdeck.gg" target="_blank" rel="noopener noreferrer">TopDeck.gg</a><template v-if="meta.tournaments.uvs"> and </template></template>
        <a v-if="meta.tournaments.uvs" href="https://locator.riftbound.uvsgames.com" target="_blank" rel="noopener noreferrer">UVS Games</a>.
        <template v-if="meta.tournaments.openriftEvents">More events, and decklists for UVS events, from <a href="https://openrift.app/meta" target="_blank" rel="noopener noreferrer">OpenRift</a>.</template>
        <template v-else-if="meta.tournaments.openriftDecks">Decklists for UVS events from <a href="https://openrift.app/meta" target="_blank" rel="noopener noreferrer">OpenRift</a>.</template>
        Chinese card images from <a href="https://openrift.app" target="_blank" rel="noopener noreferrer">OpenRift</a>.
      </p>
      <p class="footer-credit">
        Keyword styles and meanings adapted from the
        <a href="https://wiki.leagueoflegends.com/en-us/Riftbound:Keywords" target="_blank" rel="noopener noreferrer">League of Legends Wiki</a>
        (<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener noreferrer">CC BY-SA</a>).
      </p>
      <p class="footer-credit">
        RBDB was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot
        Games. Riot Games does not endorse or sponsor this project.
      </p>
    </div>
  </footer>
</template>
