// Decklists for UVS events, from OpenRift's public Meta Archive (https://openrift.app/meta).
// OpenRift imports UVS events and lets players attach their lists; its event pages link the UVS
// event they came from, and each player row links a deck page. robots.txt allows /meta (it
// disallows /decks, /meta/submit and /meta/*/submit, which we never request).
//
// On by default with UVS; OPENRIFT_DECKS_ENABLED=false turns it off. OpenRift is run by one
// person, so: one request at a time, about one every 2 s, our User-Agent, a back-off on 429/5xx,
// at most OPENRIFT_DECKS_MAX_REQUESTS (300) a run, and everything cached in data/openrift/:
//   state.json          the listing (OpenRift events with decklists) and how far each matched
//                       UVS event has got
//   events/<uvsId>.json that event's OpenRift players and every deck fetched for it (by deck
//                       token). A deck page is fetched once, ever.
//
// A run: refresh the listing (every few hours), match its events to our UVS events (same day,
// similar name and size; then confirmed by the UVS id on the event page), and for the matched
// events with decklists still to fetch, biggest and newest first: read the event page(s), fetch
// the new deck pages, and store each deck on the matching UVS standing as deckObj (TopDeck's
// shape, so the Meta Breakdown's card stats and the decklist popup use it as they are).
// Standings are matched by UVS player id (OpenRift's "u<id>" keys), else place and name, else
// place and legend.

import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lock, similarNames } from './uvs.js';
import { UVS_DIR, openUvsStore, plain, readMonthSearch, readUvsIndex } from './uvsStore.js';
import { parseDeckPage, parseEras, parseEventList, parseEventPage, toDeckObj } from './openriftParse.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const OPENRIFT_DIR = path.resolve(__dirname, '../../../data/openrift');
const SITE = 'https://openrift.app';
const USER_AGENT = 'rbdb (personal project)';
const GAP_MS = 2000;
const MAX_RETRIES = 3;
const PER_PAGE = 200;
const LISTING_EVERY_MS = 6 * 3600_000; // the listing (a dozen pages) is read again after this long
const DAY = 86400;
const STATE_VERSION = 1;

export const openriftDecksEnabled = () => !/^(0|false|no|off)$/i.test(process.env.OPENRIFT_DECKS_ENABLED?.trim() ?? '');
export const openriftMaxRequests = () => Number(process.env.OPENRIFT_DECKS_MAX_REQUESTS) || 300;

// ---------------------------------------------------------------------------------------
// Matching (pure, unit-tested)
// ---------------------------------------------------------------------------------------

const dayOf = (sec) => Math.floor(sec / DAY);
const dateSec = (iso) => Date.parse(`${iso}T00:00:00Z`) / 1000;

/**
 * Our UVS event for a listing event, or null: an event within a day of it with a similar name
 * (or the same, normalised) and, when both are known, about the same number of players.
 * `byDay`: Map(day number -> [{ tid, startDate, name, players }]).
 */
export function matchListing(ev, byDay) {
  const day = dayOf(dateSec(ev.date));
  let best = null;
  for (const d of [day, day - 1, day + 1]) {
    for (const u of byDay.get(d) ?? []) {
      const same = plain(u.name) === plain(ev.name);
      if (!same && !similarNames(u.name, ev.name)) continue;
      if (ev.players != null && u.players && Math.abs(u.players - ev.players) > Math.max(2, ev.players / 10)) continue;
      const score = (same ? 2 : 1) + (d === day ? 1 : 0);
      if (!best || score > best.score) best = { u, score };
    }
  }
  return best?.u ?? null;
}

/**
 * Which of our standings an OpenRift player is: the same UVS player id, else the same place and
 * name (normalised), else the same place and legend. null when none is.
 */
export function matchStanding(player, standings) {
  const uvsId = /^u(\d+)$/.exec(player.key ?? '')?.[1];
  if (uvsId) {
    const s = standings.find((x) => String(x.id) === uvsId);
    if (s) return s;
  }
  const atPlace = standings.filter((x) => x.standing === player.rank);
  return atPlace.find((x) => plain(x.name) === plain(player.name)) ?? (player.legend ? atPlace.find((x) => x.leader && plain(x.leader) === plain(player.legend)) : null) ?? null;
}

