// Serving the tournaments of both sources by time range, without holding every standing in
// memory: TopDeck's cache is small and read whole; UVS's is read a month at a time from its
// summaries (data/uvs/<month>.list.json, .meta.json and .search.json, see sources/uvsStore.js).
//
//   list({ range, nodecks, q, offset, limit })  the Tournaments page: newest first, a page at a time
//   meta({ range })                             the Meta Breakdown: top-cut legends per tournament
//   decklists({ range })                        the Meta Breakdown: every player with a known legend
//                                               (both sources; card lists only TopDeck's)
//   standings(tid), decks(tid)                  one tournament
//
// Ranges are the page's: '1m' (31 days), '6m' (183 days), 'all'. A UVS event TopDeck also has
// is left out (isDuplicate), here as well as when the summaries were written.

import { stat } from 'node:fs/promises';
import path from 'node:path';
import { deckRows, listRows, loadTournaments, metaDecks, standingRows } from './sources/topdeck.js';
import { LEGACY_FILE, UVS_DIR, duplicateCheck, endOf, metaRow, monthOf, plain, readMonth, readMonthList, readMonthMeta, readMonthPlayers, readMonthSearch, readUvsIndex, searchText } from './sources/uvsStore.js';

const DAY = 86400;
export const RANGE_DAYS = { '1m': 31, '6m': 183, all: null };
export const PAGE_LIMIT = 500;
const MAX_LIMIT = 2000;
const KEEP_MONTHS = 3; // UVS months of list and meta rows kept in memory (a month at full scale is ~15k rows)

// Tournaments kept in the per-month store (data/uvs/): UVS's, OpenRift's own events ('or-…') and
// events added from a Play Riftbound link ('prb-…')
const inStore = (tid) => /^(uvs|or|prb)-/.test(String(tid));
export const rangeOf = (r) => (r in RANGE_DAYS ? r : '1m');
/** The earliest end date (unix seconds) a range includes. */
export function sinceOf(range, nowSec) {
  const days = RANGE_DAYS[rangeOf(range)];
  return days == null ? -Infinity : nowSec - days * DAY;
}
const monthEnd = (m) => Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 1) / 1000; // the next month's first second
const monthStart = (m) => Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1) / 1000;
const topCutOf = (t) => (t.topCut > 0 ? Math.min(t.topCut, 8) : 8);
const hasDecklists = (t) => (t.top ?? []).slice(0, topCutOf(t)).some((s) => s.hasDeck);
const newest = (a, b) => endOf(b) - endOf(a) || (a.tid < b.tid ? -1 : a.tid > b.tid ? 1 : 0);

/**
 * Whether a list row matches a search: every word in its name, place or top-8 legends. (The
 * page also matches other names for countries when it has every row; this is for paged lists.)
 */
export function matches(t, q) {
  const words = plain(q).split(' ').filter(Boolean);
  if (!words.length) return true;
  const hay = t.h ?? searchText(t);
  return words.every((w) => hay.includes(w));
}

/**
 * A service over both sources. `topdeckOn` / `uvsOn` say which are enabled; `loadTopdeck` and
 * `uvsDir` are for tests.
 */
