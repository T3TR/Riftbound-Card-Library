// Tests for PokéWallet prices: normalising, matching and the budgeted refresh.
// Fixtures follow the response shapes in https://pokewallet.io/api-docs/riftbound.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  buildPriceIndex,
  matchStats,
  nameQuery,
  normalizeResult,
  numberQueries,
  priceFields,
  refreshPrices,
  rowPrices,
} from '../src/sources/prices.js';

// --- Fixtures --------------------------------------------------------------------

function result({ name, set = 'VEN', number, tcg, cm, productType = 'card', tcgUrl, cmUrl } = {}) {
  return {
    id: `rft_${set}_${number}`,
    card_info: { name, clean_name: name, set_code: set, card_number: number, product_type: productType, variants: ['Normal', 'Foil'] },
    images: { languages: ['en'] },
    tcgplayer:
      tcg === null
        ? null
        : { prices: tcg ?? [], url: tcgUrl ?? `https://www.tcgplayer.com/product/1/${encodeURIComponent(name)}` },
    cardmarket: { product_name: name, prices: cm ?? [], ...(cmUrl === null ? {} : { product_url: cmUrl ?? `https://www.cardmarket.com/en/Riftbound/Products/Singles/${encodeURIComponent(name)}` }) },
  };
}

// The documented example: Baccai Sandspinner, VEN 001/166, Normal and Foil.
const sandspinner = result({
  name: 'Baccai Sandspinner',
  number: '001/166',
  tcgUrl: 'https://www.tcgplayer.com/product/707613/riftbound-league-of-legends-trading-card-game-vendetta-baccai-sandspinner',
  cmUrl: 'https://www.cardmarket.com/en/Riftbound/Products/Singles/Vendetta/Baccai-Sandspinner',
  tcg: [
    { low_price: 0.01, mid_price: 0.15, high_price: 2, market_price: 0.03, direct_low_price: null, updated_at: '2026-11-02T18:49:38.779749+00:00', sub_type_name: 'Normal' },
    { low_price: 0.01, mid_price: 0.22, high_price: 4.99, market_price: 0.15, direct_low_price: null, updated_at: '2026-11-05T16:52:40.607827+00:00', sub_type_name: 'Foil' },
  ],
  cm: [
    { variant_type: 'normal', avg: 0.04, low: 0.02, trend: 0.04, avg1: 0.02, avg7: 0.05, avg30: 0.04, updated_at: '2026-11-07T15:14:05.101094+00:00' },
    { variant_type: 'foil', avg: 0.1, low: 0.02, trend: 0.12, avg1: 0.25, avg7: 0.13, avg30: 0.11, updated_at: '2026-11-06T16:22:05.57237+00:00' },
  ],
});
// A foil-only signature printing.
const signature = result({
  name: 'Kai\'Sa, Survivor',
  set: 'OGN',
  number: '303*/298',
  tcg: [{ low_price: 80, mid_price: 95, high_price: 150, market_price: 92.5, updated_at: '2026-11-10T00:00:00+00:00', sub_type_name: 'Foil' }],
  cm: [{ variant_type: 'foil', avg: 85, low: 70, trend: 88.4, updated_at: '2026-11-10T00:00:00+00:00' }],
});
// Cardmarket only (tcgplayer: null), no product URL.
const cmOnly = result({ name: 'Ahri, Confident', set: 'RAD', number: 'SP1/005', tcg: null, cmUrl: null, cm: [{ variant_type: 'normal', avg: 40, low: 30, trend: null }] });

const ours = (public_code, name) => ({ id: public_code.toLowerCase(), public_code, name });

// --- Pure helpers ----------------------------------------------------------------