/**
 * The UVS tournament with OpenRift's decks put on its standings (a new object; the input is left
 * as it is): { row, attached }. A standing without a legend takes the deck's.
 */
export function attachDecks(row, players, decks) {
  let attached = 0;
  const standings = row.standings.map((s) => ({ ...s }));
  for (const p of players) {
    const deck = p.token ? decks[p.token] : null;
    if (!deck?.cards?.length) continue;
    const s = matchStanding(p, standings);
    if (!s) continue;
    const deckObj = toDeckObj(deck, { url: `${SITE}/meta/decks/${p.token}`, partial: p.status !== 'full', legend: p.legend ?? s.leader ?? null });
    if (!deckObj) continue;
    s.deckObj = deckObj;
    s.decklist = null;
    if (!s.leader) s.leader = Object.keys(deckObj.Legend ?? {})[0] ?? null;
    attached++;
  }
  return { row: { ...row, standings }, attached };
}

/** Matched events in the order to fetch them: the most players first, then the newest. */
export const backlogOrder = (a, b) => (b.players ?? 0) - (a.players ?? 0) || (b.start ?? 0) - (a.start ?? 0) || String(a.uvsId).localeCompare(String(b.uvsId));

// ---------------------------------------------------------------------------------------
// Cache
// ---------------------------------------------------------------------------------------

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
const emptyState = () => ({ version: STATE_VERSION, listing: { fetchedAt: null, eras: [], events: [] }, events: {}, summary: null });

/** The last run's summary ({ backlog, events, decks, attached, fetchedAt }), or null: for the pages. */
export async function openriftStatus(dir = OPENRIFT_DIR) {
  return (await readJson(path.join(dir, 'state.json'), null))?.summary ?? null;
}

// ---------------------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class BudgetSpent extends Error {}

/**
 * Fetch decklists for our UVS events, up to `requestCap` requests. Never throws for site
 * problems: returns { status, requests, decks, attached, backlog, matched, message }, where
 * `backlog` is how many matched events still have decks to fetch (0: caught up).
 */
