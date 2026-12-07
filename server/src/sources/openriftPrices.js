// Card prices from OpenRift (https://openrift.app/developers): TCGplayer's market price (USD) and
// Cardmarket's low price (EUR) for every printing, promos and foils included, in one request a
// day (GET /api/v1/prices; no key, ETag-cached, OpenRift refreshes them daily).
//
// They're the main prices; PokéWallet (prices.js) fills in what OpenRift has no price for. Each of
// our printings knows its OpenRift printings (card.metadata.openrift = { normal, foil } ids, set by
// the card sync), so a price is always the exact printing's: a promo's own price, a foil copy's
// foil price. The store links come from GET /api/v1/prices/links (product ids; we build plain
// TCGplayer and Cardmarket product links from them, not OpenRift's referral links).
//
// Kept in data/openrift-prices.json: a refresh that fails keeps the last prices.

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const OPENRIFT_PRICES_FILE = path.resolve(__dirname, '../../../data/openrift-prices.json');
const API = 'https://openrift.app/api/v1';
const USER_AGENT = 'rbdb (personal project)';
export const OPENRIFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const cents = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) / 100 : null);
export const tcgplayerProductUrl = (id) => `https://www.tcgplayer.com/product/${id}`;
export const cardmarketProductUrl = (id) => `https://www.cardmarket.com/en/Riftbound/Products?idProduct=${id}`;

/**
 * Compact what OpenRift sends: { prices: { id: { tcg, cm } } } in cents (TCGplayer market,
 * Cardmarket low), { links: { id: { tcg, cm } } } product ids.
 */
export function compactPrices(body) {
  const out = {};
  for (const [id, p] of Object.entries(body?.prices ?? {})) {
    const row = {};
    if (typeof p?.tcgplayer === 'number') row.tcg = p.tcgplayer;
    if (typeof p?.cardmarket === 'number') row.cm = p.cardmarket;
    if (Object.keys(row).length) out[id] = row;
  }
  return out;
}
export function compactLinks(body) {
  const out = {};
  for (const [id, l] of Object.entries(body?.links ?? {})) {
    const row = {};
    if (l?.tcgplayer?.available !== false && l?.tcgplayer?.productId) row.tcg = l.tcgplayer.productId;
    if (l?.cardmarket?.available !== false && l?.cardmarket?.productId) row.cm = l.cardmarket.productId;
    if (Object.keys(row).length) out[id] = row;
  }
  return out;
}

/**
 * One printing's prices from OpenRift: { usd, eur, usdFoil, eurFoil, tcgplayerUrl, cardmarketUrl }
 * (null where OpenRift has none), or null when it has nothing for the printing. A printing only
 * made in foil (no normal OpenRift printing, or foil_only) shows its foil price as its price.
 */
export function openriftFields(card, data) {
  const ids = card?.metadata?.openrift;
  if (!ids || !data) return null;
  const n = ids.normal ? data.prices?.[ids.normal] : null;
  const f = ids.foil ? data.prices?.[ids.foil] : null;
  const foilOnly = Boolean(card.metadata?.foil_only) || !ids.normal;
  const pick = (k) => cents((foilOnly ? f : n)?.[k]);
  const out = {
    usd: pick('tcg'),
    eur: pick('cm'),
    usdFoil: cents(f?.tcg),
    eurFoil: cents(f?.cm),
    usdFinish: foilOnly ? 'Foil' : 'Normal',
    eurFinish: foilOnly ? 'foil' : 'normal',
  };
  const ln = (ids.normal && data.links?.[ids.normal]) || {};
  const lf = (ids.foil && data.links?.[ids.foil]) || {};
  const tcgId = ln.tcg ?? lf.tcg;
  const cmId = ln.cm ?? lf.cm;
  out.tcgplayerUrl = tcgId ? tcgplayerProductUrl(tcgId) : null;
  out.cardmarketUrl = cmId ? cardmarketProductUrl(cmId) : null;
  const any = [out.usd, out.eur, out.usdFoil, out.eurFoil].some((v) => v !== null);
  return any || out.tcgplayerUrl || out.cardmarketUrl ? out : null;
}

/**
 * A printing's shown prices: OpenRift's where it has them (the exact printing), PokéWallet's
 * (`pw`, prices.js priceFields) only for what's missing, market by market. Links: the plain
 * TCGplayer / Cardmarket product page of the exact printing from OpenRift's product ids (not
 * OpenRift's referral links), else PokéWallet's product page (a guess for some promos).
 * `usdSource` / `eurSource` say where each price came from. null when neither has anything.
 */
