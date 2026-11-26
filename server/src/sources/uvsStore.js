// Where the UVS Games results live: one file per month instead of one big JSON (the full history
// is a quarter of a million events, about a gigabyte as one file).
//
//   data/uvs/index.json         sync state (windows, pending standings, events without any,
//                               events whose country was looked up again),
//                               event id -> month, and per month how many list rows it has
//   data/uvs/2026-11.json       that month's tournaments with every standing (by end date, UTC)
//   data/uvs/2026-11.list.json  its rows for the Tournaments page: top 8, no decklists, newest
//                               first, without the events TopDeck also has
//   data/uvs/2026-11.meta.json  its rows for the Meta Breakdown: the top-cut legends of events
//                               that have any
//   data/uvs/2026-11.search.json  a small row per event (dates, name, players, search text), so
//                               a search of every month needn't read the list rows
//   data/uvs/2026-11.players.json  every player with a known legend, a row per event (the Meta
//                               Breakdown's All legends: place, legend and record)
//
// Every file is written atomically (a .tmp, then renamed), months before the index, so the
// index never names a month that isn't on disk. Only the months a refresh touches are read or
// written, and at most a few are kept in memory. The old data/tournaments-uvs.json is moved in
// on first use (and kept as tournaments-uvs.json.migrated).

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDuplicate } from './uvs.js';
import { allCards, battlefieldsOf, championOf, playedCards } from './topdeck.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UVS_DIR = path.resolve(__dirname, '../../../data/uvs');
export const LEGACY_FILE = path.resolve(__dirname, '../../../data/tournaments-uvs.json');
const INDEX_VERSION = 1;
const TOP = 8;
const KEEP_MONTHS = 3; // months kept in memory at once (a refresh moves through them newest first)

/** 'YYYY-MM' (UTC) of a unix time, or null. */
export const monthOf = (sec) => (typeof sec === 'number' && Number.isFinite(sec) ? new Date(sec * 1000).toISOString().slice(0, 7) : null);
export const endOf = (t) => t.endDate ?? t.startDate ?? 0;
const topCutOf = (t) => (t.topCut > 0 ? Math.min(t.topCut, TOP) : TOP);

const withoutDeck = ({ decklist, deckObj, ...s }) => ({ ...s, hasDeck: Boolean(decklist || deckObj) });

/** A tournament's page-list row: its top 8 without decklists (the same as topdeck.js listRows). */
export const listRow = ({ standings, top, ...t }) => ({ ...t, top: (standings ?? top ?? []).slice(0, TOP).map(withoutDeck) });

/**
 * A tournament's Meta Breakdown row: dates, top cut and its top-cut places' legends, or null
 * when none of them has one (and it has no decklists: those count for the breakdown too).
 */
export function metaRow(t) {
  const standings = t.standings ?? t.top ?? [];
  const top = standings.slice(0, topCutOf(t)).map((s) => ({ standing: s.standing, leader: s.leader ?? null }));
  const hasDecks = standings.some((s) => s.decklist || s.deckObj || s.hasDeck);
  if (!hasDecks && !top.some((s) => s.leader)) return null;
  // name and players: for the duplicate check against TopDeck when served
  return { tid: t.tid, source: t.source, name: t.name, players: t.players ?? standings.length, startDate: t.startDate ?? null, endDate: t.endDate ?? null, topCut: t.topCut ?? 0, top };
}

/**
 * A tournament's players with a known legend, for the Meta Breakdown's All legends, or null when
 * none has one: { tid, name, players, startDate, endDate, topCut, rows: [[standing, leader, wins, losses, draws, deck?]] }
 * (deck: { champion, cards, battlefields, all } when the player's decklist is known).
 * (name and players: for the duplicate check against TopDeck when served.)
 */
export function playersRow(t) {
  const rows = (t.standings ?? []).filter((s) => s.leader).map((s) => {
    // A record that isn't known (a wins-only source): null, so it's never added into win rates
    const known = s.recordKnown !== false && s.wins != null;
    const row = [s.standing, s.leader, known ? Number(s.wins) || 0 : null, known ? Number(s.losses) || 0 : null, known ? Number(s.draws) || 0 : null];
    // A decklist (from OpenRift): the card fields the Meta Breakdown's card stats use, as TopDeck's
    const cards = s.deckObj ? playedCards(s) : {};
    if (Object.keys(cards).length) row.push({ champion: championOf(s), cards, battlefields: battlefieldsOf(s), all: allCards(s) });
    return row;
  });
  if (!rows.length) return null;
  return { tid: t.tid, name: t.name, players: t.players ?? t.standings.length, startDate: t.startDate ?? null, endDate: t.endDate ?? null, topCut: t.topCut ?? 0, rows };
}

