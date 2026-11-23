// Tournament data, loaded once and shared by the Tournaments page and the Meta Breakdown
// (both stay alive between page switches). The app prefetches it when the browser is idle
// after the first paint, so opening either page doesn't wait for the download.
//
//   list   GET /api/tournaments: { enabled, fetchedAt, refreshing, tournaments } (each top 8)
//   decks  GET /api/tournaments/decklists: { decks } (every player with a known legend, and the
//          decklist when published, ~9 MB of JSON)
//
// Both are kept in shallowRefs and frozen: they're read-only data, so Vue never makes the
// thousands of rows reactive.
import { markRaw, shallowRef } from 'vue';

const getJson = (url) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status} ${r.statusText}`))));

const list = shallowRef(null); // the last /api/tournaments body
const decks = shallowRef(null); // the last /api/tournaments/decklists rows
let listLoad = null;
let decksLoad = null;

/** The tournament list; `force` fetches it again (a refresh is running or just ended). */
function loadList({ force = false } = {}) {
  if (listLoad && !force) return listLoad;
  const wasRefreshing = list.value?.refreshing;
  listLoad = getJson('/api/tournaments').then(
    (body) => {
      list.value = markRaw(body);
      // A refresh just finished: the decklists changed too
      if (wasRefreshing && !body.refreshing) invalidateDecks();
      return body;
    },
    (err) => {
      listLoad = null; // try again next time
      throw err;
    },
  );
  return listLoad;
}

/** Every published decklist (the Meta Breakdown); fetched once. */
function loadDecks() {
  if (decksLoad) return decksLoad;
  decksLoad = getJson('/api/tournaments/decklists').then(
    (body) => {
      decks.value = markRaw(body.decks ?? []);
      return decks.value;
    },
    (err) => {
      decksLoad = null;
      throw err;
    },
  );
  return decksLoad;
}

function invalidateDecks() {
  decksLoad = null;
  decks.value = null;
  if (typeof window !== 'undefined') loadDecks().catch(() => {});
}

/** Load both in the background (ignoring errors: the pages report them when opened). */
function prefetch() {
  loadList().catch(() => {});
  loadDecks().catch(() => {});
}

export const tournamentStore = { list, decks, loadList, loadDecks, prefetch, invalidateDecks };