test('rows keep every price field; shown prices: TCGplayer market (Normal), Cardmarket low (normal)', () => {
  const row = normalizeResult(sandspinner);
  assert.equal(row.key, 'VEN-001/166');
  assert.equal(row.tcgplayerUrl, 'https://www.tcgplayer.com/product/707613/riftbound-league-of-legends-trading-card-game-vendetta-baccai-sandspinner');
  assert.equal(row.cardmarketUrl, 'https://www.cardmarket.com/en/Riftbound/Products/Singles/Vendetta/Baccai-Sandspinner');
  assert.equal(row.updatedAt, '2026-11-07T15:14:05.101094+00:00');
  assert.deepEqual(row.tcg[1], { finish: 'Foil', market: 0.15, low: 0.01, mid: 0.22, high: 4.99 });
  assert.deepEqual(row.cm[0], { finish: 'normal', low: 0.02, trend: 0.04, avg: 0.04, avg1: 0.02, avg7: 0.05, avg30: 0.04 });
  assert.deepEqual(rowPrices(row), { usd: 0.03, usdFinish: 'Normal', eur: 0.02, eurFinish: 'normal', usdFoil: 0.15, eurFoil: 0.02 });
});

test('prices fall back to the foil finish, and handle missing markets and products', () => {
  assert.deepEqual(rowPrices(normalizeResult(signature)), { usd: 92.5, usdFinish: 'Foil', eur: 70, eurFinish: 'foil', usdFoil: 92.5, eurFoil: 70 });

  const cm = normalizeResult(cmOnly);
  assert.deepEqual(rowPrices(cm), { usd: null, usdFinish: null, eur: 30, eurFinish: 'normal', usdFoil: null, eurFoil: null });
  assert.equal(cm.tcgplayerUrl, null);
  assert.equal(cm.cardmarketUrl, null);

  // Rows cached before raw fields were kept still show their stored price.
  assert.deepEqual(rowPrices({ usd: 1, usdFinish: 'Normal', eur: 2, eurFinish: 'normal' }), { usd: 1, usdFinish: 'Normal', eur: 2, eurFinish: 'normal', usdFoil: null, eurFoil: null });

  assert.equal(normalizeResult(result({ name: 'Booster Box', number: 'BOX', productType: 'sealed' })), null);
  assert.equal(normalizeResult({ card_info: { name: 'No number' } }), null);
});

test('number searches follow the API rule: leading zeros dropped, one-digit numbers under "00"', () => {
  const cards = [
    ours('VEN-001/166', 'a'),
    ours('OGN-007a/298', 'b'),
    ours('OGN-030a/298', 'c'),
    ours('OGN-303*/298', 'd'),
    ours('OGN-027/298', 'e'),
    ours('OGN-270/298', 'f'),
    ours('RAD-SP1/005', 'g'),
    ours('RAD-R01a', 'h'),
    ours('UNL-T01', 'i'),
  ];
  assert.deepEqual(numberQueries(cards), ['00', '27', '30', 'R0', 'SP', 'T0']);
});

test('name searches drop variant suffixes and punctuation', () => {
  assert.equal(nameQuery('Draven, Vanquisher (Alternate Art)'), 'Draven Vanquisher');
  assert.equal(nameQuery('Ahri - Confident'), 'Ahri Confident');
  assert.equal(nameQuery("Reaver's Row"), "Reaver's Row");
});

test('prices match our printings by set + number, case-insensitively, and by name on shared numbers', () => {
  const twin = result({ name: 'Other Card', number: '001/166', tcg: [{ market_price: 9, sub_type_name: 'Normal' }] });
  const cache = {
    queries: {
      '00': { fetchedAt: '2026-11-17T00:00:00Z', rows: [sandspinner, twin, cmOnly].map(normalizeResult) },
      30: { fetchedAt: '2026-11-17T00:00:00Z', rows: [normalizeResult(result({ name: 'Annie, Fiery', set: 'OGN', number: '030a/298', tcg: [{ market_price: 3.5, sub_type_name: 'Foil' }] }))] },
    },
  };
  const index = buildPriceIndex(cache);
  assert.equal(priceFields(ours('VEN-001/166', 'Baccai Sandspinner'), index).usd, 0.03);
  assert.equal(priceFields(ours('VEN-001/166', 'Other Card'), index).usd, 9);
  assert.equal(priceFields(ours('OGN-030a/298', 'Annie, Fiery (Alternate Art)'), index).usd, 3.5);
  assert.equal(priceFields(ours('RAD-SP1/005', 'Ahri, Confident'), index).eur, 30);
  assert.equal(priceFields(ours('OGN-999/298', 'Nobody'), index), null);

  const stats = matchStats([ours('VEN-001/166', 'Baccai Sandspinner'), ours('OGN-999/298', 'Nobody')], index);
  assert.deepEqual(stats, { total: 2, matched: 1, priced: 1 });
});

