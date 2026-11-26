// Riftbound tournament results from UVS Games (Riot's Riftbound Gaming Network,
// https://locator.riftbound.uvsgames.com). Results only: decklists need a login.
//
// The API is public and undocumented (no key). On by default; UVS_ENABLED=false turns it off.
//   GET /api/v2/events/?game=3&display_status=complete&start_date_after&start_date_before&page_size&page
//       finished events, oldest first, each with its phases and rounds (page_size up to 250).
//       There's no filter for format or size, so every event is listed and filtered here.
//   GET /api/v2/tournament-rounds/{roundId}/standings/paginated/?page_size&page
//       the standings after a round: the last round of the last phase is the final one.
// No rate-limit headers are sent, so requests go one at a time about a second apart, with a
// back-off on 429 and 5xx, and everything is cached in data/uvs/ (one file per month, see uvsStore.js).
//   - Kept: finished Constructed events of any size (UVS_MIN_PLAYERS, default 0, sets a minimum),
//     with rounds played: no fewer than 2 players, and standings (learn-to-play events have none).
//   - Events are listed in 7-day windows, newest first. A window is fetched again until it was
//     last listed REFRESH_DAYS after it ended (stores close events late), so the first run
//     starts at today and goes back; each run stops after UVS_MAX_REQUESTS requests and the
//     next one carries on (backfill to HISTORY_START, July 2025, takes several runs).
//   - An event's standings are fetched once; events with none are remembered and skipped.
// TopDeck is the primary source: a UVS event that TopDeck also has is left out (isDuplicate).

import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { HISTORY_START, countryFromAddress, loadTournaments } from './topdeck.js';
import { LEGACY_FILE, UVS_DIR, openUvsStore } from './uvsStore.js';

const API = 'https://api.riftbound.uvsgames.com/api/v2';
const USER_AGENT = 'rbdb (personal project)';
const GAME_ID = 3; // Riftbound
const DAY = 86400;
const WINDOW_DAYS = 7;
const REFRESH_DAYS = 21; // keep re-listing a window until this long after it ended
const LIST_PAGE_SIZE = 250; // the API's maximum
const STANDINGS_PAGE_SIZE = 500;
const GAP_MS = 1000;
const MAX_RETRIES = 3;

export const uvsEnabled = () => !/^(0|false|no|off)$/i.test(process.env.UVS_ENABLED?.trim() ?? '');
export const minPlayers = () => {
  const n = Number(process.env.UVS_MIN_PLAYERS);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};
export const maxRequests = () => Number(process.env.UVS_MAX_REQUESTS) || 600;

// ---------------------------------------------------------------------------------------
// Normalising (pure, unit-tested)
// ---------------------------------------------------------------------------------------

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const toSec = (iso) => {
  const ms = Date.parse(iso ?? '');
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
};

/** The event's phases in order, and its final round ({ id, ... }) or null. */
export function lastRound(event) {
  const phases = [...(event?.tournament_phases ?? [])].sort((a, b) => (a.order_in_phases ?? 0) - (b.order_in_phases ?? 0));
  for (let i = phases.length - 1; i >= 0; i--) {
    const rounds = [...(phases[i].rounds ?? [])].sort((a, b) => (a.round_number ?? 0) - (b.round_number ?? 0));
    if (rounds.length) return rounds.at(-1);
  }
  return null;
}

const ROUND_TIMES = ['end_datetime', 'ended_at', 'completed_at', 'finished_at', 'start_datetime', 'started_at'];

/** When the event ended: its last round's timestamp if it has one, else the start (UVS's end_datetime is an estimate). */
export function endDateOf(event) {
  const round = lastRound(event);
  for (const k of ROUND_TIMES) {
    const t = toSec(round?.[k]);
    if (t) return t;
  }
  return toSec(event?.start_datetime);
}