export function createTournamentService({ topdeckOn = true, uvsOn = true, loadTopdeck = loadTournaments, uvsDir = UVS_DIR, legacyFile = LEGACY_FILE } = {}) {
  let td = null; // { cache, rows, byMonth: Map(month -> rows), dup: (uvsRow) => boolean, fetchedAt }
  let uvsIndex = null;
  let indexStamp = null;
  const monthLists = new Map(); // month -> list rows (deduped), most recently used last
  const monthMetas = new Map();
  const monthSearches = new Map();
  const monthPlayers = new Map();
  let lastMonth = null; // { m, data }: the full month the last standings came from

  function invalidate() {
    td = null;
    uvsIndex = null;
    indexStamp = null;
    monthLists.clear();
    monthMetas.clear();
    monthSearches.clear();
    monthPlayers.clear();
    lastMonth = null;
  }

  async function topdeck() {
    if (td) return td;
    const cache = topdeckOn ? await loadTopdeck().catch((err) => (console.error('Could not read TopDeck tournaments:', err.message), null)) : null;
    const rows = cache ? listRows(cache).map((r) => ({ ...r, source: 'topdeck' })) : [];
    const byMonth = new Map();
    for (const r of rows) {
      const m = monthOf(endOf(r)) ?? '0000-00';
      if (!byMonth.has(m)) byMonth.set(m, []);
      byMonth.get(m).push(r);
    }
    // A UVS row TopDeck also has is left out (the summaries were checked when written, but TopDeck may have added it since)
    td = { cache, rows, byMonth, dup: duplicateCheck(rows), fetchedAt: cache?.fetchedAt ?? null };
    return td;
  }

  // The UVS index, read again when a refresh (here or a manual one) has written it
  async function uvs() {
    if (!uvsOn) return null;
    const stamp = await stat(path.join(uvsDir, 'index.json')).then((s) => s.mtimeMs, () => null);
    if (uvsIndex && stamp === indexStamp) return uvsIndex;
    monthLists.clear();
    monthMetas.clear();
    monthSearches.clear();
    monthPlayers.clear();
    lastMonth = null;
    uvsIndex = await readUvsIndex(uvsDir, legacyFile).catch((err) => (console.error('Could not read UVS tournaments:', err.message), null));
    indexStamp = stamp ?? (await stat(path.join(uvsDir, 'index.json')).then((s) => s.mtimeMs, () => null));
    return uvsIndex;
  }

  async function cached(map, m, read, keep = KEEP_MONTHS) {
    if (map.has(m)) {
      const v = map.get(m);
      map.delete(m);
      map.set(m, v);
      return v;
    }
    const { dup } = await topdeck();
    const rows = (await read(m, uvsDir)).filter((r) => !dup(r));
    map.set(m, rows);
    while (map.size > keep) map.delete(map.keys().next().value);
    return rows;
  }
  const uvsList = (m) => cached(monthLists, m, readMonthList);
  const uvsMeta = (m) => cached(monthMetas, m, readMonthMeta);
  const uvsPlayers = (m) => cached(monthPlayers, m, readMonthPlayers);
  // Search rows are small (~150 bytes an event): every month's are kept once read
  const uvsSearch = (m) =>
    cached(monthSearches, m, async (month, dir) => (await readMonthSearch(month, dir)).map((r) => ({ ...r, startDate: r.s, endDate: r.e, name: r.n, players: r.p })), Infinity);

  /** Months (newest first) with rows that may be in the range. */
  async function monthsIn(since) {
    const { byMonth } = await topdeck();
    const index = await uvs();
    const all = new Set([...byMonth.keys(), ...Object.keys(index?.months ?? {})]);
    return [...all].filter((m) => monthEnd(m) > since).sort().reverse();
  }

  async function fetchedAt() {
    const index = await uvs();
    return [(await topdeck()).fetchedAt, index?.fetchedAt].filter(Boolean).sort().at(-1) ?? null;
  }

  /**
   * The Tournaments page's rows, newest first: { total, all, offset, limit, tournaments }. Without a
   * search, a month entirely in the range is counted from the index without being read.
   */
  async function list({ range = '1m', nodecks = false, q = '', offset = 0, limit = PAGE_LIMIT, nowSec = Date.now() / 1000 } = {}) {
    const since = sinceOf(range, nowSec);
    offset = Math.max(0, Math.floor(Number(offset) || 0));
    limit = Math.min(MAX_LIMIT, Math.max(1, Math.floor(Number(limit) || PAGE_LIMIT)));
    const { byMonth } = await topdeck();
    const index = await uvs();
    const keep = (t) => endOf(t) >= since && (nodecks || hasDecklists(t)) && matches(t, q);
    const out = [];
    let total = 0;
    for (const m of await monthsIn(since)) {
      const tdRows = (byMonth.get(m) ?? []).filter(keep);
      // UVS rows have decklists only where OpenRift had them: without nodecks, only those count
      const n = nodecks ? (index?.months?.[m]?.count ?? 0) : (index?.months?.[m]?.decks ?? 0);
      // A month wholly in the range is counted from the index, and read only for the rows asked
      // for. With a search, its small search rows are searched, and list rows read only for the page.
      const searching = Boolean(plain(q));
      const whole = monthStart(m) >= since && !searching;
      let hits = null; // the tids a search found in this month
      if (n && searching && nodecks) hits = new Set((await uvsSearch(m)).filter((r) => endOf(r) >= since && matches(r, q)).map((r) => r.tid));
      // (decklists only: the few months with any are read, so the count is exact)
      let uvsRows = n && ((!whole && !hits) || !nodecks) ? (await uvsList(m)).filter(keep) : null;
      let count = tdRows.length + (hits ? hits.size : uvsRows ? uvsRows.length : n);
      if (out.length < limit && total + count > offset) {
        if (n && !uvsRows) {
          uvsRows = (await uvsList(m)).filter((t) => (hits ? hits.has(t.tid) : keep(t)));
          count = tdRows.length + uvsRows.length;
        }
        const rows = [...tdRows, ...(uvsRows ?? [])].sort(newest);
        const from = Math.max(0, offset - total);
        out.push(...rows.slice(from, from + limit - out.length));
      }
      total += count;
    }
    const all = (await topdeck()).rows.length + Object.keys(index?.events ?? {}).length; // in any range: whether there are tournaments at all
    return { total, all, offset, limit, tournaments: out };
  }

  /** The Meta Breakdown's tournaments in the range: [{ tid, source, startDate, endDate, topCut, top: [{ standing, leader }] }]. */
  async function meta({ range = '1m', nowSec = Date.now() / 1000 } = {}) {
    const since = sinceOf(range, nowSec);
    const { byMonth } = await topdeck();
    const index = await uvs();
    const out = [];
    for (const m of await monthsIn(since)) {
      for (const r of byMonth.get(m) ?? []) if (endOf(r) >= since) out.push(metaRow(r) ?? { tid: r.tid, source: r.source, name: r.name, players: r.players, startDate: r.startDate, endDate: r.endDate, topCut: r.topCut, top: [] });
      if (index?.months?.[m]?.meta) for (const r of await uvsMeta(m)) if (endOf(r) >= since) out.push(r);
    }
    return out.sort(newest);
  }

  /**
   * Every player with a known legend in the range, from both sources: [{ tid, standing, leader,
   * top8, wins, losses, draws }], plus the card fields (cards, champion, battlefields, all) for
   * published decklists (TopDeck's, and OpenRift's for UVS events). The same tournaments as meta(), so the Meta
   * Breakdown's All legends counts the same top-8 places and wins as its Legends in the top 8.
   */
  async function decklists({ range = '1m', nowSec = Date.now() / 1000 } = {}) {
    const since = sinceOf(range, nowSec);
    const { cache } = await topdeck();
    const index = await uvs();
    const out = [];
    if (cache) {
      const inRange = new Set(Object.values(cache.tournaments ?? {}).filter((t) => endOf(t) >= since).map((t) => t.tid));
      for (const d of metaDecks(cache)) if (inRange.has(d.tid)) out.push(d);
    }
    for (const m of await monthsIn(since)) {
      if (!index?.months?.[m]) continue;
      for (const t of await uvsPlayers(m)) {
        if (endOf(t) < since) continue;
        const cut = topCutOf(t);
        for (const [standing, leader, wins, losses, draws, deck] of t.rows) out.push({ tid: t.tid, standing, leader, top8: standing <= cut, wins, losses, draws, ...(deck ?? {}) });
      }
    }
    return out;
  }

  async function uvsTournament(tid) {
    const index = await uvs();
    const m = index?.events?.[String(tid).replace(/^uvs-/, '')];
    if (!m) return null;
    // The last month read is kept: opening a few tournaments of the same weeks reads it once
    if (lastMonth?.m !== m) lastMonth = { m, data: await readMonth(m, uvsDir) };
    const t = lastMonth.data.tournaments[tid];
    return t ? { tournaments: { [tid]: t } } : null;
  }

  async function standings(tid) {
    if (inStore(tid)) {
      const one = await uvsTournament(tid);
      return one ? standingRows(one, tid) : null;
    }
    const { cache } = await topdeck();
    return cache ? standingRows(cache, tid) : null;
  }

  async function decks(tid) {
    if (inStore(tid)) {
      const one = await uvsTournament(tid);
      return one ? deckRows(one, tid) : null;
    }
    const { cache } = await topdeck();
    return cache ? deckRows(cache, tid) : null;
  }

  /** A key that changes whenever the data does (for the server's response caches). */
  async function version() {
    await uvs();
    await topdeck();
    return `${indexStamp ?? 0}:${td?.fetchedAt ?? ''}`;
  }

  return { list, meta, decklists, standings, decks, fetchedAt, invalidate, version };
}