const newest = (a, b) => endOf(b) - endOf(a) || (a.tid < b.tid ? -1 : a.tid > b.tid ? 1 : 0);

const emptyIndex = () => ({ version: INDEX_VERSION, fetchedAt: null, minPlayers: null, windows: {}, pending: {}, empty: {}, countryChecked: {}, events: {}, months: {} });

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw err;
  }
}
async function writeJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, JSON.stringify(value), 'utf8');
  await rename(`${file}.tmp`, file);
}

const DAY = 86400;
/** Text for comparing: lowercase, no accents, letters and digits only. */
export const plain = (s) => String(s ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** What a search looks through: the name, the place and the top-8 legends. */
export const searchText = (t) => plain([t.name, t.country, t.state, t.city, ...(t.standings ?? t.top ?? []).slice(0, TOP).map((s) => s.leader)].join(' | '));
/** A tournament's search row: { tid, s, e, n, p, h, ids? } (dates, name and players for the duplicate check; h: searchText; ids: where an OpenRift event came from, e.g. "playriftbound:<id>"). */
export const searchRow = (t) => ({ tid: t.tid, s: t.startDate ?? null, e: t.endDate ?? null, n: t.name, p: t.players ?? 0, h: searchText(t), ...(t.sourceIds?.length ? { ids: t.sourceIds } : {}) });

/**
 * A fast isDuplicate against many TopDeck rows: (row) => boolean. TopDeck rows are filed by day,
 * so each row is compared only with those within a day of it.
 */
export function duplicateCheck(topdeckRows = []) {
  const byDay = new Map();
  const file = (d, t) => {
    for (const k of [d - 1, d, d + 1]) {
      if (!byDay.has(k)) byDay.set(k, new Set());
      byDay.get(k).add(t);
    }
  };
  for (const t of topdeckRows) for (const d of [t.startDate, t.endDate]) if (typeof d === 'number') file(Math.floor(d / DAY), t);
  return (row) => {
    const near = new Set();
    for (const d of [row.startDate, row.endDate]) if (typeof d === 'number') for (const t of byDay.get(Math.floor(d / DAY)) ?? []) near.add(t);
    return near.size > 0 && isDuplicate(row, [...near]);
  };
}

/** The month summaries (list, meta, search and players rows) of a month's tournaments, without TopDeck's duplicates. */
export function summarise(tournaments, topdeckRows = []) {
  const dup = duplicateCheck(topdeckRows);
  const rows = Object.values(tournaments).filter((t) => t.standings?.length && !dup(t));
  rows.sort(newest);
  return { list: rows.map(listRow), meta: rows.map(metaRow).filter(Boolean), search: rows.map(searchRow), players: rows.map(playersRow).filter(Boolean) };
}

/**
 * Open the store in `dir` (moving `legacyFile` in when there's no index yet). `topdeckRows()`
 * gives TopDeck's tournaments for the summaries' duplicate check (called once, when first needed).
 */
export async function openUvsStore({ dir = UVS_DIR, legacyFile = LEGACY_FILE, topdeckRows = async () => [] } = {}) {
  const indexFile = path.join(dir, 'index.json');
  let index = await readJson(indexFile, null);
  const months = new Map(); // month -> { tournaments }, most recently used last
  const dirty = new Set();
  let td = null;
  const tdRows = async () => (td ??= await topdeckRows());

  const monthFile = (m, kind = '') => path.join(dir, `${m}${kind}.json`);

  async function month(m) {
    if (months.has(m)) {
      const v = months.get(m);
      months.delete(m);
      months.set(m, v);
      return v;
    }
    const v = await readJson(monthFile(m), { tournaments: {} });
    months.set(m, v);
    return v;
  }

  async function writeMonth(m) {
    const data = months.get(m);
    if (!data) return;
    // Duplicates are checked against TopDeck rows around the month's dates
    const rows = await tdRows();
    const { list, meta, search, players } = summarise(data.tournaments, rows);
    await writeJson(monthFile(m), data);
    await writeJson(monthFile(m, '.list'), list);
    await writeJson(monthFile(m, '.meta'), meta);
    await writeJson(monthFile(m, '.search'), search);
    await writeJson(monthFile(m, '.players'), players);
    const topCut = (t) => (t.topCut > 0 ? Math.min(t.topCut, TOP) : TOP);
    const decks = list.filter((t) => (t.top ?? []).slice(0, topCut(t)).some((s) => s.hasDeck)).length; // rows the page shows without "Show no decklist"
    index.months[m] = { count: list.length, decks, meta: meta.length, players: players.length, tournaments: Object.keys(data.tournaments).length, updatedAt: new Date().toISOString() };
    dirty.delete(m);
  }

  /** Write every changed month (and its summaries), then the index. */
  async function flush() {
    for (const m of [...dirty]) await writeMonth(m);
    await writeJson(indexFile, index);
    // Keep only the most recently used months in memory
    while (months.size > KEEP_MONTHS) {
      const oldest = months.keys().next().value;
      months.delete(oldest);
    }
  }

  /** Add or replace a tournament row; true when it's new. */
  async function put(row) {
    const m = monthOf(endOf(row)) ?? '0000-00';
    const id = String(row.uvsId ?? row.tid.replace(/^uvs-/, ''));
    const before = index.events[id];
    if (before && before !== m) {
      const old = await month(before);
      delete old.tournaments[row.tid];
      dirty.add(before);
    }
    const data = await month(m);
    data.tournaments[row.tid] = row;
    index.events[id] = m;
    dirty.add(m);
    // Don't hold many changed months in memory: write the ones not used lately
    if (dirty.size > KEEP_MONTHS) {
      for (const d of [...months.keys()]) {
        if (dirty.size <= KEEP_MONTHS) break;
        if (dirty.has(d) && d !== m) await writeMonth(d);
      }
      while (months.size > KEEP_MONTHS + 1) {
        const old = [...months.keys()].find((k) => !dirty.has(k) && k !== m);
        if (!old) break;
        months.delete(old);
      }
    }
    return !before;
  }

  /** Take a tournament out (its month is rewritten on the next flush); true when it was there. */
  async function remove(tid) {
    const id = String(tid).replace(/^uvs-/, '');
    const m = index.events[id];
    if (!m) return false;
    delete (await month(m)).tournaments[tid];
    delete index.events[id];
    dirty.add(m);
    return true;
  }

  /** A tournament by tid ('uvs-<id>'), or null. */
  async function get(tid) {
    const id = String(tid).replace(/^uvs-/, '');
    const m = index.events[id];
    if (!m) return null;
    return (await month(m)).tournaments[tid] ?? null;
  }

  if (!index) {
    index = emptyIndex();
    const legacy = await readJson(legacyFile, null);
    if (legacy) {
      for (const k of ['fetchedAt', 'minPlayers', 'windows', 'pending', 'empty', 'countryChecked']) if (legacy[k] != null) index[k] = legacy[k];
      for (const t of Object.values(legacy.tournaments ?? {})) await put(t);
      await flush();
      await rename(legacyFile, `${legacyFile}.migrated`);
    }
  }
  index.windows ??= {};
  index.pending ??= {};
  index.empty ??= {};
  index.countryChecked ??= {};
  index.events ??= {};
  index.months ??= {};

  return {
    get index() {
      return index;
    },
    has: (id) => Boolean(index.events[String(id)]),
    count: () => Object.keys(index.events).length,
    put,
    remove,
    get,
    flush,
  };
}

/** Read-only access for serving: the index and the month summaries (never the full months). */
export async function readUvsIndex(dir = UVS_DIR, legacyFile = LEGACY_FILE) {
  const index = await readJson(path.join(dir, 'index.json'), null);
  if (index) return index;
  // Not migrated yet (the first refresh does it; serving moves it in too, so it shows at once)
  const legacy = await readJson(legacyFile, null);
  if (!legacy) return emptyIndex();
  const store = await openUvsStore({ dir, legacyFile });
  return store.index;
}
export const readMonthList = (m, dir = UVS_DIR) => readJson(path.join(dir, `${m}.list.json`), []);
export const readMonthMeta = (m, dir = UVS_DIR) => readJson(path.join(dir, `${m}.meta.json`), []);
/** A month's search rows (written since the search files were added; else made from its list). */
export async function readMonthSearch(m, dir = UVS_DIR) {
  const rows = await readJson(path.join(dir, `${m}.search.json`), null);
  return rows ?? (await readMonthList(m, dir)).map(searchRow);
}
/**
 * A month's players rows (written since the players files were added; else made from the full
 * month, which the next refresh of that month replaces with the file).
 */
export async function readMonthPlayers(m, dir = UVS_DIR) {
  const rows = await readJson(path.join(dir, `${m}.players.json`), null);
  return rows ?? Object.values((await readMonth(m, dir)).tournaments ?? {}).filter((t) => t.standings?.length).map(playersRow).filter(Boolean);
}
export const readMonth = (m, dir = UVS_DIR) => readJson(path.join(dir, `${m}.json`), { tournaments: {} });
