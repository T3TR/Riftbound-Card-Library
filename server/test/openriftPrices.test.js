// Tests for prices from OpenRift (sources/openriftPrices.js) and how our printings find their
// OpenRift printings (promos.js openriftIds). No network: small answers in OpenRift's shape.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { buildPromoPrintings, openriftIds } from '../src/sources/promos.js';
import { compactLinks, compactPrices, mergePrices, needsPokewallet, openriftFields, refreshOpenriftPrices } from '../src/sources/openriftPrices.js';

const card = (id, code, metadata = {}) => ({ id, name: id, public_code: code, set: { set_id: code.slice(0, 3) }, classification: { type: 'Unit', domain: ['Fury'] }, metadata });

const P = (shortCode, extra = {}) => ({ shortCode, publicCode: `${shortCode}/298`, setId: 'ogn', cardId: 'c', artVariant: 'normal', markers: [], distributionChannels: [], finish: 'normal', language: 'EN', images: [{ imageId: 'i' }], ...extra });

test('openriftIds: standard printings by public code, normal and foil; promo-stamped ones left out', () => {
  const catalog = {
    printings: {
      n1: P('OGN-001'),
      f1: P('OGN-001', { finish: 'foil' }),
      f7: P('OGN-007a', { finish: 'foil', publicCode: 'OGN-007a/298-EN' }), // OpenRift sometimes adds "-EN"
      promo: P('OGN-001', { finish: 'foil', markers: ['promo'] }),
      zh: P('OGN-002', { language: 'ZH' }),
      m3: P('OGN-003', { finish: 'metal' }),
    },
  };
  const ids = openriftIds(catalog, [card('a', 'OGN-001/298'), card('b', 'OGN-007a/298'), card('c', 'OGN-002/298'), card('d', 'OGN-003/298'), card('p', 'OGN-001/298', { promo: true })]);
  assert.deepEqual(ids, { a: { normal: 'n1', foil: 'f1' }, b: { normal: null, foil: 'f7' }, d: { normal: null, foil: 'm3' } });
});

test('openriftFields: the exact printing, its foil, cents to units, plain product links', () => {
  const data = {
    prices: { n: { tcg: 125, cm: 90 }, f: { tcg: 410 } },
    links: { n: { tcg: 653145, cm: 123 }, f: { tcg: 653146 } },
  };
  const f = openriftFields(card('a', 'OGN-001/298', { openrift: { normal: 'n', foil: 'f' } }), data);
  assert.equal(f.usd, 1.25);
  assert.equal(f.eur, 0.9);
  assert.equal(f.usdFoil, 4.1);
  assert.equal(f.eurFoil, null);
  assert.equal(f.tcgplayerUrl, 'https://www.tcgplayer.com/product/653145');
  assert.equal(f.cardmarketUrl, 'https://www.cardmarket.com/en/Riftbound/Products?idProduct=123');
  // Foil only (a promo, a Showcase): its price is the foil one
  const foil = openriftFields(card('p', 'OGN-001/298', { foil_only: true, openrift: { normal: 'n', foil: 'f' } }), data);
  assert.equal(foil.usd, 4.1);
  assert.equal(foil.usdFinish, 'Foil');
  assert.equal(foil.eur, null);
  // No OpenRift printing, or no data: nothing
  assert.equal(openriftFields(card('x', 'OGN-009/298'), data), null);
  assert.equal(openriftFields(card('a', 'OGN-001/298', { openrift: { normal: 'n' } }), null), null);
});