test('fresher searches win when two searches return the same product', () => {
  const old = normalizeResult(sandspinner);
  const fresh = { ...old, tcg: [{ finish: 'Normal', market: 0.5 }] };
  const index = buildPriceIndex({
    queries: {
      'Baccai Sandspinner': { fetchedAt: '2026-11-15T00:00:00Z', rows: [old] },
      '00': { fetchedAt: '2026-11-17T00:00:00Z', rows: [fresh] },
    },
  });
  assert.equal(priceFields(ours('VEN-001/166', 'Baccai Sandspinner'), index).usd, 0.5);
});

// --- Refresh ---------------------------------------------------------------------

/** A fake PokéWallet: results by query, paginated; records every request. */
function fakeApi(byQuery, { status = 200, remaining = 90, truncated = [] } = {}) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    const u = new URL(url);
    const q = u.searchParams.get('q');
    const page = Number(u.searchParams.get('page'));
    const limit = Number(u.searchParams.get('limit'));
    calls.push({ q, page, key: options.headers['X-API-Key'] });
    const all = byQuery[q] ?? [];
    const body = {
      query: q,
      results: all.slice((page - 1) * limit, page * limit),
      pagination: { page, limit, total: all.length, total_pages: Math.max(1, Math.ceil(all.length / limit)) },
      metadata: { total_count: all.length, truncated: truncated.includes(q) },
    };
    const s = typeof status === 'function' ? status(calls.length) : status;
    return {
      status: s,
      ok: s >= 200 && s < 300,
      headers: new Map([['x-ratelimit-remaining-hour', String(typeof remaining === 'function' ? remaining(calls.length) : remaining)]]),
      json: async () => body,
    };
  };
  return { fetchImpl, calls };
}

function tempFile() {
  const dir = mkdtempSync(path.join(tmpdir(), 'prices-'));
  return { file: path.join(dir, 'prices.json'), done: () => rmSync(dir, { recursive: true, force: true }) };
}

const quiet = () => {};
const T0 = Date.parse('2026-11-17T12:00:00Z');

test('no API key: nothing is fetched', async () => {
  const api = fakeApi({});
  const r = await refreshPrices({ key: null, cards: [ours('VEN-001/166', 'x')], fetchImpl: api.fetchImpl, log: quiet });
  assert.equal(r.status, 'disabled');
  assert.equal(api.calls.length, 0);
});

test('a refresh searches each number prefix (all pages), then names for printings still missing', async () => {
  const { file, done } = tempFile();
  try {
    const cards = [ours('VEN-001/166', 'Baccai Sandspinner'), ours('OGN-303*/298', "Kai'Sa, Survivor"), ours('RAD-SP1/005', 'Ahri, Confident')];
    const many = Array.from({ length: 150 }, (_, i) => result({ name: `Filler ${i}`, set: 'ZZZ', number: `${String(i).padStart(3, '0')}/999` }));
    // "SP" finds nothing (say the API numbers it differently), so Ahri falls back to a name search.
    const api = fakeApi({ '00': [sandspinner, ...many], 30: [signature], SP: [], 'Ahri Confident': [cmOnly] });
    const r = await refreshPrices({ key: 'pk_test', cards, fetchImpl: api.fetchImpl, file, gapMs: 0, log: quiet, now: () => T0 });

    assert.equal(r.status, 'complete');
    assert.deepEqual(api.calls.map((c) => `${c.q}#${c.page}`), ['00#1', '00#2', '30#1', 'SP#1', 'Ahri Confident#1']);
    assert.ok(api.calls.every((c) => c.key === 'pk_test'));

    const cache = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(cache.fetchedAt, new Date(T0).toISOString());
    assert.equal(cache.queries['00'].rows.length, 151);
    const index = buildPriceIndex(cache);
    assert.deepEqual(matchStats(cards, index), { total: 3, matched: 3, priced: 3 });

    // Within 24 hours nothing is due: no requests.
    const again = await refreshPrices({ key: 'pk_test', cards, fetchImpl: api.fetchImpl, file, gapMs: 0, log: quiet, now: () => T0 + 3600e3 });
    assert.equal(again.requests, 0);
    assert.equal(api.calls.length, 5);

    // A day later everything is refreshed again.
    const nextDay = await refreshPrices({ key: 'pk_test', cards, fetchImpl: api.fetchImpl, file, gapMs: 0, log: quiet, now: () => T0 + 25 * 3600e3 });
    assert.equal(nextDay.requests, 5);
  } finally {
    done();
  }
});

