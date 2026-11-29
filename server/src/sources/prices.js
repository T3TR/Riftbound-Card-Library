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

// Which prices are shown. PokéWallet's TCGplayer data has low, mid, high and market
// prices only (no 7-day average; only Cardmarket has avg1/avg7/avg30), so TCGplayer
// uses its market price, which TCGplayer works out from recent sales. Cardmarket
// uses its low price. Normal finish first, else foil.
export const PRICE_FIELDS = { tcgplayer: 'market', cardmarket: 'low' };

const isFinish = (f) => (p) => String(p.finish).toLowerCase() === f;
function pick(prices = [], field) {
  for (const p of [prices.find(isFinish('normal')), prices.find(isFinish('foil')), ...prices]) {
    if (p && num(p[field]) !== null) return { price: num(p[field]), finish: p.finish ?? null };
  }
  return { price: null, finish: null };
}

/**
 * One API result -> the compact row we cache (null for sealed products and odd
 * rows). Every price field is kept, so the choice of field can change without
 * fetching again.
 */
export function normalizeResult(result) {
  const info = result?.card_info ?? {};
  if (!info.set_code || !info.card_number) return null;
  if (info.product_type && info.product_type !== 'card') return null;
  const tcg = (result.tcgplayer?.prices ?? []).map((p) => ({
    finish: p.sub_type_name ?? null,
    market: num(p.market_price),
    low: num(p.low_price),
    mid: num(p.mid_price),
    high: num(p.high_price),
  }));
  const cm = (result.cardmarket?.prices ?? []).map((p) => ({
    finish: p.variant_type ?? null,
    low: num(p.low),
    trend: num(p.trend),
    avg: num(p.avg),
    avg1: num(p.avg1),
    avg7: num(p.avg7),
    avg30: num(p.avg30),
  }));
  const updated = [...(result.tcgplayer?.prices ?? []), ...(result.cardmarket?.prices ?? [])].map((p) => p.updated_at).filter(Boolean);
  return {
    key: priceKey(info.set_code, info.card_number),
    name: info.name ?? null,
    tcg,
    cm,
    tcgplayerUrl: result.tcgplayer?.url ?? null,
    cardmarketUrl: result.cardmarket?.product_url ?? null,
    updatedAt: updated.sort().pop() ?? null,
  };
}

/** A foil-finish price, or null when the product has none. */
const foilPrice = (prices = [], field) => num(prices.find(isFinish('foil'))?.[field]);

/**
 * The shown prices of a cached row (rows cached before raw fields were kept: their stored
 * pick): the normal finish's (else the foil's), plus the foil finish's own for foil copies.
 */
export function rowPrices(row) {
  if (!row.tcg && !row.cm) return { usd: row.usd ?? null, usdFinish: row.usdFinish ?? null, eur: row.eur ?? null, eurFinish: row.eurFinish ?? null, usdFoil: null, eurFoil: null };
  const t = pick(row.tcg, PRICE_FIELDS.tcgplayer);
  const c = pick(row.cm, PRICE_FIELDS.cardmarket);
  return { usd: t.price, usdFinish: t.finish, eur: c.price, eurFinish: c.finish, usdFoil: foilPrice(row.tcg, PRICE_FIELDS.tcgplayer), eurFoil: foilPrice(row.cm, PRICE_FIELDS.cardmarket) };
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
  // The promo products, for matchPromoPrice
  index.promoRows = [...index].filter(([key]) => promoSetOf(key)).map(([, rows]) => rows);
  return index;
}

// PokéWallet's promo products: TCGplayer's "Organized Play Promotional Cards" (OPP), "Promotional
// Cards" (PR), "Judge Promotional Cards" (JDG), product sets (Secret Garden, K/DA Couture, T1),
// and Cardmarket's promo lines (PROMO-RIFT, Project K promos)
const PROMO_PRICE_SETS = ['OPP', 'PR', 'PRK', 'PROMO', 'JDG', 'NNP', 'SGN', 'T1S', 'T1A', 'RXK/DA', 'KDA', 'W26'];
const PRODUCT_LINES = { SGN: 'SGN', T1S: 'T1S', T1A: 'T1A', 'RXK/DA': 'KDA', KDA: 'KDA', W26: 'W26' };
const promoSetOf = (key) => PROMO_PRICE_SETS.find((s) => String(key).startsWith(`${s}-`)) ?? null;
const numberPart = (key) => String(key).replace(/^[^-]+-/, '').replace(/^RIFT-/, '');
const bareNumber = (n) => String(n).toUpperCase().split('/')[0].replace(/[^0-9]/g, '').replace(/^0+/, '');

