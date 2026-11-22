// Collection store: the one collection, from /api/collection, saved a moment after
// each change (status drives the "Saved" note). Adding from the Cards gallery goes
// through `add`, which waits for the collection to load first.
import { reactive, readonly, watch } from 'vue';
import { addToCollection, emptyCollection, migrateFoilOnly, withDefaults } from '../library/collection.js';
import { cardStore } from './cards.js';

// Rare-and-above printings only exist as foil: their entries are made foil on load and on
// every save (needs the card data, so it also runs when the cards arrive).
function foilFix(data) {
  const lookup = cardStore.lookup?.value;
  if (!lookup?.size) return { data, migrated: 0 };
  const r = migrateFoilOnly(data, lookup);
  return { data: r.collection, migrated: r.migrated };
}

const SAVE_DELAY_MS = 600;

const state = reactive({
  data: emptyCollection(),
  status: 'idle', // idle | loading | saving | saved | error
  error: null,
  loaded: false,
});

let loading = null;
let saveTimer = 0;
let saving = null;

async function api(options = {}) {
  const res = await fetch('/api/collection', { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `${res.status} ${res.statusText}`);
  }
  return res.json();
}

/** Load once (safe to call again). */
function init() {
  if (state.loaded) return Promise.resolve();
  loading ??= (async () => {
    state.status = 'loading';
    try {
      const fixed = foilFix(withDefaults(await api()));
      state.data = fixed.data;
      state.loaded = true;
      state.status = 'idle';
      if (fixed.migrated) save(); // saved collections from before the foil rule
    } catch (err) {
      state.status = 'error';
      state.error = `Could not load your collection: ${err.message}`;
    } finally {
      loading = null;
    }
  })();
  return loading;
}

async function save() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  state.status = 'saving';
  const { entries, pets, prefs } = state.data;
  saving = api({ method: 'PUT', body: JSON.stringify({ entries, pets, prefs }) });
  try {
    await saving;
    state.status = 'saved';
    state.error = null;
  } catch (err) {
    state.status = 'error';
    state.error = `Not saved: ${err.message}`;
  } finally {
    saving = null;
  }
}

/** Replace the collection (a change from the rules in library/collection.js) and autosave. */
function update(next) {
  state.data = foilFix(withDefaults(next)).data;
  state.status = 'saving';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, SAVE_DELAY_MS);
}

/** Add copies of a printing, normal or foil (from the Cards gallery's + or the collection's Add mode). */
async function add(id, qty = 1, { foil = false } = {}) {
  await init();
  if (!state.loaded) return { error: state.error ?? 'Your collection could not be loaded' };
  update(addToCollection(state.data, id, qty, new Date(), foil));
  return { qty: state.data.entries.filter((e) => e.id === id).reduce((n, e) => n + e.qty, 0) };
}

if (typeof window !== 'undefined') window.addEventListener('beforeunload', () => saveTimer && save());

export const collectionStore = { state: readonly(state), init, update, add };

// Cards loaded after the collection: apply the foil rule then
if (typeof window !== 'undefined') {
  watch(
    () => cardStore.lookup?.value?.size,
    (size) => {
      if (!size || !state.loaded) return;
      const fixed = foilFix(state.data);
      if (fixed.migrated) {
        state.data = fixed.data;
        save();
      }
    },
  );
}