test('mergePrices: OpenRift first, PokéWallet only for what is missing, never over an OpenRift price', () => {
  const or = { usd: 1.25, eur: null, usdFoil: 4.1, eurFoil: null, usdFinish: 'Normal', eurFinish: 'normal', tcgplayerUrl: 'https://www.tcgplayer.com/product/1', cardmarketUrl: null };
  const pw = { usd: 9.99, usdFinish: 'Normal', eur: 0.8, eurFinish: 'normal', usdFoil: 20, eurFoil: 2, tcgplayerUrl: 'https://www.tcgplayer.com/product/2/x', cardmarketUrl: 'https://www.cardmarket.com/en/Riftbound/Products/Singles/X' };
  const m = mergePrices(or, pw);
  assert.equal(m.usd, 1.25); // not PokéWallet's 9.99
  assert.equal(m.usdSource, 'openrift');
  assert.equal(m.eur, 0.8);
  assert.equal(m.eurSource, 'pokewallet');
  assert.equal(m.usdFoil, 4.1);
  assert.equal(m.eurFoil, 2);
  assert.equal(m.tcgplayerUrl, 'https://www.tcgplayer.com/product/1'); // the exact printing's page
  assert.equal(m.cardmarketUrl, pw.cardmarketUrl);
  assert.equal(mergePrices(null, null), null);
  assert.equal(mergePrices(null, pw).usdSource, 'pokewallet');
});

test('needsPokewallet: only printings OpenRift lacks a TCGplayer or Cardmarket price for', () => {
  const data = { prices: { a: { tcg: 100, cm: 90 }, b: { tcg: 100 } }, links: {} };
  assert.equal(needsPokewallet(card('a', 'OGN-001/298', { openrift: { normal: 'a', foil: null } }), data), false);
  assert.equal(needsPokewallet(card('b', 'OGN-002/298', { openrift: { normal: 'b', foil: null } }), data), true);
  assert.equal(needsPokewallet(card('c', 'OGN-003/298'), data), true);
  assert.equal(needsPokewallet(card('a', 'OGN-001/298', { openrift: { normal: 'a', foil: null } }), null), true);
});

test('compactPrices / compactLinks keep what we use', () => {
  assert.deepEqual(compactPrices({ prices: { a: { tcgplayer: 125, cardmarket: 90, cardtrader: 80 }, b: { cardtrader: 5 } } }), { a: { tcg: 125, cm: 90 } });
  assert.deepEqual(
    compactLinks({ links: { a: { tcgplayer: { productId: 1, url: 'https://partner.tcgplayer.com/x' }, cardmarket: { productId: 2 } }, b: { cardnexus: { productId: 3 } } } }),
    { a: { tcg: 1, cm: 2 } },
  );
});

const response = (status, body, etag) => ({ status, ok: status >= 200 && status < 300, headers: { get: (h) => (h.toLowerCase() === 'etag' ? etag ?? null : null) }, json: async () => body });

