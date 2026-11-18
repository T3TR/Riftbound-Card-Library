// Riftbound tournament results from TopDeck.gg (https://topdeck.gg/docs/tournaments-v2).
//
// Needs TOPDECK_API_KEY (in .env). Without it, tournaments are simply off.
//
// POST /v2/tournaments returns completed tournaments with their standings, in placing
// order; for Riftbound each standing carries the player's `leader` (their Legend).
// It allows 5 requests a minute, so the server fetches in date windows, spaced out,
// and caches the results in data/tournaments.json; the page never calls TopDeck.
//   - The first run walks back through every 30-day window to the start of Riftbound;
//     later runs refetch only the most recent windows and merge by tournament id.
//   - Only the top 8 of each tournament are kept (with their decklists), plus the
//     player count, so the cache stays small.
//   - The bulk results have no end date: GET /v2/tournaments/{TID}/info (50 a
//     minute) is fetched once per tournament for it, a few hundred per run.

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_FILE = path.resolve(__dirname, '../../../data/tournaments.json');
const API = 'https://topdeck.gg/api';
const USER_AGENT = 'rbdb (personal project)';

export const GAME = 'Riftbound';
export const FORMAT = 'Constructed';
export const HISTORY_START = Date.UTC(2025, 6, 1) / 1000; // before Riftbound's first events
const DAY = 86400;
const WINDOW_DAYS = 30;
const RECENT_WINDOWS = 2; // refetched every run: results can be published late
const TOP = 8;
const POST_GAP_MS = 13_000; // 5 per minute
const GET_GAP_MS = 1_300; // 50 per minute
const INFO_PER_RUN = 300;
const MAX_RETRIES = 3;

export const getTopdeckKey = () => process.env.TOPDECK_API_KEY?.trim() || null;

// ---------------------------------------------------------------------------------------
// Normalising (pure, unit-tested)
// ---------------------------------------------------------------------------------------

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** One standing as we keep it (top 8 only). */
export function normalizeStanding(s, i) {
  return {
    standing: num(s.standing) ?? i + 1,
    name: s.name ?? 'Unknown player',
    id: s.id ?? null,
    leader: s.leader ?? null,
    wins: num(s.wins) ?? 0,
    losses: num(s.losses) ?? 0,
    draws: num(s.draws) ?? 0,
    decklist: typeof s.decklist === 'string' ? s.decklist : null,
    deckObj: s.deckObj && typeof s.deckObj === 'object' ? s.deckObj : null,
  };
}

/** One tournament from POST /v2/tournaments, as we keep it. */
export function normalizeTournament(t) {
  const standings = Array.isArray(t.standings) ? t.standings : [];
  const e = t.eventData ?? {};
  const online = /online/i.test(e.address ?? '') || (!e.country && !e.city && !e.lat);
  return {
    tid: t.TID,
    name: t.tournamentName ?? 'Unnamed tournament',
    startDate: num(t.startDate),
    endDate: null, // from /info
    country: e.country ?? null,
    state: e.state ?? null,
    city: e.city ?? null,
    online,
    topCut: num(t.topCut) ?? 0,
    swissRounds: num(t.swissNum) ?? null,
    players: standings.length,
    top: standings.slice(0, TOP).map(normalizeStanding),
  };
}

/** Fill in what GET /info knows (end date, location). */
export function applyInfo(row, info) {
  const loc = info?.location ?? {};
  return {
    ...row,
    endDate: num(info?.endDate) ?? row.endDate,
    country: row.country ?? loc.country ?? null,
    state: row.state ?? loc.state ?? null,
    city: row.city ?? loc.city ?? null,
    infoFetched: true,
  };
}

/** The 30-day windows [start, end] (unix seconds) from HISTORY_START to now, oldest first. */
export function windows(nowSec) {
  const out = [];
  for (let start = HISTORY_START; start < nowSec; start += WINDOW_DAYS * DAY) out.push([start, Math.min(start + WINDOW_DAYS * DAY, nowSec)]);
  return out;
}

/** The list the page gets: no decklists (fetched per tournament), newest first. */
export function listRows(cache) {
  return Object.values(cache.tournaments ?? {})
    .map(({ top, ...t }) => ({ ...t, top: top.map(({ decklist, deckObj, ...s }) => ({ ...s, hasDeck: Boolean(decklist || deckObj) })) }))
    .sort((a, b) => (b.endDate ?? b.startDate ?? 0) - (a.endDate ?? a.startDate ?? 0));
}

/** The top 8's decklists for one tournament. */
export function deckRows(cache, tid) {
  const t = cache.tournaments?.[tid];
  if (!t) return null;
  return { tid, name: t.name, top: t.top.map(({ standing, name, leader, decklist, deckObj }) => ({ standing, name, leader, decklist, deckObj })) };
}

