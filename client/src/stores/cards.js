// Card store (no Pinia yet). Cards are normalized once on load (see filters/normalize.js)
// and marked raw: Vue doesn't need to track 1451 deeply nested objects.
import { computed, markRaw, reactive, readonly, shallowRef } from 'vue';
import { buildPrintingGroups, buildSetOrder, normalizeCard } from '../filters/normalize.js';

const state = reactive({
  meta: null,
  loading: false,
  syncing: false,
  error: null,
});

// Large, immutable data lives in shallow refs.
const cards = shallowRef([]);
const ctx = shallowRef({ cards: [], indexes: {}, sets: [], setOrder: new Map() });
const printingGroups = shallowRef(new Map());
const lookup = computed(() => new Map(cards.value.map((c) => [c.id, c]))); // id -> card

async function getJson(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || body.error || `${res.status} ${res.statusText}`);
  }
  return res.json();
}

/** Load everything. `quiet`: a background reload that keeps the current grid on screen. */
async function loadCards({ quiet = false } = {}) {
  if (!quiet) state.loading = true;
  state.error = null;
  try {
    const [rawCards, meta, indexes, sets] = await Promise.all([
      getJson('/api/cards'),
      getJson('/api/meta'),
      getJson('/api/indexes').catch(() => ({})),
      getJson('/api/sets').catch(() => []),
    ]);
    const setOrder = buildSetOrder(sets);
    const normalized = rawCards.map((c) => markRaw(normalizeCard(c, { setOrder })));
    printingGroups.value = buildPrintingGroups(normalized);
    cards.value = markRaw(normalized);
    ctx.value = markRaw({ cards: normalized, indexes, sets, setOrder });
    state.meta = meta;
  } catch (err) {
    state.error = `Could not load cards: ${err.message}`;
  } finally {
    state.loading = false;
  }
}

/**
 * Background check (the server refreshes cards and prices on a schedule): reload
 * the data when it changed, else just take the new meta (e.g. the next refresh time).
 */
async function checkForUpdates() {
  if (state.loading || state.syncing || document.hidden) return;
  try {
    const meta = await getJson('/api/meta');
    if (state.meta && meta.dataVersion !== state.meta.dataVersion) await loadCards({ quiet: true });
    else state.meta = meta;
  } catch {
    // offline or server restarting: try again next time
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

/** Every printing of the given card, best first. */
function printingsOf(card) {
  return printingGroups.value.get(card._n.printingKey) ?? [card];
}

export const cardStore = {
  state: readonly(state),
  cards,
  ctx,
  loadCards,
  checkForUpdates,
  syncNow,
  printingsOf,
  lookup,
};
