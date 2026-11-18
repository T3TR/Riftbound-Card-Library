// Card prices from PokéWallet (https://pokewallet.io/api-docs/riftbound):
// TCGplayer (USD) and Cardmarket (EUR), refreshed daily upstream.
//
// Needs POKEWALLET_API_KEY (in .env). Without it, prices are simply off.
//
// Free plan (100 requests/hour, 1,000/day): only /rft/search and /rft/cards/:id
// return prices, so prices come from two passes of searches (100 results a page):
//   1. Card-number prefixes. A 2-character query matches card numbers that start
//      with it, ignoring leading zeros ("27" finds 027/264 and 270-279), so the
//      prefixes come from our own numbers: "10".."99", "00" for 001-009, and
//      "SP", "R0", "T0" for special, rune and token codes (about 95 searches).
//   2. By name, for any printing the number pass didn't find.
// Each search is cached with its own fetch time in data/prices.json. Each run
// refreshes the searches older than maxAge, missing ones first and then the
// oldest, up to its request budget (or the API's hourly limit); the next run
// carries on, so the cache keeps rolling. A daily cap keeps under 1,000/day.
//
// Prices are matched to our printings by set code + collector number
// ("VEN" + "001/166" <-> our public code "VEN-001/166"), and by name when several
// products share a number.

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cardNameKey } from '../catalog.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PRICES_FILE = path.resolve(__dirname, '../../../data/prices.json');
const API = 'https://api.pokewallet.io/rft';
const USER_AGENT = 'riftbound-card-library (personal project)';

export const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 100; // API maximum for /search
const REQUEST_GAP_MS = 1200;
const DEFAULT_BUDGET = 90; // requests per refresh run: stays under the Free plan's 100/hour
const DAILY_BUDGET = 900; // requests per UTC day: stays under the Free plan's 1,000/day
const KEEP_IN_RESERVE = 3; // stop when the API says this few requests are left this hour

export const getApiKey = () => process.env.POKEWALLET_API_KEY?.trim() || null;

// ---------------------------------------------------------------------------------
// Searches
// ---------------------------------------------------------------------------------

const numberOf = (card) => String(card.public_code ?? '').split('-').slice(1).join('-').toUpperCase();

/**
 * The number searches that cover our printings: the first two characters of each
 * card number without leading zeros ("030a/298" -> "30", "SP1/005" -> "SP"), and
 * "00" for one-digit numbers. Derived from the cards, so new sets need no change.
 */
export function numberQueries(cards = []) {
  const set = new Set();
  for (const c of cards) {
    const two = numberOf(c).replace(/^0+/, '').slice(0, 2);
    set.add(/^(\d\d|[A-Z][A-Z0-9])$/.test(two) ? two : '00'); // "7a/298" is a one-digit number
  }
  return [...set].sort();
}