/**
 * Which of PokéWallet's promo product lines a promo printing belongs to, most likely first:
 * its own set for product exclusives (Secret Garden, K/DA, T1), Judge cards, then TCGplayer's
 * organized play line (Nexus Nights, prize walls), then the general promo lines.
 */
export function promoLines(card) {
  const set = card.set?.set_id ?? '';
  const kinds = card.metadata?.promo_kinds ?? [];
  const lines = [];
  if (set === 'KDA') lines.push('RXK/DA');
  if (['SGN', 'T1S', 'T1A', 'W26'].includes(set)) lines.push(set);
  if (kinds.includes('judge')) lines.push('JDG');
  if (kinds.some((k) => /^(nexus|regional|summoner|champion|top-|attendee|convergence)/.test(k))) lines.push('OPP');
  lines.push('PR', 'OPP', 'PROMO', 'PRK', 'NNP');
  return [...new Set(lines)];
}

/**
 * The price row for a promo printing: a promo product with the card's name, the likeliest
 * product line first (promoLines), then the same collector number. Never the standard
 * printing's row (it shares the number). null when PokéWallet has none.
 */
export function matchPromoPrice(card, index) {
  const name = cardNameKey(card.name);
  const lines = promoLines(card);
  const ourNumber = bareNumber(numberPart(codeKey(card.public_code)));
  let best = null;
  for (const rows of index.promoRows ?? []) {
    for (const r of rows) {
      if (cardNameKey(r.name) !== name) continue;
      const line = promoSetOf(r.key);
      // A product exclusive's line (Secret Garden, K/DA, T1, Worlds) prices that product's printings only
      if (PRODUCT_LINES[line] && PRODUCT_LINES[line] !== (card.set?.set_id ?? '')) continue;
      const rank = lines.indexOf(line);
      const score = (rank === -1 ? 0 : 10 * (lines.length - rank)) + (bareNumber(numberPart(r.key)) === ourNumber ? 2 : 0);
      if (!best || score > best.score) best = { r, score };
    }
  }
  return best?.r ?? null;
}

/**
 * The price row for one of our printings: same set + number; when several products
 * share that number, the one whose name matches ours. Promo printings: matchPromoPrice.
 */
export function matchPrice(card, index) {
  if (card.metadata?.promo) return matchPromoPrice(card, index);
  const rows = index.get(codeKey(card.public_code));
  if (!rows?.length) return null;
  if (rows.length === 1) return rows[0];
  const ours = cardNameKey(card.name);
  return rows.find((r) => cardNameKey(r.name) === ours) ?? rows[0];
}

/** The price fields merged into the card payload, or null. A foil-only printing shows its foil price. */
export function priceFields(card, index) {
  const row = matchPrice(card, index);
  if (!row) return null;
  let { usd, usdFinish, eur, eurFinish, usdFoil, eurFoil } = rowPrices(row);
  if (card.metadata?.foil_only) {
    if (usdFoil !== null) [usd, usdFinish] = [usdFoil, 'Foil'];
    if (eurFoil !== null) [eur, eurFinish] = [eurFoil, 'foil'];
  }
  if (usd === null && eur === null && !row.tcgplayerUrl && !row.cardmarketUrl) return null;
  return { usd, usdFinish, eur, eurFinish, usdFoil, eurFoil, tcgplayerUrl: row.tcgplayerUrl, cardmarketUrl: row.cardmarketUrl };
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
    if (err.code === 'ENOENT') return { version: CACHE_VERSION, fetchedAt: null, queries: {} };
    throw err;
  }
}

async function savePrices(cache, file) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify(cache), 'utf8');
  await rename(tmp, file);
}

// Searches cached before rows kept every price field (version 1) are due again, so
// the shown price fields can be derived; their old prices show until then.
const CACHE_VERSION = 2;
const isStale = (s, now, maxAge) => !s?.fetchedAt || s.stale || now - Date.parse(s.fetchedAt) > maxAge;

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
    if (c.metadata?.promo ? matchPromoPrice(c, index) : index.has(codeKey(c.public_code))) continue;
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
  if ((cache.version ?? 1) < CACHE_VERSION) {
    for (const s of Object.values(cache.queries)) s.stale = true;
    cache.version = CACHE_VERSION;
  }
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
