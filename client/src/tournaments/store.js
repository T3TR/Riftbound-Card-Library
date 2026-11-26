// Tournament data, shared by the Tournaments page and the Meta Breakdown (both stay alive
// between page switches), fetched per time range so a page never downloads more than it shows.
// The app prefetches the default range's list when the browser is idle after the first paint,
// and the Meta Breakdown's data for every range a little later (breakdownCache.js).
//
//   list   GET /api/tournaments?range&nodecks&q&offset: { enabled, fetchedAt, refreshing,
//          total, offset, limit, tournaments } (each with its top 8; a page of rows, newest first)
//   meta   GET /api/tournaments/meta?range: { enabled, tournaments } (dates, top cut and the
//          top-cut places' legends: what the Meta Breakdown counts)
//   decks  GET /api/tournaments/decklists?range: { decks } (every player with a known legend, and
//          the decklist when published)
//
// Each response is kept per request (marked raw: read-only data, so Vue never makes the
// thousands of rows reactive) until a refresh ends.
import { markRaw } from 'vue';
import { DEFAULT_RANGE, rangeOf } from './tournaments.js';

const getJson = (url) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status} ${r.statusText}`))));

const loads = new Map(); // url -> Promise of the body
let wasRefreshing = false;

/** The /api/tournaments URL for a request. */
export function listUrl({ range = DEFAULT_RANGE, withoutDecks = false, query = '', offset = 0 } = {}) {
  const p = new URLSearchParams({ range: rangeOf(range) });
  if (withoutDecks) p.set('nodecks', '1');
  if (query.trim()) p.set('q', query.trim());
  if (offset) p.set('offset', String(offset));
  return `/api/tournaments?${p}`;
}

function load(url, { force = false } = {}) {
  if (loads.has(url) && !force) return loads.get(url);
  const p = getJson(url).then(
    (body) => markRaw(body),
    (err) => {
      loads.delete(url); // try again next time
      throw err;
    },
  );
  loads.set(url, p);
  return p;
}

/** One page of the tournament list; `force` fetches it again (a refresh is running or just ended). */
async function loadList(params = {}, { force = false } = {}) {
  const url = listUrl(params);
  const body = await load(url, { force });
  // A refresh just finished: everything else may have changed too
  if (wasRefreshing && !body.refreshing) for (const u of [...loads.keys()]) if (u !== url) loads.delete(u);
  wasRefreshing = Boolean(body.refreshing);
  return body;
}

/** The Meta Breakdown's tournaments (top-cut legends) for a range. */
const loadMeta = (range = DEFAULT_RANGE) => load(`/api/tournaments/meta?range=${rangeOf(range)}`);

/** Every player with a known legend in a range, with the decklist when published (the Meta Breakdown). */
const loadDecks = (range = DEFAULT_RANGE) => load(`/api/tournaments/decklists?range=${rangeOf(range)}`).then((body) => body.decks ?? []);

/** Load the default range's list in the background (ignoring errors: the page reports them when opened). */
function prefetch() {
  loadList().catch(() => {});
}

/** Forget every loaded response (an event was added or removed). */
const invalidate = () => loads.clear();

export const tournamentStore = { loadList, loadMeta, loadDecks, prefetch, invalidate };