/** Name search for a card: "Draven, Vanquisher (Alternate Art)" -> "Draven Vanquisher". */
export function nameQuery(name) {
  return String(name ?? '')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/[,–—]/g, ' ')
    .replace(/\s-\s/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

// ---------------------------------------------------------------------------------
// Normalising and matching
// ---------------------------------------------------------------------------------

/** ("ogn", "030a/298") -> "OGN-030A/298" */
export const priceKey = (setCode, number) => `${String(setCode ?? '').trim()}-${String(number ?? '').trim()}`.toUpperCase().replace(/\s+/g, '');
/** "OGN-030a/298" -> "OGN-030A/298" */
export const codeKey = (publicCode) => String(publicCode ?? '').toUpperCase().replace(/\s+/g, '');

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** TCGplayer: the Normal finish's market price, else another finish's; then mid, then low. */
function pickTcg(prices = []) {
  const normal = prices.find((p) => String(p.sub_type_name).toLowerCase() === 'normal');
  const candidates = [normal, ...prices].filter(Boolean);
  for (const field of ['market_price', 'mid_price', 'low_price']) {
    const p = candidates.find((x) => num(x[field]) !== null);
    if (p) return { price: num(p[field]), finish: p.sub_type_name ?? null, updatedAt: p.updated_at ?? null };
  }
  return null;
}

/** Cardmarket: the normal finish's trend price (else average, else low), else the foil's. */
function pickCm(prices = []) {
  const byFinish = (f) => prices.find((p) => String(p.variant_type).toLowerCase() === f);
  for (const p of [byFinish('normal'), byFinish('foil'), ...prices].filter(Boolean)) {
    for (const field of ['trend', 'avg', 'low']) {
      if (num(p[field]) !== null) return { price: num(p[field]), finish: p.variant_type ?? null, updatedAt: p.updated_at ?? null };
    }
  }
  return null;
}

/** One API result -> the compact row we cache (null for sealed products and odd rows). */
export function normalizeResult(result) {
  const info = result?.card_info ?? {};
  if (!info.set_code || !info.card_number) return null;
  if (info.product_type && info.product_type !== 'card') return null;
  const tcg = result.tcgplayer ? pickTcg(result.tcgplayer.prices) : null;
  const cm = result.cardmarket ? pickCm(result.cardmarket.prices) : null;
  return {
    key: priceKey(info.set_code, info.card_number),
    name: info.name ?? null,
    usd: tcg?.price ?? null,
    usdFinish: tcg?.finish ?? null,
    eur: cm?.price ?? null,
    eurFinish: cm?.finish ?? null,
    tcgplayerUrl: result.tcgplayer?.url ?? null,
    cardmarketUrl: result.cardmarket?.product_url ?? null,
    updatedAt: [tcg?.updatedAt, cm?.updatedAt].filter(Boolean).sort().pop() ?? null,
  };
}

/** Map(key -> rows) from the cached searches (all of them, or `only` these), fresh rows first. */
export function buildPriceIndex(cache, { only } = {}) {
  const index = new Map();
  const searches = Object.entries(cache?.queries ?? {})
    .filter(([q]) => !only || only.has(q))
    .map(([, v]) => v)
    .sort((a, b) => String(b.fetchedAt).localeCompare(String(a.fetchedAt)));
  for (const s of searches) {
    for (const row of s.rows ?? []) {
      const list = index.get(row.key) ?? [];
      if (!list.some((r) => r.name === row.name && r.tcgplayerUrl === row.tcgplayerUrl)) list.push(row);
      index.set(row.key, list);
    }
  }
  return index;
}

/**
 * The price row for one of our printings: same set + number; when several products
 * share that number, the one whose name matches ours.
 */
export function matchPrice(card, index) {
  const rows = index.get(codeKey(card.public_code));
  if (!rows?.length) return null;
  if (rows.length === 1) return rows[0];
  const ours = cardNameKey(card.name);
  return rows.find((r) => cardNameKey(r.name) === ours) ?? rows[0];
}

/** The price fields merged into the card payload, or null. */
export function priceFields(card, index) {
  const row = matchPrice(card, index);
  if (!row || (row.usd === null && row.eur === null && !row.tcgplayerUrl && !row.cardmarketUrl)) return null;
  const { usd, usdFinish, eur, eurFinish, tcgplayerUrl, cardmarketUrl } = row;
  return { usd, usdFinish, eur, eurFinish, tcgplayerUrl, cardmarketUrl };
}

/** How many of our printings matched a product and how many have a price (logs, /api/meta). */
export function matchStats(cards, index) {
  let matched = 0;
  let priced = 0;
  for (const c of cards) {
    const f = priceFields(c, index);
    if (f) matched++;
    if (f && (f.usd !== null || f.eur !== null)) priced++;
  }
  return { total: cards.length, matched, priced };
}

// ---------------------------------------------------------------------------------
// Cache
// ---------------------------------------------------------------------------------

export async function loadPrices(file = PRICES_FILE) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return { version: 1, fetchedAt: null, queries: {} };
    throw err;
  }
}

async function savePrices(cache, file) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify(cache), 'utf8');
  await rename(tmp, file);
}

const isStale = (s, now, maxAge) => !s?.fetchedAt || now - Date.parse(s.fetchedAt) > maxAge;

/** The searches due: never fetched first, then the oldest; only those older than maxAge. */
export function dueQueries(cache, queries, now = Date.now(), { force = false, maxAge = MAX_AGE_MS } = {}) {
  const at = (q) => cache.queries?.[q]?.fetchedAt ?? '';
  return queries.filter((q) => force || isStale(cache.queries?.[q], now, maxAge)).sort((a, b) => at(a).localeCompare(at(b)));
}

/** Name searches for the printings that the number searches didn't find. */
export function nameQueries(cards, cache, numbers) {
  const index = buildPriceIndex(cache, { only: new Set(numbers) });
  const names = new Set();
  for (const c of cards) {
    if (index.has(codeKey(c.public_code))) continue;
    const q = nameQuery(c.name);
    if (q.length >= 2) names.add(q);
  }
  return [...names].sort();
}

// ---------------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const utcDay = (t) => new Date(t).toISOString().slice(0, 10);

class BudgetExhausted extends Error {}

