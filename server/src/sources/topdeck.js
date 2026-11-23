// Riftbound tournament results from TopDeck.gg (https://topdeck.gg/docs/tournaments-v2).
//
// Needs TOPDECK_API_KEY (in .env). Without it, tournaments are simply off.
//
// POST /v2/tournaments returns completed tournaments with their standings, in placing
// order; for Riftbound each standing carries the player's `leader` (their Legend).
// The server fetches in date windows and caches the results in data/tournaments.json;
// the page never calls TopDeck.
//   - The first run walks back through every 30-day window to the start of Riftbound;
//     later runs refetch only the most recent windows and merge by tournament id.
//   - Every player's standing is kept (place, name, W-L-D, legend, decklist). Decklists are
//     kept compactly ({ Section: { name: copies } }; the text list only when there's no
//     structured one), so the cache stays small. The page list gets the top 8 of each;
//     the rest come per tournament.
//   - The bulk results have no end date: GET /v2/tournaments/{TID}/info is fetched once
//     per tournament for it, alongside the searches.
//
// Rate limits are per key and per tier, and the tiers don't count against each other:
//   5 a minute    POST /v2/tournaments (the search; shared with POST /create)
//   50 a minute   GET /v2/tournaments/{TID}, /standings, /players/{ID}, /rounds (unused)
//   100 a minute  everything else, including GET /{TID}/info
// Each tier gets its own pacing a little under its limit, and a 429 pauses that tier
// for Retry-After. (GET /v2/tournaments, the list, has no end dates or countries for
// past Riftbound events, so it can't replace /info.)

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
const TOP = 8; // the page list's standings per tournament
const POST_GAP_MS = 12_500; // search tier: 5 a minute -> 4.8
const GET_GAP_MS = 650; // /info tier: 100 a minute -> about 92
const INFO_PER_RUN = 2000;
const MAX_RETRIES = 3;
const INFO_WORKERS = 3; // /info calls in flight at once (still paced by the tier), so a slow reply doesn't hold up the rest
const CACHE_VERSION = 3; // bump when normalising changes: every window is fetched again (end dates are kept)

export const getTopdeckKey = () => process.env.TOPDECK_API_KEY?.trim() || null;