test('the run budget stops a refresh, and the next run carries on where it stopped', async () => {
  const { file, done } = tempFile();
  try {
    const cards = ['VEN-010/166', 'VEN-020/166', 'VEN-030/166', 'VEN-040/166'].map((c) => ours(c, c));
    const api = fakeApi({});
    const first = await refreshPrices({ key: 'k', cards, budget: 2, fetchImpl: api.fetchImpl, file, gapMs: 0, log: quiet, now: () => T0 });
    assert.equal(first.status, 'partial');
    assert.deepEqual(first.refreshed, ['10', '20']);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).fetchedAt, null); // only set once a refresh completes

    const second = await refreshPrices({ key: 'k', cards, budget: 2, fetchImpl: api.fetchImpl, file, gapMs: 0, log: quiet, now: () => T0 + 3600e3 });
    assert.deepEqual(second.refreshed, ['30', '40']);
    // Every card is still unmatched, so the name pass is next; budget is spent.
    assert.equal(second.status, 'partial');
  } finally {
    done();
  }
});

test('a 429, the hourly allowance running low, and the daily cap all stop a run without losing data', async () => {
  const { file, done } = tempFile();
  try {
    const cards = ['VEN-010/166', 'VEN-020/166', 'VEN-030/166'].map((c) => ours(c, c));

    const limited = fakeApi({}, { status: (n) => (n === 2 ? 429 : 200) });
    const r1 = await refreshPrices({ key: 'k', cards, fetchImpl: limited.fetchImpl, file, gapMs: 0, log: quiet, now: () => T0 });
    assert.equal(r1.status, 'partial');
    assert.deepEqual(r1.refreshed, ['10']);
    assert.match(r1.message, /rate limit/);

    const low = fakeApi({}, { remaining: 2 });
    const r2 = await refreshPrices({ key: 'k', cards, force: true, fetchImpl: low.fetchImpl, file, gapMs: 0, log: quiet, now: () => T0 });
    assert.equal(low.calls.length, 1);
    assert.equal(r2.status, 'partial');

    // The daily count carries over between runs: 3 used so far today.
    const capped = fakeApi({});
    const r3 = await refreshPrices({ key: 'k', cards, force: true, dailyBudget: 4, fetchImpl: capped.fetchImpl, file, gapMs: 0, log: quiet, now: () => T0 });
    assert.equal(capped.calls.length, 1);
    assert.match(r3.message, /daily/);
    assert.ok(JSON.parse(readFileSync(file, 'utf8')).queries['10'].rows);
  } finally {
    done();
  }
});

test('a rejected key is an error, not a crash', async () => {
  const { file, done } = tempFile();
  try {
    const api = fakeApi({}, { status: 401 });
    const r = await refreshPrices({ key: 'bad', cards: [ours('VEN-010/166', 'x')], fetchImpl: api.fetchImpl, file, gapMs: 0, log: quiet, now: () => T0 });
    assert.equal(r.status, 'error');
    assert.match(r.message, /refused the API key/);
  } finally {
    done();
  }
});