/**
 * Refresh the searches that are due, within this run's request budget and the
 * daily cap. Never throws for API problems: returns what happened, and keeps
 * everything fetched so far.
 * @returns {Promise<{ status: 'disabled'|'complete'|'partial'|'error', requests: number, refreshed: string[], message?: string }>}
 */
export async function refreshPrices({
  cards = [],
  key = getApiKey(),
  log = console.log,
  force = false,
  maxAge = MAX_AGE_MS,
  budget = DEFAULT_BUDGET,
  dailyBudget = DAILY_BUDGET,
  fetchImpl = fetch,
  gapMs = REQUEST_GAP_MS,
  file = PRICES_FILE,
  now = () => Date.now(),
} = {}) {
  if (!key) return { status: 'disabled', requests: 0, refreshed: [] };
  const cache = await loadPrices(file);
  cache.queries ??= {};
  if (cache.usage?.day !== utcDay(now())) cache.usage = { day: utcDay(now()), requests: 0 };

  let requests = 0;
  const refreshed = [];
  let status = 'complete';
  let message;

  async function get(url) {
    if (requests >= budget) throw new BudgetExhausted('request budget for this run used up');
    if (cache.usage.requests >= dailyBudget) throw new BudgetExhausted('daily request budget used up');
    if (requests > 0) await sleep(gapMs);
    requests++;
    cache.usage.requests++;
    const res = await fetchImpl(url, {
      headers: { 'X-API-Key': key, Accept: 'application/json', 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 429) throw new BudgetExhausted('PokéWallet rate limit reached');
    if (res.status === 401 || res.status === 403) throw new Error(`PokéWallet refused the API key (HTTP ${res.status})`);
    if (!res.ok) throw new Error(`PokéWallet HTTP ${res.status}`);
    const body = await res.json();
    const left = Number(res.headers?.get?.('x-ratelimit-remaining-hour') ?? NaN);
    if (Number.isFinite(left) && left <= KEEP_IN_RESERVE) budget = requests; // stop after this one
    return body;
  }

  /** Every page of one search, as cache rows. */
  async function search(q) {
    const rows = [];
    let truncated = false;
    for (let page = 1; ; page++) {
      const body = await get(`${API}/search?q=${encodeURIComponent(q)}&limit=${PAGE_SIZE}&page=${page}`);
      truncated ||= Boolean(body.metadata?.truncated);
      for (const result of body.results ?? []) {
        const row = normalizeResult(result);
        if (row) rows.push(row);
      }
      if (page >= (body.pagination?.total_pages ?? 1)) return { rows, truncated };
    }
  }

  const truncated = [];
  async function run(queue) {
    for (const q of queue) {
      const r = await search(q);
      cache.queries[q] = { fetchedAt: new Date(now()).toISOString(), rows: r.rows, ...(r.truncated ? { truncated: true } : {}) };
      if (r.truncated) truncated.push(q);
      refreshed.push(q);
      await savePrices(cache, file); // resumable: progress is kept after every search
    }
  }

  // One queue: searches never fetched come first, then the oldest. The name
  // searches are only known once every number search has run at least once.
  const numbers = numberQueries(cards);
  const numbersDone = () => numbers.every((q) => cache.queries[q]?.fetchedAt);
  let names = null;
  try {
    if (numbersDone()) names = nameQueries(cards, cache, numbers);
    await run(dueQueries(cache, [...numbers, ...(names ?? [])], now(), { force, maxAge }));
    if (!names && numbersDone()) {
      names = nameQueries(cards, cache, numbers); // the number searches just finished their first round
      await run(dueQueries(cache, names, now(), { force, maxAge }));
    }
  } catch (err) {
    status = err instanceof BudgetExhausted ? 'partial' : 'error';
    message = err.message;
  }
  if (truncated.length) log(`  prices: the API truncated ${truncated.length} searches (${truncated.join(', ')}); name searches cover what they missed`);

  if (names) {
    // Drop searches no longer needed (e.g. names the number searches now find).
    const wanted = new Set([...numbers, ...names]);
    for (const q of Object.keys(cache.queries)) if (!wanted.has(q)) delete cache.queries[q];
  }
  if (status === 'complete' && (refreshed.length || !cache.fetchedAt)) cache.fetchedAt = new Date(now()).toISOString();
  await savePrices(cache, file);
  if (requests || status !== 'complete') {
    log(
      `Prices: ${refreshed.length} searches refreshed in ${requests} requests` +
        (status === 'partial' ? `; more due (${message}), continuing next hour` : '') +
        (status === 'error' ? `; stopped: ${message}` : ''),
    );
  }
  return { status, requests, refreshed, message };
}