// ---------------------------------------------------------------------------------------
// Cache
// ---------------------------------------------------------------------------------------

export async function loadTournaments(file = CACHE_FILE) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return { version: 1, fetchedAt: null, windows: {}, tournaments: {} };
    throw err;
  }
}

async function save(cache, file) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, JSON.stringify(cache), 'utf8');
  await rename(`${file}.tmp`, file);
}

// ---------------------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Refresh the cache: windows not fetched yet (all of them the first time) and the
 * most recent ones, then end dates for tournaments that don't have one. Never
 * throws for API problems: returns what happened and keeps what was fetched.
 */
export async function refreshTournaments({
  key = getTopdeckKey(),
  log = console.log,
  fetchImpl = fetch,
  file = CACHE_FILE,
  now = () => Date.now(),
  postGapMs = POST_GAP_MS,
  getGapMs = GET_GAP_MS,
  infoPerRun = INFO_PER_RUN,
} = {}) {
  if (!key) return { status: 'disabled', requests: 0, added: 0 };
  const cache = await loadTournaments(file);
  cache.windows ??= {};
  cache.tournaments ??= {};
  let requests = 0;
  let added = 0;
  let status = 'complete';
  let message;
  let lastPost = 0;
  let lastGet = 0;

  async function call(pathname, { method = 'GET', body } = {}) {
    const post = method === 'POST';
    const gap = post ? postGapMs : getGapMs;
    const wait = (post ? lastPost : lastGet) + gap - now();
    if (wait > 0) await sleep(wait);
    for (let attempt = 0; ; attempt++) {
      requests++;
      if (post) lastPost = now();
      else lastGet = now();
      const res = await fetchImpl(`${API}${pathname}`, {
        method,
        headers: { Authorization: key, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': USER_AGENT },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(60_000),
      });
      if (res.status === 429 && attempt < MAX_RETRIES) {
        const after = Number(res.headers?.get?.('retry-after')) || 60;
        log(`  TopDeck: rate limited, waiting ${after}s`);
        await sleep(after * 1000);
        continue;
      }
      if (res.status === 401 || res.status === 403) throw new Error(`TopDeck refused the API key (HTTP ${res.status})`);
      if (!res.ok) throw new Error(`TopDeck HTTP ${res.status}`);
      return res.json();
    }
  }

  const nowSec = Math.floor(now() / 1000);
  const all = windows(nowSec);
  const recent = new Set(all.slice(-RECENT_WINDOWS).map(([s]) => String(s)));
  const due = all.filter(([s]) => !cache.windows[s] || recent.has(String(s)));

  try {
    for (const [start, end] of due) {
      const list = await call('/v2/tournaments', {
        method: 'POST',
        body: { game: GAME, format: FORMAT, start, end, columns: ['name', 'id', 'decklist', 'wins', 'losses', 'draws'] },
      });
      for (const raw of Array.isArray(list) ? list : []) {
        if (!raw?.TID || raw.isTeamEvent || raw.isLeague) continue;
        const old = cache.tournaments[raw.TID];
        const row = normalizeTournament(raw);
        if (!old) added++;
        // Keep what /info added before
        cache.tournaments[raw.TID] = old?.infoFetched ? { ...row, endDate: old.endDate, infoFetched: true, country: row.country ?? old.country, state: row.state ?? old.state, city: row.city ?? old.city } : row;
      }
      cache.windows[start] = { fetchedAt: new Date(now()).toISOString(), count: Array.isArray(list) ? list.length : 0 };
      await save(cache, file);
    }
    // End dates (and locations) from /info, a batch per run
    const missing = Object.values(cache.tournaments).filter((t) => !t.infoFetched).slice(0, infoPerRun);
    for (const t of missing) {
      const info = await call(`/v2/tournaments/${encodeURIComponent(t.tid)}/info`);
      cache.tournaments[t.tid] = applyInfo(cache.tournaments[t.tid], info);
      if (missing.indexOf(t) % 25 === 24) await save(cache, file);
    }
    if (Object.values(cache.tournaments).some((t) => !t.infoFetched)) status = 'partial';
  } catch (err) {
    status = 'error';
    message = err.message;
  }
  cache.fetchedAt = new Date(now()).toISOString();
  await save(cache, file);
  if (requests || status !== 'complete') {
    log(
      `Tournaments: ${requests} TopDeck requests, ${added} new, ${Object.keys(cache.tournaments).length} cached` +
        (status === 'partial' ? '; more end dates next run' : '') +
        (status === 'error' ? `; stopped: ${message}` : ''),
    );
  }
  return { status, requests, added, message };
}