test('rolling refresh: name searches never fetched go before re-fetching old number searches', async () => {
  const { file, done } = tempFile();
  try {
    const cards = [ours('VEN-010/166', 'Alpha'), ours('VEN-020/166', 'Beta'), ours('VEN-030/166', 'Gamma')];
    const api = fakeApi({}); // nothing found by number: every card needs a name search
    const opts = { key: 'k', cards, budget: 3, maxAge: 60_000, fetchImpl: api.fetchImpl, file, gapMs: 0, log: quiet };
    const first = await refreshPrices({ ...opts, now: () => T0 });
    assert.deepEqual(first.refreshed, ['10', '20', '30']);
    const second = await refreshPrices({ ...opts, now: () => T0 + 3600e3 });
    assert.deepEqual(second.refreshed, ['Alpha', 'Beta', 'Gamma']);
    const third = await refreshPrices({ ...opts, now: () => T0 + 7200e3 });
    assert.deepEqual(third.refreshed, ['10', '20', '30']); // then the oldest again
  } finally {
    done();
  }
});

test('restart with a fresh cache: zero requests, and the daily count carries over', async () => {
  const { file, done } = tempFile();
  try {
    const cards = [ours('VEN-001/166', 'Baccai Sandspinner')];
    const api = fakeApi({ '00': [sandspinner] });
    const opts = { key: 'k', cards, maxAge: 24 * 3600e3, fetchImpl: api.fetchImpl, file, gapMs: 0, log: quiet };
    await refreshPrices({ ...opts, now: () => T0 });
    assert.equal(api.calls.length, 1);
    // "Restart" an hour later: the same file is read again; nothing is due.
    const restarted = await refreshPrices({ ...opts, now: () => T0 + 3600e3 });
    assert.equal(restarted.requests, 0);
    assert.equal(api.calls.length, 1);
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    assert.deepEqual(saved.usage, { day: '2026-11-17', requests: 1 });
    assert.equal(saved.queries['00'].rows[0].tcg[0].market, 0.03);
  } finally {
    done();
  }
});

test('searches cached in the old format (no raw price fields) are fetched again once', async () => {
  const { file, done } = tempFile();
  try {
    const { writeFileSync } = await import('node:fs');
    const fresh = new Date(T0 - 3600e3).toISOString();
    writeFileSync(file, JSON.stringify({ version: 1, fetchedAt: fresh, queries: { 10: { fetchedAt: fresh, rows: [{ key: 'VEN-010/166', name: 'x', usd: 1, eur: 2 }] } } }));
    const cards = [ours('VEN-010/166', 'x')];
    const api = fakeApi({ 10: [result({ name: 'x', number: '010/166', tcg: [{ market_price: 3, sub_type_name: 'Normal' }], cm: [{ variant_type: 'normal', low: 4, trend: 5 }] })] });
    const opts = { key: 'k', cards, fetchImpl: api.fetchImpl, file, gapMs: 0, log: quiet };
    const first = await refreshPrices({ ...opts, now: () => T0 });
    assert.deepEqual(first.refreshed, ['10']);
    const index = buildPriceIndex(JSON.parse(readFileSync(file, 'utf8')));
    assert.deepEqual([priceFields(cards[0], index).usd, priceFields(cards[0], index).eur], [3, 4]);
    const second = await refreshPrices({ ...opts, now: () => T0 + 60e3 });
    assert.equal(second.requests, 0);
  } finally {
    done();
  }
});

test('foil prices: the foil finish is passed on as usdFoil / eurFoil', async () => {
  const { rowPrices } = await import('../src/sources/prices.js');
  const row = { tcg: [{ finish: 'Normal', market: 0.07 }, { finish: 'Foil', market: 0.2 }], cm: [{ finish: 'normal', low: 0.02 }, { finish: 'foil', low: 0.1 }] };
  assert.deepEqual(rowPrices(row), { usd: 0.07, usdFinish: 'Normal', eur: 0.02, eurFinish: 'normal', usdFoil: 0.2, eurFoil: 0.1 });
  const foilOnly = { tcg: [{ finish: 'Foil', market: 8.92 }], cm: [] };
  assert.deepEqual(rowPrices(foilOnly), { usd: 8.92, usdFinish: 'Foil', eur: null, eurFinish: null, usdFoil: 8.92, eurFoil: null });
});
