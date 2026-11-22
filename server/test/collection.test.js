// Tests for the collection: validation, the single-file store and its routes.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import express from 'express';
import { LibraryError, collectionRouter, collectionStore, validateCollection } from '../src/library.js';

const at = '2026-11-18T10:00:00.000Z';

test('validateCollection: entries with quantities, pets from the collection, prefs with defaults', () => {
  assert.deepEqual(validateCollection({}), {
    entries: [],
    pets: [],
    prefs: { showcaseCount: 10, showcaseMarket: 'usd', priceMarket: 'usd', showcaseDomains: { values: [], mode: 'includes' } },
  });
  const c = validateCollection({
    entries: [{ id: 'ogn-001-298', qty: 250, addedAt: at, extra: 1 }, { id: 'ogn-301*-298', qty: 1, addedAt: at }],
    pets: ['ogn-301*-298', 'not-owned', 'ogn-301*-298'],
    prefs: { showcaseCount: 99, showcaseMarket: 'eur', priceMarket: 'eur', showcaseDomains: { values: ['Fury', 'Nope'], mode: 'exact' } },
  });
  assert.deepEqual(c.entries[0], { id: 'ogn-001-298', qty: 250, addedAt: at });
  assert.deepEqual(c.pets, ['ogn-301*-298']);
  assert.deepEqual(c.prefs, { showcaseCount: 50, showcaseMarket: 'eur', priceMarket: 'eur', showcaseDomains: { values: ['Fury'], mode: 'exact' } });
  assert.throws(() => validateCollection({ entries: [{ id: 'a', qty: 0, addedAt: at }] }), /Bad quantity/);
  assert.throws(() => validateCollection({ entries: [{ id: 'a', qty: 1.5, addedAt: at }] }), /Bad quantity/);
  assert.throws(() => validateCollection({ entries: [{ id: '../x', qty: 1, addedAt: at }] }), /Bad card id/);
  assert.throws(() => validateCollection({ entries: [{ id: 'a', qty: 1, addedAt: 'soon' }] }), /Bad date/);
  assert.throws(() => validateCollection({ entries: [{ id: 'a', qty: 1, addedAt: at }, { id: 'a', qty: 2, addedAt: at }] }), /twice/);
  assert.throws(() => validateCollection([]), LibraryError);
});

test('store and routes: empty by default, then saved as one file', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'collection-'));
  const file = path.join(dir, 'collection.json');
  const app = express().use('/api/collection', collectionRouter(collectionStore(file)));
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api/collection`;
  try {
    const empty = await (await fetch(base)).json();
    assert.deepEqual(empty.entries, []);
    assert.equal(empty.updatedAt, null);
    const body = { entries: [{ id: 'ogn-001-298', qty: 3, addedAt: at }], pets: ['ogn-001-298'], prefs: { showcaseCount: 3 } };
    const put = await fetch(base, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal(put.status, 200);
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    assert.deepEqual(saved.entries, body.entries);
    assert.deepEqual(saved.pets, ['ogn-001-298']);
    assert.equal(saved.prefs.showcaseCount, 3);
    assert.equal((await (await fetch(base)).json()).entries[0].qty, 3);
    const bad = await fetch(base, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{nope' });
    assert.equal(bad.status, 400);
    const bad2 = await fetch(base, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ entries: [{ id: 'x', qty: -1, addedAt: at }] }) });
    assert.equal(bad2.status, 400);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('foil copies: a printing can have a normal and a foil entry; old entries stay normal', async () => {
  const { validateCollection } = await import('../src/library.js');
  const at = '2026-11-19T12:00:00.000Z';
  const c = validateCollection({ entries: [{ id: 'ogn-001-298', qty: 2, addedAt: at }, { id: 'ogn-001-298', qty: 1, addedAt: at, foil: true }, { id: 'ogn-002-298', qty: 1, addedAt: at, foil: false }], pets: ['ogn-001-298'] });
  assert.deepEqual(c.entries, [
    { id: 'ogn-001-298', qty: 2, addedAt: at },
    { id: 'ogn-001-298', qty: 1, addedAt: at, foil: true },
    { id: 'ogn-002-298', qty: 1, addedAt: at },
  ]);
  assert.deepEqual(c.pets, ['ogn-001-298']);
  assert.throws(() => validateCollection({ entries: [{ id: 'ogn-001-298', qty: 1, addedAt: at, foil: true }, { id: 'ogn-001-298', qty: 1, addedAt: at, foil: true }] }), /listed twice/);
  // Regression: a foil entry before the normal one of the same printing (same set and number) used to clash
  const both = validateCollection({ entries: [{ id: 'ogn-001-298', qty: 2, addedAt: at, foil: true }, { id: 'ogn-001-298', qty: 1, addedAt: at }], pets: ['ogn-001-298'] });
  assert.deepEqual(both.entries.map((e) => [e.id, e.qty, e.foil ?? false]), [['ogn-001-298', 2, true], ['ogn-001-298', 1, false]]);
  assert.deepEqual(both.pets, ['ogn-001-298']);
});

test('collection entries: one per printing, finish and language', () => {
  const at = '2026-01-01T00:00:00.000Z';
  const c = validateCollection({
    entries: [
      { id: 'ogn-001-298', qty: 1, addedAt: at },
      { id: 'ogn-001-298', qty: 2, addedAt: at, lang: 'zh-CN' },
      { id: 'ogn-001-298', qty: 1, addedAt: at, foil: true, lang: 'zh-CN' },
      { id: 'ogn-002-298', qty: 1, addedAt: at, lang: 'en' },
    ],
  });
  assert.deepEqual(c.entries.map((e) => [e.id, e.qty, e.foil ?? false, e.lang ?? 'en']), [
    ['ogn-001-298', 1, false, 'en'],
    ['ogn-001-298', 2, false, 'zh-CN'],
    ['ogn-001-298', 1, true, 'zh-CN'],
    ['ogn-002-298', 1, false, 'en'],
  ]);
  assert.equal(c.entries[3].lang, undefined); // English is stored as no language
  assert.throws(() => validateCollection({ entries: [{ id: 'ogn-001-298', qty: 1, addedAt: at, lang: 'zh-CN' }, { id: 'ogn-001-298', qty: 1, addedAt: at, lang: 'zh-CN' }] }), /listed twice/);
  assert.throws(() => validateCollection({ entries: [{ id: 'ogn-001-298', qty: 1, addedAt: at, lang: 'Chinese' }] }), /Bad language/);
});