export async function refreshOpenriftDecks({
  log = console.log,
  fetchImpl = fetch,
  dir = OPENRIFT_DIR,
  uvsDir = UVS_DIR,
  now = () => Date.now(),
  gapMs = GAP_MS,
  requestCap = openriftMaxRequests(),
  deadline = Infinity,
  signal = null,
  only = null, // UVS event ids: fetch decks for these alone (a trial run)
} = {}) {
  const unlock = await lock(uvsDir); // the UVS store is written: one sync at a time
  if (!unlock) {
    log('Decklists (OpenRift): a UVS sync is running, skipped');
    return { status: 'busy', requests: 0, decks: 0, attached: 0, backlog: null };
  }
  try {
    return await run();
  } finally {
    await unlock();
  }

  async function run() {
    const stateFile = path.join(dir, 'state.json');
    const state = { ...emptyState(), ...(await readJson(stateFile, null)) };
    let requests = 0;
    let decksFetched = 0;
    let attachedNow = 0;
    let next = 0;

    async function get(pathname) {
      for (let attempt = 0; ; attempt++) {
        if (requests >= requestCap || now() >= deadline || signal?.aborted) throw new BudgetSpent();
        const wait = next - now();
        if (wait > 0) await sleep(wait);
        next = now() + gapMs;
        requests++;
        let res;
        try {
          res = await fetchImpl(`${SITE}${pathname}`, { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xml' }, signal: AbortSignal.timeout(60_000) });
        } catch (err) {
          if (attempt < MAX_RETRIES) {
            next = now() + gapMs * 5 * (attempt + 1);
            continue;
          }
          throw err;
        }
        if ((res.status === 429 || res.status >= 500) && attempt < MAX_RETRIES) {
          const header = res.headers?.get?.('retry-after');
          const after = header != null && Number.isFinite(Number(header)) ? Number(header) * 1000 : gapMs * 15 * 2 ** attempt;
          log(`  OpenRift: HTTP ${res.status}, waiting ${Math.round(after / 1000)}s`);
          next = now() + after;
          continue;
        }
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`OpenRift HTTP ${res.status}`);
        return res.text();
      }
    }

    // --- the listing: every OpenRift event with decklists, by era ---
    async function refreshListing() {
      const eras = parseEras((await get('/sitemap-meta-events.xml')) ?? '');
      const events = new Map();
      // The default listing is the current era, which the sitemap's era links leave out
      for (const era of ['', ...eras]) {
        for (let page = 1; page < 200; page++) {
          const q = new URLSearchParams({ holds: 'decks', per: String(PER_PAGE), page: String(page) });
          if (era) q.set('era', era);
          const { total, events: rows } = parseEventList((await get(`/meta/events?${q}`)) ?? '');
          for (const e of rows) if (e.decks > 0) events.set(e.slug, e);
          if (!rows.length || page * PER_PAGE >= (total ?? 0)) break;
        }
      }
      state.listing = { fetchedAt: new Date(now()).toISOString(), eras, events: [...events.values()] };
      await writeJson(stateFile, state);
    }

    // --- our UVS events, by day (from the months' small search rows) ---
    async function ourEvents() {
      const index = await readUvsIndex(uvsDir);
      const byDay = new Map();
      for (const m of Object.keys(index.months ?? {})) {
        for (const r of await readMonthSearch(m, uvsDir)) {
          const start = r.s ?? r.e;
          if (typeof start !== 'number') continue;
          const d = dayOf(start);
          if (!byDay.has(d)) byDay.set(d, []);
          byDay.get(d).push({ tid: r.tid, startDate: start, name: r.n, players: r.p });
        }
      }
      return { index, byDay };
    }

    let status = 'complete';
    let message;
    let matched = [];
    let store = null;
    try {
      const stale = !state.listing.fetchedAt || now() - Date.parse(state.listing.fetchedAt) > LISTING_EVERY_MS;
      if (stale) await refreshListing();
      const { byDay } = await ourEvents();
      // Matched events and how far each has got
      for (const ev of state.listing.events) {
        const u = matchListing(ev, byDay);
        if (!u) continue;
        const uvsId = u.tid.replace(/^uvs-/, '');
        const known = state.events[uvsId];
        matched.push({ uvsId, tid: u.tid, slug: ev.slug, decks: ev.decks, players: ev.players ?? u.players, start: u.startDate, known });
      }
      const todo = matched.filter((e) => (!only || only.map(String).includes(e.uvsId)) && (!e.known?.done || (e.known.decksSeen ?? 0) < e.decks || e.known.slug !== e.slug)).sort(backlogOrder);
      if (todo.length) log(`Decklists (OpenRift): ${todo.length} of ${matched.length} matched UVS events have decklists to fetch`);
      store = await openUvsStore({ dir: uvsDir });
      for (const e of todo) {
        const file = path.join(dir, 'events', `${e.uvsId}.json`);
        const cache = await readJson(file, { uvsId: Number(e.uvsId), slug: e.slug, players: [], decks: {} });
        // The event page(s): players and their deck tokens
        if (!state.events[e.uvsId]?.pageDone || (state.events[e.uvsId].decksSeen ?? 0) < e.decks) {
          const players = new Map();
          let pageUvsId = null;
          for (let page = 1; page < 100; page++) {
            const html = await get(`/meta/${encodeURIComponent(e.slug)}${page > 1 ? `?page=${page}` : ''}`);
            if (html == null) break;
            const p = parseEventPage(html);
            pageUvsId ??= p.uvsId;
            const before = players.size;
            for (const pl of p.players) players.set(`${pl.key ?? ''}#${pl.rank}#${pl.name}`, pl);
            if (players.size >= (p.total ?? 0) || players.size === before) break;
          }
          if (pageUvsId != null && String(pageUvsId) !== String(e.uvsId)) {
            // Not the event we thought: remember, and don't fetch its decks
            state.events[e.uvsId] = { slug: e.slug, done: true, mismatch: pageUvsId, decksSeen: e.decks };
            await writeJson(stateFile, state);
            continue;
          }
          cache.slug = e.slug;
          cache.players = [...players.values()].sort((a, b) => a.rank - b.rank);
          state.events[e.uvsId] = { ...state.events[e.uvsId], slug: e.slug, pageDone: true, decksSeen: e.decks };
          await writeJson(file, cache);
        }
        // Deck pages not fetched yet (each once, ever)
        for (const p of cache.players) {
          if (!p.token || cache.decks[p.token]) continue;
          const html = await get(`/meta/decks/${encodeURIComponent(p.token)}`);
          cache.decks[p.token] = html == null ? { missing: true, cards: [] } : { ...parseDeckPage(html), status: p.status };
          decksFetched++;
          if (decksFetched % 25 === 0) await writeJson(file, cache);
        }
        await writeJson(file, cache);
        // On the UVS standings
        const row = await store.get(e.tid);
        if (row) {
          const { row: withDecks, attached } = attachDecks(row, cache.players, cache.decks);
          if (attached) await store.put(withDecks);
          attachedNow += attached;
          state.events[e.uvsId] = { ...state.events[e.uvsId], done: true, attached };
        } else state.events[e.uvsId] = { ...state.events[e.uvsId], done: true, attached: 0 };
        await writeJson(stateFile, state);
      }
    } catch (err) {
      if (err instanceof BudgetSpent) status = 'partial';
      else {
        status = 'error';
        message = err.message;
      }
    }
    // The decks put on standings this run are saved however the run ended (a capped run too)
    if (store) await store.flush().catch((err) => log(`Decklists (OpenRift): could not save: ${err.message}`));
    const backlog = matched.filter((e) => {
      const k = state.events[e.uvsId];
      return !k?.done || (k.decksSeen ?? 0) < e.decks;
    }).length;
    const attachedTotal = Object.values(state.events).reduce((a, e) => a + (e.attached ?? 0), 0);
    state.summary = { backlog, events: matched.length, attached: attachedTotal, listed: state.listing.events.length, fetchedAt: new Date(now()).toISOString() };
    await writeJson(stateFile, state);
    if (requests || status !== 'complete') {
      log(
        `Decklists (OpenRift): ${requests} requests, ${decksFetched} decks fetched, ${attachedNow} put on UVS standings; ` +
          `${matched.length} of our UVS events have decklists on OpenRift, ${backlog} still to fetch` +
          (status === 'error' ? `; stopped: ${message}` : ''),
      );
    }
    return { status, requests, decks: decksFetched, attached: attachedNow, backlog, matched: matched.length, message };
  }
}

// ---------------------------------------------------------------------------------------
// The UVS schedule: decklists first
// ---------------------------------------------------------------------------------------

/**
 * One UVS step (the server's 6-hourly refresh, and each round of the backfill): first the
 * decklists for UVS events we already have; while any are still to fetch, new UVS events wait.
 * Once caught up, a batch of UVS events (refreshUvs, capped as usual), then the decklists for it.
 * Returns { decks, uvs, decksAfter, paused }.
 */
export async function syncUvsWithDecks({ refreshUvs, refreshDecks = refreshOpenriftDecks, uvsOptions = {}, deckOptions = {}, decksOn = openriftDecksEnabled(), log = console.log } = {}) {
  if (!decksOn) return { decks: null, uvs: await refreshUvs(uvsOptions), decksAfter: null, paused: false };
  const decks = await refreshDecks({ log, ...deckOptions });
  if (decks.status === 'busy') return { decks, uvs: null, decksAfter: null, paused: false };
  if (decks.backlog > 0 || decks.status === 'error') {
    log(`Tournaments (UVS): new events wait until the decklists are caught up (${decks.backlog ?? '?'} events to go)`);
    return { decks, uvs: null, decksAfter: null, paused: true };
  }
  const uvs = await refreshUvs(uvsOptions);
  const decksAfter = uvs?.added > 0 ? await refreshDecks({ log, ...deckOptions }) : null;
  return { decks, uvs, decksAfter, paused: false };
}

/** How many event files the deck cache has (for logs). */
export const cachedEvents = async (dir = OPENRIFT_DIR) => (await readdir(path.join(dir, 'events')).catch(() => [])).length;
