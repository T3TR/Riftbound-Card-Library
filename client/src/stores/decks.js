// Deck store: the saved deck list and the open deck, saved to /api/decks.
// Edits autosave after a short pause; `status` drives the "Saved" indicator.
import { reactive, readonly } from 'vue';
import { emptyDeck } from '../decks/rules.js';

const LAST_DECK_KEY = 'riftbound.lastDeck';
const SAVE_DELAY_MS = 600;

const state = reactive({
  list: [], // [{ id, name, legend, updatedAt, cardCount }]
  deck: null, // { id, name, legend, champion, battlefields, main, sideboard }
  status: 'idle', // idle | loading | saving | saved | error
  error: null,
});

async function api(url, options = {}) {
  const res = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `${res.status} ${res.statusText}`);
  }
  return res.status === 204 ? null : res.json();
}

const remember = (id) => {
  try {
    if (id) localStorage.setItem(LAST_DECK_KEY, id);
    else localStorage.removeItem(LAST_DECK_KEY);
  } catch {
    // storage unavailable: just don't remember
  }
};
const lastDeckId = () => {
  try {
    return localStorage.getItem(LAST_DECK_KEY);
  } catch {
    return null;
  }
};

const payload = ({ name, legend, champion, battlefields, main, sideboard }) => ({ name, legend, champion, battlefields, main, sideboard });

async function refreshList() {
  state.list = await api('/api/decks');
}

/** Load the list and reopen the last deck (or the newest). */
async function init() {
  if (state.status === 'loading') return;
  state.status = 'loading';
  state.error = null;
  try {
    await refreshList();
    const want = lastDeckId();
    const id = state.list.some((d) => d.id === want) ? want : state.list[0]?.id;
    state.deck = id ? await api(`/api/decks/${id}`) : null;
    state.status = 'idle';
  } catch (err) {
    state.status = 'error';
    state.error = `Could not load decks: ${err.message}`;
  }
}

async function open(id) {
  await flush();
  try {
    state.deck = await api(`/api/decks/${id}`);
    remember(id);
    state.status = 'idle';
  } catch (err) {
    state.status = 'error';
    state.error = `Could not open the deck: ${err.message}`;
  }
}

async function create(name = 'New deck') {
  await flush();
  try {
    state.deck = await api('/api/decks', { method: 'POST', body: JSON.stringify(emptyDeck(name)) });
    remember(state.deck.id);
    state.status = 'saved';
    await refreshList();
  } catch (err) {
    state.status = 'error';
    state.error = `Could not create the deck: ${err.message}`;
  }
}

async function remove(id) {
  clearTimeout(saveTimer);
  try {
    await api(`/api/decks/${id}`, { method: 'DELETE' });
    await refreshList();
    if (state.deck?.id === id) {
      state.deck = state.list[0] ? await api(`/api/decks/${state.list[0].id}`) : null;
      remember(state.deck?.id);
    }
    state.status = 'idle';
  } catch (err) {
    state.status = 'error';
    state.error = `Could not delete the deck: ${err.message}`;
  }
}

// --- editing and autosave ----------------------------------------------------------------

let saveTimer = 0;
let saving = null;

async function save() {
  clearTimeout(saveTimer);
  const deck = state.deck;
  if (!deck) return;
  state.status = 'saving';
  saving = api(`/api/decks/${deck.id}`, { method: 'PUT', body: JSON.stringify(payload(deck)) });
  try {
    const saved = await saving;
    if (state.deck?.id === saved.id) state.deck.updatedAt = saved.updatedAt;
    const row = state.list.find((d) => d.id === saved.id);
    if (row) Object.assign(row, { name: saved.name, legend: saved.legend, updatedAt: saved.updatedAt });
    state.status = 'saved';
    state.error = null;
  } catch (err) {
    state.status = 'error';
    state.error = `Not saved: ${err.message}`;
  } finally {
    saving = null;
  }
}

/** Save now if an edit is waiting (before switching decks). */
async function flush() {
  if (saveTimer) await save();
  else if (saving) await saving.catch(() => {});
}

/** Replace the open deck's contents (an edit from the deck rules) and autosave. */
function update(next) {
  if (!state.deck) return;
  Object.assign(state.deck, payload(next));
  state.status = 'saving';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = 0;
    save();
  }, SAVE_DELAY_MS);
}

function rename(name) {
  const trimmed = String(name ?? '').trim();
  if (!trimmed || !state.deck) return;
  update({ ...state.deck, name: trimmed });
}

if (typeof window !== 'undefined') window.addEventListener('beforeunload', () => saveTimer && save());

export const deckStore = { state: readonly(state), init, open, create, remove, update, rename, flush };
