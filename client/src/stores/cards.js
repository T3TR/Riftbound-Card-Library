// Simple reactive store for the card database (no Pinia yet).
import { reactive, readonly } from 'vue';

const state = reactive({
  cards: [],
  meta: null,
  loading: false,
  syncing: false,
  error: null,
});

async function getJson(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || body.error || `${res.status} ${res.statusText}`);
  }
  return res.json();
}

async function loadCards() {
  state.loading = true;
  state.error = null;
  try {
    const [cards, meta] = await Promise.all([getJson('/api/cards'), getJson('/api/meta')]);
    state.cards = cards;
    state.meta = meta;
  } catch (err) {
    state.error = `Could not load cards: ${err.message}`;
  } finally {
    state.loading = false;
  }
}

async function syncNow() {
  state.syncing = true;
  state.error = null;
  try {
    await getJson('/api/sync', { method: 'POST' });
    await loadCards();
  } catch (err) {
    state.error = `Sync failed: ${err.message}`;
  } finally {
    state.syncing = false;
  }
}

export const cardStore = {
  state: readonly(state),
  loadCards,
  syncNow,
};