test('refreshOpenriftPrices: fetches once a day, sends the ETag, keeps the last prices when it fails', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'or-prices-'));
  const file = path.join(dir, 'openrift-prices.json');
  const quiet = () => {};
  try {
    const calls = [];
    const ok = async (url, opts) => {
      calls.push({ url, etag: opts.headers['If-None-Match'] ?? null, ua: opts.headers['User-Agent'] });
      return url.endsWith('/links') ? response(200, { links: { a: { tcgplayer: { productId: 7 } } } }, 'L1') : response(200, { prices: { a: { tcgplayer: 125 } }, currencies: { tcgplayer: 'USD' } }, 'P1');
    };
    let t = Date.parse('2026-12-07T00:00:00Z');
    const now = () => t;
    assert.equal((await refreshOpenriftPrices({ file, fetchImpl: ok, log: quiet, now })).status, 'updated');
    assert.deepEqual(calls.map((c) => c.url), ['https://openrift.app/api/v1/prices', 'https://openrift.app/api/v1/prices/links']);
    assert.equal(calls[0].ua, 'rbdb (personal project)');
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    assert.deepEqual(saved.prices, { a: { tcg: 125 } });
    assert.deepEqual(saved.links, { a: { tcg: 7 } });

    // Within a day: no request
    t += 60 * 60 * 1000;
    assert.equal((await refreshOpenriftPrices({ file, fetchImpl: ok, log: quiet, now })).status, 'fresh');
    assert.equal(calls.length, 2);

    // A day later: asks with the ETags; 304 keeps the prices
    t += 24 * 60 * 60 * 1000;
    const notModified = async (url, opts) => (calls.push({ url, etag: opts.headers['If-None-Match'] }), response(304));
    assert.equal((await refreshOpenriftPrices({ file, fetchImpl: notModified, log: quiet, now })).status, 'unchanged');
    assert.deepEqual(calls.slice(2).map((c) => c.etag), ['P1', 'L1']);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).prices, { a: { tcg: 125 } });

    // Failures (down, offline, an empty answer) never blank the prices
    const down = async () => response(503);
    const offline = async () => {
      throw new Error('fetch failed');
    };
    const empty = async (url) => (url.endsWith('/links') ? response(200, { links: {} }, 'L2') : response(200, { prices: {} }, 'P2'));
    assert.equal((await refreshOpenriftPrices({ file, fetchImpl: down, log: quiet, now, force: true })).status, 'error');
    assert.equal((await refreshOpenriftPrices({ file, fetchImpl: offline, log: quiet, now, force: true })).status, 'offline');
    assert.equal((await refreshOpenriftPrices({ file, fetchImpl: empty, log: quiet, now, force: true })).status, 'error');
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).prices, { a: { tcg: 125 } });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('promo printings carry their own OpenRift printing ids', () => {
  const catalog = {
    sets: [{ id: 'ogn', slug: 'OGN', name: 'Origins', setType: 'main' }],
    markers: [{ slug: 'promo', label: 'Promo' }],
    distributionChannels: [],
    cards: { c: { name: 'Blazing Scorcher', types: ['unit'], tags: [] } },
    printings: {
      pf: P('OGN-001', { finish: 'foil', markers: ['promo'] }),
      pn: P('OGN-001', { markers: ['promo'] }),
    },
  };
  const ours = { ...card('ogn-001-298', 'OGN-001/298'), name: 'Blazing Scorcher', set: { set_id: 'OGN', label: 'Origins' }, classification: { type: 'Unit', rarity: 'Common', domain: ['Fury'] }, media: { image_url: 'x' }, tags: [] };
  const { printings } = buildPromoPrintings(catalog, [ours]);
  assert.equal(printings.length, 1);
  assert.deepEqual(printings[0].metadata.openrift, { normal: 'pn', foil: 'pf' });
});


test("openriftIds keeps OpenRift's image; landscapeImage swaps a battlefield's sideways Riot image for it", async () => {
  const { landscapeImage } = await import('../src/sources/promos.js');
  const catalog = { printings: { n: P('SFD-218', { images: [{ imageId: 'img-n' }] }), f: P('SFD-218', { finish: 'foil', images: [{ imageId: 'img-f' }] }), u: P('SFD-001') } };
  const ids = openriftIds(catalog, [{ ...card('st', 'SFD-218/298'), orientation: 'landscape' }, card('unit', 'SFD-001/298')]);
  assert.deepEqual(ids, { st: { normal: 'n', foil: 'f', image: 'img-n' }, unit: { normal: 'u', foil: null } }); // the image only for landscape cards
  const riot = { image_url: 'https://riot/sideways-744x1039.png', width: 744, height: 1039, artist: 'Envar Studio' };
  // A landscape card with a portrait image: OpenRift's, the size turned the right way
  assert.deepEqual(landscapeImage({ orientation: 'landscape', media: riot }, ids.st), {
    image_url: 'https://openrift.app/media/cards/img-n-full.webp',
    width: 1039,
    height: 744,
    artist: 'Envar Studio',
    riot_image_url: riot.image_url,
  });
  // Already landscape, a portrait card, or no OpenRift image: left alone
  assert.equal(landscapeImage({ orientation: 'landscape', media: { ...riot, width: 1039, height: 744 } }, ids.st), null);
  assert.equal(landscapeImage({ orientation: 'portrait', media: riot }, ids.st), null);
  assert.equal(landscapeImage({ orientation: 'landscape', media: riot }, { normal: 'n' }), null);
});
