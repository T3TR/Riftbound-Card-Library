import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { baseCode, imageUrl, languagePayload, mapLanguageImages, syncLanguageImages } from '../src/sources/openrift.js';

const cards = [
  { id: 'ogn-001-298', public_code: 'OGN-001/298', set: { set_id: 'OGN' } },
  { id: 'ogn-007a-298', public_code: 'OGN-007a/298', set: { set_id: 'OGN' } },
  { id: 'ogn-299*-298', public_code: 'OGN-299*/298', set: { set_id: 'OGN' } },
  { id: 'ven-001-166', public_code: 'VEN-001/166', set: { set_id: 'VEN' } },
  { id: 'ven-002-166', public_code: 'VEN-002/166', set: { set_id: 'VEN' } },
];
const p = (publicCode, imageId, extra = {}) => ({ language: 'SC', publicCode, setId: 's1', images: [{ imageId }], finish: 'normal', markers: [], canonicalRank: 1, ...extra });
const catalog = {
  sets: [{ id: 's1', slug: 'OGN' }],
  printings: {
    a: p('OGN-001/298', 'foil-one', { finish: 'foil', canonicalRank: 0 }),
    b: p('OGN-001/298', 'plain-one'), // the normal finish wins over foil
    c: p('OGN-007a/298', 'alt'),
    d: p('OGN-299*/298', 'sig'),
    e: p('VEN-001/166-SC', 'ven'), // language suffix on newer sets
    f: p('OGN-263a/298', 'promo', { markers: ['promo'] }), // not one of our cards
    g: p('VEN-002/166-SC', 'noimg', { images: [] }), // no image: no match
    h: { ...p('OGN-001/298', 'english'), language: 'EN' },
  },
};

test('OpenRift Simplified Chinese printings map to our ids by set, number and variant', () => {
  assert.equal(baseCode('VEN-001/166-SC', 'SC'), 'VEN-001/166');
  assert.equal(baseCode('SFD-025a/221-P', 'SC'), 'SFD-025a/221-P'); // only the language suffix
  const { images, stats } = mapLanguageImages(catalog, cards, 'SC');
  assert.deepEqual(images, { 'ogn-001-298': 'plain-one', 'ogn-007a-298': 'alt', 'ogn-299*-298': 'sig', 'ven-001-166': 'ven' });
  assert.deepEqual(stats.perSet, { OGN: { cards: 3, matched: 3 }, VEN: { cards: 2, matched: 1 } });
  assert.deepEqual(stats.unmatched, ['OGN OGN-263a/298']);
  assert.equal(imageUrl('abc'), 'https://openrift.app/media/cards/abc-400w.webp');
});

test('the sync keeps a small map, uses the ETag, and never fails on network problems', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'openrift-'));
  try {
    const calls = [];
    const fetchImpl = async (url, opts) => {
      calls.push([url, opts.headers['If-None-Match'] ?? null]);
      if (opts.headers['If-None-Match'] === 'v1') return { status: 304, ok: false };
      return { status: 200, ok: true, headers: new Map([['etag', 'v1']]), json: async () => catalog };
    };
    const r1 = await syncLanguageImages({ cards, dir, fetchImpl, log: () => {} });
    assert.deepEqual(r1, { status: 'updated', matched: { 'zh-CN': 4 } });
    const file = JSON.parse(readFileSync(path.join(dir, 'images-zh-cn.json'), 'utf8'));
    assert.equal(file.images['ven-001-166'], 'ven');
    assert.equal(file.etag, 'v1');
    assert.match(calls[0][0], /\/api\/v1\/catalog\?langs=SC$/);
    assert.equal((await syncLanguageImages({ cards, dir, fetchImpl, log: () => {} })).status, 'unchanged');
    assert.equal(calls[1][1], 'v1');
    // New cards: map again even when the catalog hasn't changed
    assert.equal((await syncLanguageImages({ cards: [...cards, { id: 'x', public_code: 'X' }], dir, fetchImpl, log: () => {} })).status, 'updated');
    const offline = await syncLanguageImages({ cards, dir, fetchImpl: async () => { throw new Error('down'); }, log: () => {} });
    assert.equal(offline.status, 'offline');
    const page = await languagePayload(dir);
    assert.deepEqual(page.languages.map((l) => [l.code, l.tag]), [['en', null], ['zh-CN', 'ZH']]);
    assert.equal(page.images['zh-CN']['ogn-007a-298'], 'alt');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