export function mergePrices(or, pw) {
  if (!or && !pw) return null;
  const take = (a, b) => (a !== null && a !== undefined ? a : b ?? null);
  const usdFromOr = or?.usd !== null && or?.usd !== undefined;
  const eurFromOr = or?.eur !== null && or?.eur !== undefined;
  return {
    usd: take(or?.usd, pw?.usd),
    usdFinish: usdFromOr ? or.usdFinish : pw?.usdFinish ?? null,
    eur: take(or?.eur, pw?.eur),
    eurFinish: eurFromOr ? or.eurFinish : pw?.eurFinish ?? null,
    usdFoil: take(or?.usdFoil, pw?.usdFoil),
    eurFoil: take(or?.eurFoil, pw?.eurFoil),
    tcgplayerUrl: or?.tcgplayerUrl ?? pw?.tcgplayerUrl ?? null,
    cardmarketUrl: or?.cardmarketUrl ?? pw?.cardmarketUrl ?? null,
    usdSource: usdFromOr ? 'openrift' : pw?.usd !== null && pw?.usd !== undefined ? 'pokewallet' : null,
    eurSource: eurFromOr ? 'openrift' : pw?.eur !== null && pw?.eur !== undefined ? 'pokewallet' : null,
  };
}

/**
 * The printings PokéWallet is still needed for: those OpenRift has no TCGplayer or no Cardmarket
 * price for (so a PokéWallet guess never stands in for an exact OpenRift price).
 */
export const needsPokewallet = (card, data) => {
  const f = openriftFields(card, data);
  return !f || f.usd === null || f.eur === null;
};

export async function loadOpenriftPrices(file = OPENRIFT_PRICES_FILE) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

/**
 * Refresh data/openrift-prices.json when it's over a day old (or `force`): the prices, and the
 * product links. ETag-cached. Never throws for network problems: the last prices are kept.
 * Returns { status: 'fresh' | 'updated' | 'unchanged' | 'offline' | 'error', priced?, message? }.
 */
export async function refreshOpenriftPrices({ log = console.log, fetchImpl = fetch, file = OPENRIFT_PRICES_FILE, now = () => Date.now(), maxAge = OPENRIFT_MAX_AGE_MS, force = false } = {}) {
  const prev = await loadOpenriftPrices(file);
  if (!force && prev?.fetchedAt && now() - Date.parse(prev.fetchedAt) < maxAge) return { status: 'fresh' };
  const get = async (pathname, etag) => {
    const res = await fetchImpl(`${API}${pathname}`, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...(etag ? { 'If-None-Match': etag } : {}) }, signal: AbortSignal.timeout(90_000) });
    if (res.status === 304) return { unchanged: true };
    if (!res.ok) throw new Error(`OpenRift prices: HTTP ${res.status}`);
    return { body: await res.json(), etag: res.headers?.get?.('etag') ?? null };
  };
  let prices;
  let links;
  try {
    prices = await get('/prices', prev?.etag);
    links = await get('/prices/links', prev?.linksEtag);
  } catch (err) {
    const offline = !/HTTP/.test(err.message);
    log(`Prices (OpenRift): ${offline ? `unreachable (${err.message})` : err.message}; keeping the last ${Object.keys(prev?.prices ?? {}).length}`);
    return { status: offline ? 'offline' : 'error', message: err.message };
  }
  const data = {
    version: 1,
    source: `${API.replace('/api/v1', '')}/developers`,
    fetchedAt: new Date(now()).toISOString(),
    etag: prices.unchanged ? prev?.etag ?? null : prices.etag,
    linksEtag: links.unchanged ? prev?.linksEtag ?? null : links.etag,
    currencies: prices.unchanged ? prev?.currencies : prices.body?.currencies ?? null,
    prices: prices.unchanged ? prev?.prices ?? {} : compactPrices(prices.body),
    links: links.unchanged ? prev?.links ?? {} : compactLinks(links.body),
  };
  // An empty answer is a fault on their side, not "no prices": keep what we had
  if (!Object.keys(data.prices).length && Object.keys(prev?.prices ?? {}).length) {
    log('Prices (OpenRift): an empty price list; keeping the last one');
    return { status: 'error', message: 'empty price list' };
  }
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, JSON.stringify(data), 'utf8');
  await rename(`${file}.tmp`, file);
  const unchanged = prices.unchanged && links.unchanged;
  log(`Prices (OpenRift): ${unchanged ? 'unchanged' : 'updated'}, ${Object.keys(data.prices).length} printings priced`);
  return { status: unchanged ? 'unchanged' : 'updated', priced: Object.keys(data.prices).length };
}