/** The top cut: top_cut_size, else 2^(rounds) of a final single-elimination phase, else 0. */
export function topCutOf(event) {
  if (num(event?.top_cut_size) > 0) return event.top_cut_size;
  const phases = event?.tournament_phases ?? [];
  const last = [...phases].sort((a, b) => (a.order_in_phases ?? 0) - (b.order_in_phases ?? 0)).at(-1);
  if (phases.length > 1 && /ELIMINATION/i.test(last?.round_type ?? '')) {
    const n = last.number_of_rounds ?? last.rounds?.length ?? 0;
    if (n > 0 && n <= 8) return 2 ** n;
  }
  return 0;
}

const TEAM = /\b([2-9]v[2-9]|teams?|trios|duos|free[- ]for[- ]all|ffa)\b/i;

/** Whether a listed event is one we keep: finished, Constructed, with games played (2+ players, rounds), big enough, not a test or team event. */
export function qualifies(event, min = minPlayers()) {
  return (
    Boolean(event) &&
    /^constructed$/i.test(event.gameplay_format?.name ?? '') &&
    (num(event.starting_player_count) ?? 0) >= Math.max(2, min) &&
    (event.settings?.event_lifecycle_status ?? 'EVENT_FINISHED') === 'EVENT_FINISHED' &&
    !event.is_test_event &&
    !event.settings?.is_team_event &&
    !TEAM.test(event.name ?? '') && // team events aren't always flagged as such
    (num(event.settings?.maximum_number_of_players_in_match) ?? 2) <= 2 &&
    !event.finished_without_rounds_played &&
    Boolean(lastRound(event))
  );
}

/** One standing from the standings call, in TopDeck's shape (no decklists). */
export function normalizeStanding(r, i) {
  const u = r?.user_event_status ?? {};
  return {
    standing: num(r?.rank) ?? i + 1,
    name: u.best_identifier ?? r?.player?.best_identifier ?? 'Unknown player',
    id: r?.player?.id != null ? String(r.player.id) : null,
    leader: u.deck_defining_card?.name ?? null,
    wins: num(u.matches_won) ?? 0,
    losses: num(u.matches_lost) ?? 0,
    draws: num(u.matches_drawn) ?? 0,
    decklist: null,
    deckObj: null,
  };
}

const NEAR_KM = 50;
/** Rough distance in km between two points (an equirectangular approximation: fine at this scale). */
function km(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const x = (lon2 - lon1) * rad * Math.cos(((lat1 + lat2) / 2) * rad);
  const y = (lat2 - lat1) * rad;
  return Math.hypot(x, y) * 6371;
}

/**
 * The organising store's country (an ISO code, "SG"), when the event was at the store: no other
 * address given, or the venue within 50 km of it. store.country is the organiser's home, so a
 * Regional a US company runs in Germany doesn't get it.
 */
export function storeCountry(event) {
  const s = event?.store;
  if (!s?.country) return null;
  if (!event.event_address_override) return s.country;
  const pts = [event.latitude, event.longitude, s.latitude, s.longitude];
  return pts.every((v) => num(v) !== null) && km(...pts) <= NEAR_KM ? s.country : null;
}

/** The venue's country: from its address, else the store's when the event was there (null online). */
export function venueCountry(event) {
  if (event?.event_is_online) return null;
  return countryFromAddress(event.event_address_override || event.full_address || '') ?? storeCountry(event);
}

/** One event (from the list) and its final standings, as a tournament row like TopDeck's. */
export function normalizeEvent(event, standings = []) {
  const rows = standings.map(normalizeStanding).sort((a, b) => a.standing - b.standing);
  return {
    tid: `uvs-${event.id}`,
    source: 'uvs',
    uvsId: event.id,
    name: event.name ?? 'Unnamed tournament',
    startDate: toSec(event.start_datetime),
    endDate: endDateOf(event),
    country: venueCountry(event),
    state: null,
    city: null,
    online: Boolean(event.event_is_online),
    latitude: num(event.latitude),
    longitude: num(event.longitude),
    topCut: topCutOf(event),
    swissRounds: null,
    players: rows.length || num(event.starting_player_count) || 0,
    standings: rows,
  };
}

// --- TopDeck duplicates -----------------------------------------------------------------

// Filler, and the words every weekly local shares ("Wednesday Nexus Night"), so they don't make names match
const FILLER = new Set(
  ('riftbound tcg the of and a at in de la le el tournament event championship championships nexus night nights weekly ' +
    'monday tuesday wednesday weds thursday friday saturday sunday morning afternoon evening summoner skirmish ii bo1 bo3 constructed')
    .split(' '),
);