// ---------------------------------------------------------------------------------------
// Normalising (pure, unit-tested)
// ---------------------------------------------------------------------------------------

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * A deckObj kept compactly: { Section: { "Card Name": copies } } (TopDeck's card ids dropped),
 * plus metadata.importedFrom when there is one. null when it has no cards.
 */
export function compactDeck(deckObj) {
  if (!deckObj || typeof deckObj !== 'object') return null;
  const out = {};
  for (const [section, list] of Object.entries(deckObj)) {
    if (section === 'metadata') {
      if (list?.importedFrom) out.metadata = { importedFrom: list.importedFrom };
      continue;
    }
    if (!list || typeof list !== 'object') continue;
    const cards = {};
    for (const [name, v] of Object.entries(list)) {
      const n = typeof v === 'number' ? v : Number(v?.count ?? 1);
      if (n > 0) cards[name] = n;
    }
    if (Object.keys(cards).length) out[section] = cards;
  }
  return Object.keys(out).some((k) => k !== 'metadata') ? out : null;
}

/** A tournament's standings, every player, in placing order (`top` in caches before version 3). */
export const standingsOf = (t) => t?.standings ?? t?.top ?? [];

/** One standing as we keep it: the text decklist only when there's no structured one. */
export function normalizeStanding(s, i) {
  const deckObj = compactDeck(s.deckObj);
  return {
    standing: num(s.standing) ?? i + 1,
    name: s.name ?? 'Unknown player',
    id: s.id ?? null,
    leader: s.leader ?? null,
    wins: num(s.wins) ?? 0,
    losses: num(s.losses) ?? 0,
    draws: num(s.draws) ?? 0,
    decklist: !deckObj && typeof s.decklist === 'string' && s.decklist.trim() ? s.decklist : null,
    deckObj,
  };
}

/**
 * TopDeck often leaves eventData.country empty but has a Google-style address
 * ("119 Nashville Hwy, Columbia, TN 38401, USA"): use its last part when it's a name. Parts are
 * split by commas or line breaks (UVS: "3 Earls Lane\nCARLISLE\nCA38DG\nUNITED KINGDOM"), and
 * a postcode or unit number in the last part is dropped ("Singapore 640504", "1132 Magyarország"),
 * though not to leave a state code ("TN 38401").
 */
export function countryFromAddress(address) {
  const parts = String(address ?? '').split(/,|\r?\n/).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 3) return null;
  const last = parts.at(-1);
  const words = last.split(/\s+/).filter((w) => !/[\d#]/.test(w)).join(' ');
  if (words !== last && words.length < 4) return null;
  return /^[\p{L} .'-]{2,40}$/u.test(words) ? words : null;
}

/** One tournament from POST /v2/tournaments, as we keep it. */
export function normalizeTournament(t) {
  const standings = Array.isArray(t.standings) ? t.standings : [];
  const e = t.eventData ?? {};
  // A Discord or other link as the address, or "online" in it or the name; no location at all is just unknown
  const online = /^https?:\/\/|\bonline\b/i.test(e.address ?? '') || /\bonline\b/i.test(t.tournamentName ?? '');
  return {
    tid: t.TID,
    name: t.tournamentName ?? 'Unnamed tournament',
    startDate: num(t.startDate),
    endDate: null, // from /info
    country: e.country || countryFromAddress(e.address),
    state: e.state ?? null,
    city: e.city ?? null,
    online,
    topCut: num(t.topCut) ?? 0,
    swissRounds: num(t.swissNum) ?? null,
    players: standings.length,
    standings: standings.map(normalizeStanding),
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

const OVERLAP_DAYS = 3; // re-search a little before the newest cached start: results can be posted late

/**
 * The searches a refresh makes ([start, end] windows, unix seconds):
 * - the first sync (or `full`): every 30-day window since Riftbound began that isn't fetched yet
 *   (all of them with `full`), so an interrupted first sync resumes;
 * - after that: only from the newest cached tournament's start (less OVERLAP_DAYS) up to now, in
 *   30-day chunks; usually one search. Cached tournaments never change their past.
 */
export function dueWindows(cache, nowSec, { full = false } = {}) {
  const all = windows(nowSec);
  if (full) return all;
  const missing = all.filter(([s]) => !cache.windows?.[s]);
  const starts = Object.values(cache.tournaments ?? {}).map((t) => t.startDate).filter((s) => typeof s === 'number');
  if (!starts.length) return all; // nothing cached: the first sync
  const historyDone = missing.every(([s]) => s + WINDOW_DAYS * DAY > nowSec - WINDOW_DAYS * DAY); // only the newest window(s) left
  const from = Math.max(HISTORY_START, Math.min(Math.max(...starts), nowSec) - OVERLAP_DAYS * DAY);
  const recent = [];
  for (let start = from; start < nowSec; start += WINDOW_DAYS * DAY) recent.push([start, Math.min(start + WINDOW_DAYS * DAY, nowSec)]);
  return historyDone ? recent : [...missing.filter(([s]) => s < from), ...recent];
}

// The legend is the source's, else the one in the decklist (as in metaDecks)
const withoutDeck = ({ decklist, deckObj, ...s }) => ({ ...s, leader: s.leader ?? legendOf({ decklist, deckObj }), hasDeck: Boolean(decklist || deckObj) });

/** The list the page gets: each tournament's top 8, no decklists (fetched per tournament), newest first. */
export function listRows(cache) {
  return Object.values(cache.tournaments ?? {})
    .map(({ top, standings, ...t }) => ({ ...t, top: standingsOf({ top, standings }).slice(0, TOP).map(withoutDeck) }))
    .sort((a, b) => (b.endDate ?? b.startDate ?? 0) - (a.endDate ?? a.startDate ?? 0));
}

const PLAYED = /^(champion|main|mainboard|main deck|deck|cards?)$/i; // what counts as "played" for the meta breakdown
const BATTLEFIELDS = /^battlefields?$/i;

/** A deck's legend's name from its list (deckObj's Legend section, else the text list), or null. */
export function legendOf({ deckObj, decklist } = {}) {
  const key = deckObj && typeof deckObj === 'object' ? Object.keys(deckObj).find((k) => /^legends?$/i.test(k)) : null;
  if (key && deckObj[key] && typeof deckObj[key] === 'object') return Object.keys(deckObj[key])[0]?.trim() || null;
  if (typeof decklist !== 'string') return null;
  const m = decklist.replace(/\\'/g, "'").match(/~~\s*Legends?\s*~~(?:\r?\n|\\n)+\s*(?:\d+\s*x?\s+)?([^\r\n\\]+)/i);
  return m ? m[1].trim() : null;
}

/** A deck's chosen champion's name, from deckObj, else the text list (null if none). */
export function championOf({ deckObj, decklist } = {}) {
  const key = deckObj && typeof deckObj === 'object' ? Object.keys(deckObj).find((k) => /^champion$/i.test(k)) : null;
  if (key && deckObj[key] && typeof deckObj[key] === 'object') return Object.keys(deckObj[key])[0]?.trim() || null;
  if (typeof decklist !== 'string') return null;
  const m = decklist.replace(/\\'/g, "'").match(/~~\s*Champion\s*~~(?:\r?\n|\\n)+\s*(?:\d+\s*x?\s+)?([^\r\n\\]+)/i);
  return m ? m[1].trim() : null;
}

/** A deck's battlefield names, from deckObj, else the text list. */
export function battlefieldsOf({ deckObj, decklist } = {}) {
  if (deckObj && typeof deckObj === 'object') {
    const key = Object.keys(deckObj).find((k) => BATTLEFIELDS.test(k));
    if (key && deckObj[key] && typeof deckObj[key] === 'object') return Object.keys(deckObj[key]).map((n) => n.trim()).filter(Boolean);
  }
  if (typeof decklist !== 'string' || /^https?:\/\//.test(decklist.trim())) return [];
  const out = [];
  let section = '';
  for (const raw of decklist.replace(/\\'/g, "'").split(/\r?\n|\\n/)) {
    const line = raw.trim();
    const head = line.match(/^~~\s*(.+?)\s*~~$/);
    if (head) section = head[1];
    else if (line && BATTLEFIELDS.test(section)) out.push(line.replace(/^\d+\s*x?\s+/i, ''));
  }
  return out;
}

/**
 * The cards a deck plays: its champion and main deck, { "Card Name": copies },
 * from deckObj, else the text list (~~Section~~ headers, literal \n escapes).
 * Legends, battlefields, runes and the sideboard aren't counted.
 */
export function playedCards({ deckObj, decklist } = {}) {
  const cards = {};
  const add = (name, n) => {
    const key = String(name).trim();
    if (key && n > 0) cards[key] = (cards[key] ?? 0) + n;
  };
  if (deckObj && typeof deckObj === 'object') {
    for (const [section, list] of Object.entries(deckObj)) {
      if (!PLAYED.test(section) || !list || typeof list !== 'object') continue;
      for (const [name, v] of Object.entries(list)) add(name, typeof v === 'number' ? v : Number(v?.count ?? 1));
    }
    if (Object.keys(cards).length) return cards;
  }
  if (typeof decklist === 'string' && !/^https?:\/\//.test(decklist.trim())) {
    let section = 'Mainboard';
    for (const raw of decklist.replace(/\\'/g, "'").split(/\r?\n|\\n/)) {
      const line = raw.trim();
      const head = line.match(/^~~\s*(.+?)\s*~~$/);
      if (head) section = head[1];
      else if (line && PLAYED.test(section)) {
        const m = line.match(/^(\d+)\s*x?\s+(.+)$/i);
        add(m ? m[2] : line, m ? Number(m[1]) : 1);
      }
    }
  }
  return cards;
}

/** Every card in the deck, all sections (legend, champion, battlefields, runes, main, sideboard): { name: copies }. */
export function allCards({ deckObj, decklist } = {}) {
  const cards = {};
  const add = (name, n) => {
    const key = String(name).trim();
    if (key && n > 0) cards[key] = (cards[key] ?? 0) + n;
  };
  if (deckObj && typeof deckObj === 'object') {
    for (const [section, list] of Object.entries(deckObj)) {
      if (section === 'metadata' || !list || typeof list !== 'object') continue;
      for (const [name, v] of Object.entries(list)) add(name, typeof v === 'number' ? v : Number(v?.count ?? 1));
    }
    if (Object.keys(cards).length) return cards;
  }
  if (typeof decklist === 'string' && !/^https?:\/\//.test(decklist.trim())) {
    for (const raw of decklist.replace(/\\'/g, "'").split(/\r?\n|\\n/)) {
      const line = raw.trim();
      if (!line || /^~~.*~~$/.test(line)) continue;
      const m = line.match(/^(\d+)\s*x?\s+(.+)$/i);
      add(m ? m[2] : line, m ? Number(m[1]) : 1);
    }
  }
  return cards;
}

/**
 * Every player with a known legend, top 8 or not, for the meta breakdown, compact: its legend is
 * the source's, else the one in its list; players with neither are left out.
 *   [{ tid, standing, leader, top8, wins, losses, draws }]
 * and, for those with a published decklist, also { champion, cards: { name: copies },
 * battlefields: [names], all: { name: copies } }
 * (`top8`: in the top 8, or the top cut if smaller; `cards`: champion and main deck;
 * `all`: every section, for the deck's price). The legends tables count every row; the card
 * stats only those with `cards`.
 */
export function metaDecks(cache) {
  const out = [];
  for (const t of Object.values(cache.tournaments ?? {})) {
    const cut = t.topCut > 0 ? Math.min(t.topCut, TOP) : TOP;
    for (const s of standingsOf(t)) {
      const hasList = Boolean(s.deckObj || s.decklist);
      const leader = s.leader ?? (hasList ? legendOf(s) : null);
      if (!leader) continue;
      const row = { tid: t.tid, standing: s.standing, leader, top8: s.standing <= cut, wins: s.wins, losses: s.losses, draws: s.draws };
      const cards = hasList ? playedCards(s) : {};
      if (Object.keys(cards).length) Object.assign(row, { champion: championOf(s), cards, battlefields: battlefieldsOf(s), all: allCards(s) });
      out.push(row);
    }
  }
  return out;
}

/** One tournament's full standings, no decklists: { tid, name, players, standings: [...with hasDeck] }. */
export function standingRows(cache, tid) {
  const t = cache.tournaments?.[tid];
  if (!t) return null;
  const standings = standingsOf(t);
  return { tid, name: t.name, players: t.players ?? standings.length, standings: standings.map(withoutDeck) };
}

/** One tournament's published decklists, every player who has one. */
export function deckRows(cache, tid) {
  const t = cache.tournaments?.[tid];
  if (!t) return null;
  return {
    tid,
    name: t.name,
    top: standingsOf(t)
      .filter((s) => s.decklist || s.deckObj)
      .map(({ standing, name, leader, decklist, deckObj }) => ({ standing, name, leader, decklist, deckObj })),
  };
}

// ---------------------------------------------------------------------------------------
// Cache
// ---------------------------------------------------------------------------------------

export async function loadTournaments(file = CACHE_FILE) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return { version: CACHE_VERSION, fetchedAt: null, windows: {}, tournaments: {} };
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
  full = false, // every window since Riftbound began (npm run tournaments:resync), not just the newest
} = {}) {
  if (!key) return { status: 'disabled', requests: 0, added: 0 };
  const cache = await loadTournaments(file);
  if ((cache.version ?? 1) < CACHE_VERSION) {
    cache.windows = {};
    cache.version = CACHE_VERSION;
  }
  cache.windows ??= {};
  cache.tournaments ??= {};
  let requests = 0;
  let added = 0;
  let status = 'complete';
  let message;
  let failed = null; // a fatal error stops both loops
  // One pacing slot per rate-limit tier: the next time a request may go out
  const tiers = { search: { gap: postGapMs, next: 0 }, info: { gap: getGapMs, next: 0 } };

  async function call(tierName, pathname, { method = 'GET', body } = {}) {
    const tier = tiers[tierName];
    for (let attempt = 0; ; attempt++) {
      if (failed) throw failed;
      const wait = tier.next - now();
      if (wait > 0) await sleep(wait);
      tier.next = Math.max(now(), tier.next) + tier.gap;
      requests++;
      let res;
      try {
        res = await fetchImpl(`${API}${pathname}`, {
          method,
          headers: { Authorization: key, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': USER_AGENT },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(tierName === 'search' ? 60_000 : 20_000),
        });
      } catch (err) {
        // A timeout or dropped connection: try again (it still counts against the tier)
        if (attempt < MAX_RETRIES) {
          log(`  TopDeck: ${err.name === 'TimeoutError' ? 'timed out' : err.message} (${tierName}), trying again`);
          continue;
        }
        throw err;
      }
      if (res.status >= 500 && attempt < MAX_RETRIES) {
        tier.next = Math.max(tier.next, now() + 5000);
        continue;
      }
      if (res.status === 429 && attempt < MAX_RETRIES) {
        const header = res.headers?.get?.('retry-after');
        const after = header != null && Number.isFinite(Number(header)) ? Number(header) : 60; // 0 means now
        log(`  TopDeck: rate limited (${tierName}), waiting ${after}s`);
        tier.next = now() + after * 1000;
        continue;
      }
      if (res.status === 401 || res.status === 403) throw new Error(`TopDeck refused the API key (HTTP ${res.status})`);
      if (!res.ok) throw new Error(`TopDeck HTTP ${res.status}`);
      return res.json();
    }
  }

  // Saves one at a time (both loops save)
  let saving = Promise.resolve();
  const saveSoon = () => (saving = saving.then(() => save(cache, file)));

  const nowSec = Math.floor(now() / 1000);
  const due = dueWindows(cache, nowSec, { full });

  // End dates (and locations) from /info: what's missing now, then what the searches find
  const queue = Object.values(cache.tournaments).filter((t) => !t.infoFetched).map((t) => t.tid);
  const queued = new Set(queue);
  let searching = true;
  let waiters = [];
  const wake = () => {
    const w = waiters;
    waiters = [];
    for (const r of w) r();
  };
  const enqueue = (tid) => {
    if (queued.has(tid)) return;
    queued.add(tid);
    queue.push(tid);
    wake();
  };

  async function searchLoop() {
    try {
      for (const [start, end] of due) {
        const list = await call('search', '/v2/tournaments', {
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
          if (!cache.tournaments[raw.TID].infoFetched) enqueue(raw.TID);
        }
        cache.windows[start] = { fetchedAt: new Date(now()).toISOString(), count: Array.isArray(list) ? list.length : 0 };
        await saveSoon();
      }
    } catch (err) {
      failed ??= err;
    } finally {
      searching = false;
      wake();
    }
  }

  let done = 0;
  async function infoLoop() {
    try {
      while (done < infoPerRun && !failed) {
        if (!queue.length) {
          if (!searching) break;
          await new Promise((r) => waiters.push(r));
          continue;
        }
        const tid = queue.shift();
        done++;
        const info = await call('info', `/v2/tournaments/${encodeURIComponent(tid)}/info`);
        cache.tournaments[tid] = applyInfo(cache.tournaments[tid], info);
        if (done % 25 === 0) await saveSoon();
      }
    } catch (err) {
      failed ??= err;
    }
  }

  await Promise.all([searchLoop(), ...Array.from({ length: INFO_WORKERS }, infoLoop)]);
  await saving;
  if (failed) {
    status = 'error';
    message = failed.message;
  } else if (Object.values(cache.tournaments).some((t) => !t.infoFetched)) status = 'partial';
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
