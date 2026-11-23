// Library stores: saved decks (/api/decks) and groups (/api/groups: combos and
// synergies). Each has
// a list, an open item, autosave after a short pause and a status for the "Saved"
// indicator. `editById` changes an item that may not be open (the Cards tab's +).
import { deckRowSummary, groupRowSummary, touchRow } from '../library/listOrder.js';
import { reactive, readonly, ref } from 'vue';
import { emptyDeck, withSections } from '../library/deck.js';
import { emptyGroup, withCards } from '../library/group.js';

const SAVE_DELAY_MS = 600;

/** The id of an item just made with "+ Add new": its page starts by renaming it. */
export const pendingRename = ref(null);

async function api(url, options = {}) {
  const res = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `${res.status} ${res.statusText}`);
  }
  return res.status === 204 ? null : res.json();
}

const storage = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch {
      // storage unavailable: just don't remember
    }
  },
};

/**
 * @param {string} kind     'decks' | 'groups' (the API path)
 * @param {object} options  { noun, empty(name), normalize(item), fields }
 */
function createCollection(kind, { noun, empty, normalize, fields, summary = () => ({}) }) {
  const url = `/api/${kind}`;
  const lastKey = `riftbound.last.${kind}`;
  const state = reactive({
    list: [], // [{ id, name, updatedAt, cardCount, ... }]
    item: null, // the open item
    status: 'idle', // idle | loading | saving | saved | error
    error: null,
    loaded: false,
  });
  const payload = (x) => Object.fromEntries(fields.map((f) => [f, x[f]]));
  const fail = (what, err) => {
    state.status = 'error';
    state.error = `Could not ${what}: ${err.message}`;
  };

  async function refreshList() {
    state.list = await api(url);
  }

  /** Load the list and reopen the last item (or the newest); safe to call again. */
  async function init() {
    if (state.loaded || state.status === 'loading') return;
    state.status = 'loading';
    state.error = null;
    try {
      await refreshList();
      const want = storage.get(lastKey);
      const id = state.list.some((x) => x.id === want) ? want : state.list[0]?.id;
      state.item = id ? normalize(await api(`${url}/${id}`)) : null;
      state.status = 'idle';
      state.loaded = true;
    } catch (err) {
      fail(`load ${kind}`, err);
    }
  }

  async function open(id) {
    await flush();
    try {
      state.item = normalize(await api(`${url}/${id}`));
      storage.set(lastKey, id);
      state.status = 'idle';
    } catch (err) {
      fail(`open the ${noun}`, err);
    }
  }

  /** Create (optionally with content) and open it. */
  async function create(name = `New ${noun}`, content = {}) {
    await flush();
    try {
      state.item = normalize(await api(url, { method: 'POST', body: JSON.stringify(payload({ ...empty(name), ...content, name })) }));
      storage.set(lastKey, state.item.id);
      state.status = 'saved';
      await refreshList();
      return state.item;
    } catch (err) {
      fail(`create the ${noun}`, err);
      return null;
    }
  }

  async function remove(id) {
    clearTimeout(saveTimer);
    saveTimer = 0;
    try {
      await api(`${url}/${id}`, { method: 'DELETE' });
      await refreshList();
      if (state.item?.id === id) {
        state.item = state.list[0] ? normalize(await api(`${url}/${state.list[0].id}`)) : null;
        storage.set(lastKey, state.item?.id);
      }
      state.status = 'idle';
    } catch (err) {
      fail(`delete the ${noun}`, err);
    }
  }

  // --- editing and autosave -------------------------------------------------------------
  let saveTimer = 0;
  let saving = null;

  // Newest saved first: a saved item moves to the top of the side nav straight away
  function listed(saved) {
    if (state.list.some((x) => x.id === saved.id)) state.list = touchRow(state.list, saved, summary);
  }

  async function save() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    const item = state.item;
    if (!item) return;
    state.status = 'saving';
    saving = api(`${url}/${item.id}`, { method: 'PUT', body: JSON.stringify(payload(item)) });
    try {
      const saved = await saving;
      if (state.item?.id === saved.id) state.item.updatedAt = saved.updatedAt;
      listed(saved);
      state.status = 'saved';
      state.error = null;
    } catch (err) {
      fail('save', err);
    } finally {
      saving = null;
    }
  }

  /** Save now if an edit is waiting (before switching items). */
  async function flush() {
    if (saveTimer) await save();
    else if (saving) await saving.catch(() => {});
  }

  /** Replace the open item's contents and autosave. */
  function update(next) {
    if (!state.item) return;
    Object.assign(state.item, payload(next));
    state.status = 'saving';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, SAVE_DELAY_MS);
  }

  function rename(name) {
    const trimmed = String(name ?? '').trim();
    if (trimmed && state.item) update({ ...state.item, name: trimmed });
  }

  /**
   * Change an item by id, open or not: `change(item)` returns { item } or { error }.
   * @returns {Promise<{ item?, error?, name? }>}
   */
  async function editById(id, change) {
    if (state.item?.id === id) {
      const r = change(state.item);
      if (r.item) update(r.item);
      return { ...r, name: state.item.name };
    }
    try {
      const current = normalize(await api(`${url}/${id}`));
      const r = change(current);
      if (r.item) listed(await api(`${url}/${id}`, { method: 'PUT', body: JSON.stringify(payload(r.item)) }));
      return { ...r, name: current.name };
    } catch (err) {
      return { error: `Could not update the ${noun}: ${err.message}` };
    }
  }

  if (typeof window !== 'undefined') window.addEventListener('beforeunload', () => saveTimer && save());

  return { state: readonly(state), init, refreshList, open, create, remove, update, rename, flush, editById };
}

export const deckStore = createCollection('decks', {
  noun: 'deck',
  empty: emptyDeck,
  normalize: withSections,
  fields: ['name', 'tags', 'legend', 'champion', 'battlefields', 'runes', 'main', 'sideboard'],
  summary: deckRowSummary,
});

export const groupStore = createCollection('groups', {
  noun: 'group',
  empty: emptyGroup,
  normalize: withCards,
  fields: ['name', 'type', 'cards'],
  summary: groupRowSummary,
});