// Names seen lately and their normalised form: the duplicate check compares the same TopDeck
// names with thousands of UVS ones
const normalized = new Map();

/** A name for comparing: lowercase, no accents or punctuation, without filler words like "riftbound". */
export function normalizeName(name) {
  const key = String(name ?? '');
  let out = normalized.get(key);
  if (out === undefined) {
    out = normalizeNameNow(key);
    if (normalized.size >= 20_000) normalized.clear();
    normalized.set(key, out);
  }
  return out;
}

function normalizeNameNow(name) {
  return String(name ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .filter((w) => w && !FILLER.has(w))
    .join(' ');
}

/**
 * Two names are similar when, normalised, they're the same or share at least two words that make
 * up most (60%) of the longer one. Not "one contains the other": dozens of locals a day are
 * called "Nexus Night", and "Super Nexus Night - Regional Championship Europe" isn't the Regional.
 */
export function similarNames(a, b) {
  const x = normalizeName(a);
  const y = normalizeName(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const wx = new Set(x.split(' '));
  const wy = new Set(y.split(' '));
  const shared = [...wx].filter((w) => wy.has(w)).length;
  return shared >= 2 && shared / Math.max(wx.size, wy.size) >= 0.6;
}

// The player-count match is only for events this big: a Sunday has many 16-20 player locals
// worldwide, so smaller counts match by chance
const COUNT_MATCH_MIN = 64;

/**
 * Whether TopDeck has this UVS event too: a TopDeck tournament whose start or end is within a
 * day of it, with a similar name and a player count within a quarter (or 4), or (for events of 64+
 * players) the same player count give or take 2.
 */
export function isDuplicate(uvs, topdeckRows) {
  const at = [uvs.startDate, uvs.endDate].filter((d) => typeof d === 'number');
  if (!at.length) return false;
  return topdeckRows.some((t) => {
    const dates = [t.startDate, t.endDate].filter((d) => typeof d === 'number');
    if (!dates.some((d) => at.some((u) => Math.abs(d - u) <= DAY))) return false;
    const players = uvs.players ?? 0;
    const diff = Math.abs((t.players ?? 0) - players);
    if (similarNames(uvs.name, t.name) && diff <= Math.max(4, players / 4)) return true;
    return players >= COUNT_MATCH_MIN && diff <= 2;
  });
}

// --- Windows ----------------------------------------------------------------------------

/** The 7-day windows [start, end] (unix seconds) from HISTORY_START to now, newest first. */
export function windows(nowSec) {
  const out = [];
  for (let start = HISTORY_START; start < nowSec; start += WINDOW_DAYS * DAY) out.push([start, Math.min(start + WINDOW_DAYS * DAY, nowSec)]);
  return out.reverse();
}

/** The windows to list (newest first): never listed, unfinished, or last listed before they had settled. */
export function dueWindows(cache, nowSec) {
  return windows(nowSec).filter(([start, end]) => {
    const w = cache.windows?.[start];
    if (!w?.done) return true;
    const fetched = toSec(w.fetchedAt) ?? 0;
    return fetched < end + REFRESH_DAYS * DAY || w.end < end;
  });
}


// ---------------------------------------------------------------------------------------
// One sync at a time
// ---------------------------------------------------------------------------------------

// A refresh holds data/uvs/.lock (its process id), so the server's scheduled refresh and a
// manual `npm run tournaments:uvs` never write the cache at the same time: the second one
// returns 'busy'. A lock left by a process that's gone is taken over.
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
};
const held = new Set(); // dirs this process is syncing
export async function lock(dir) {
  const file = path.join(dir, '.lock');
  if (held.has(file)) return null;
  await mkdir(dir, { recursive: true });
  try {
    await writeFile(file, String(process.pid), { flag: 'wx' });
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
    const pid = Number(await readFile(file, 'utf8').catch(() => ''));
    if (pid && pid !== process.pid && alive(pid)) return null;
    await writeFile(file, String(process.pid));
  }
  held.add(file);
  return () => {
    held.delete(file);
    return unlink(file).catch(() => {});
  };
}

// ---------------------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const iso = (sec) => new Date(sec * 1000).toISOString().replace('.000Z', 'Z');
const SAVE_EVERY = 500; // new tournaments between saves while standings come in

class BudgetSpent extends Error {}

/**
 * Refresh the UVS cache (data/uvs/, see uvsStore.js): standings still to fetch, then the due
 * windows newest first (each window's list, then its new events' standings), until
 * `requestCap` requests. Never throws for API problems: returns what happened and keeps what
 * was fetched. Status 'busy' when another refresh holds the cache.
 */
export async function refreshUvs({
  log = console.log,
  fetchImpl = fetch,
  dir = UVS_DIR,
  legacyFile = LEGACY_FILE,
  topdeckRows = async () => Object.values((await loadTournaments().catch(() => null))?.tournaments ?? {}),
  now = () => Date.now(),
  gapMs = GAP_MS,
  requestCap = maxRequests(),
  min = minPlayers(),
  deadline = Infinity, // stop (saving what was fetched) at this time (ms), like reaching the cap
  signal = null, // or when this AbortSignal fires (Ctrl+C in npm run tournaments:uvs)
  progressEvery = 0, // log progress every this many requests (0: only at the end)
} = {}) {
  const unlock = await lock(dir);
  if (!unlock) {
    log('Tournaments (UVS): another sync is running, skipped');
    return { status: 'busy', requests: 0, added: 0, listed: 0 };
  }
  try {
    return await run();
  } finally {
    await unlock();
  }

  async function run() {
    const store = await openUvsStore({ dir, legacyFile, topdeckRows });
    const index = store.index;
    // A lower minimum than last time: list every window again for the smaller events
    if (min < (index.minPlayers ?? Infinity)) index.windows = {};
    index.minPlayers = min;
    let requests = 0;
    let added = 0;
    let listed = 0;
    let next = 0;
    let sinceSave = 0;

    async function call(pathname) {
      for (let attempt = 0; ; attempt++) {
        if (requests >= requestCap || now() >= deadline || signal?.aborted) throw new BudgetSpent();
        if (progressEvery && requests && requests % progressEvery === 0 && attempt === 0) {
          log(`  UVS: ${requests} requests, ${listed} events listed, ${added} new, ${Object.keys(index.pending).length} waiting for standings`);
        }
        const wait = next - now();
        if (wait > 0) await sleep(wait);
        next = now() + gapMs;
        requests++;
        let res;
        try {
          res = await fetchImpl(`${API}${pathname}`, { headers: { Accept: 'application/json', 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(60_000) });
        } catch (err) {
          if (attempt < MAX_RETRIES) {
            log(`  UVS: ${err.name === 'TimeoutError' ? 'timed out' : err.message}, trying again`);
            next = now() + gapMs * 5 * (attempt + 1);
            continue;
          }
          throw err;
        }
        if ((res.status === 429 || res.status >= 500) && attempt < MAX_RETRIES) {
          const header = res.headers?.get?.('retry-after');
          const after = header != null && Number.isFinite(Number(header)) ? Number(header) * 1000 : gapMs * 10 * 2 ** attempt;
          log(`  UVS: HTTP ${res.status}, waiting ${Math.round(after / 1000)}s`);
          next = now() + after;
          continue;
        }
        if (!res.ok) throw new Error(`UVS HTTP ${res.status}`);
        return res.json();
      }
    }

    async function fetchStandings(id) {
      const p = index.pending[id];
      const out = [];
      for (let page = 1; ; page++) {
        const body = await call(`/tournament-rounds/${encodeURIComponent(p.roundId)}/standings/paginated/?page_size=${STANDINGS_PAGE_SIZE}&page=${page}`);
        out.push(...(body?.results ?? []));
        if (!body?.next || !body?.results?.length) break;
      }
      delete index.pending[id];
      if (!out.length) {
        index.empty[id] = true;
        return;
      }
      if (await store.put(normalizeEvent(p.event, out))) added++;
      if ('store' in p.event) index.countryChecked[id] = true; // listed with its store: nothing more to learn
      if (++sinceSave >= SAVE_EVERY) {
        sinceSave = 0;
        await store.flush();
      }
    }

    // Events cached before the store's country was kept: look each one without a country up once
    async function fixCountries() {
      for (const id of Object.keys(index.events)) {
        if (index.countryChecked[id]) continue;
        const t = await store.get(`uvs-${id}`);
        if (t && !t.country && !t.online) {
          try {
            const country = venueCountry(await call(`/events/${encodeURIComponent(id)}/`));
            if (country) await store.put({ ...t, country });
          } catch (err) {
            if (err instanceof BudgetSpent) throw err;
            log(`  UVS: no details for event ${id} (${err.message})`);
          }
          if (++sinceSave >= SAVE_EVERY) {
            sinceSave = 0;
            await store.flush();
          }
        }
        index.countryChecked[id] = true;
      }
    }

    async function drainPending() {
      // Newest first, so a capped run fills in the latest results first
      const ids = Object.keys(index.pending).sort((a, b) => (index.pending[b].start ?? 0) - (index.pending[a].start ?? 0));
      for (const id of ids) await fetchStandings(id);
    }

    let status = 'complete';
    let message;
    const nowSec = Math.floor(now() / 1000);
    try {
      await drainPending();
      await fixCountries();
      for (const [start, end] of dueWindows(index, nowSec)) {
        const w = index.windows[start]?.done ? { page: 1 } : { page: 1, ...index.windows[start] };
        for (;;) {
          const body = await call(`/events/?game=${GAME_ID}&display_status=complete&start_date_after=${iso(start)}&start_date_before=${iso(end)}&page_size=${LIST_PAGE_SIZE}&page=${w.page}`);
          const results = body?.results ?? [];
          listed += results.length;
          for (const e of results) {
            if (!qualifies(e, min) || store.has(e.id) || index.empty[e.id]) continue;
            // Kept small until the standings come: what normalizeEvent needs
            index.pending[e.id] = { roundId: lastRound(e).id, start: toSec(e.start_datetime), event: slimEvent(e) };
          }
          w.page++;
          index.windows[start] = { ...w, end, done: false };
          if (!body?.next || !results.length) break;
        }
        index.windows[start] = { end, done: true, fetchedAt: new Date(now()).toISOString(), page: 1 };
        await drainPending();
        await store.flush();
      }
    } catch (err) {
      if (err instanceof BudgetSpent) status = 'partial';
      else {
        status = 'error';
        message = err.message;
      }
    }
    if (status === 'complete' && (Object.keys(index.pending).length || dueWindows(index, nowSec).some(([, end]) => end < nowSec - REFRESH_DAYS * DAY))) status = 'partial';
    index.fetchedAt = new Date(now()).toISOString();
    await store.flush();
    log(
      `Tournaments (UVS): ${requests} requests, ${listed} events listed, ${added} new, ${store.count()} cached` +
        (status === 'partial' ? '; more next run' : '') +
        (status === 'error' ? `; stopped: ${message}` : ''),
    );
    return { status, requests, added, listed, message };
  }
}

/** What normalizeEvent reads from a listed event, without the image links and settings. */
function slimEvent(e) {
  return {
    id: e.id,
    name: e.name,
    start_datetime: e.start_datetime,
    event_address_override: e.event_address_override,
    full_address: e.full_address,
    event_is_online: e.event_is_online,
    latitude: e.latitude,
    longitude: e.longitude,
    starting_player_count: e.starting_player_count,
    top_cut_size: e.top_cut_size,
    store: e.store ? { country: e.store.country, latitude: e.store.latitude, longitude: e.store.longitude } : null,
    tournament_phases: (e.tournament_phases ?? []).map((p) => ({
      order_in_phases: p.order_in_phases,
      round_type: p.round_type,
      number_of_rounds: p.number_of_rounds,
      rounds: (p.rounds ?? []).map(({ id, round_number, ...r }) => ({ id, round_number, ...Object.fromEntries(ROUND_TIMES.filter((k) => r[k]).map((k) => [k, r[k]])) })),
    })),
  };
}
