// Tests for saved decks: validation, file storage and the /api/decks endpoints.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import express from 'express';
import { DeckError, deckStore, decksRouter, slugify, validateDeck } from '../src/decks.js';

const jinx = {
  name: 'Jinx: Loose Cannon!',
  legend: 'ogn-251-298',
  champion: 'ogn-030a-298',
  battlefields: ['ogn-275-298', 'ogn-276-298', 'ogn-277-298'],
  main: ['ogn-001-298', 'ogn-001-298', 'ogn-301*-298'],
  sideboard: ['ogn-002-298'],
};

function tempStore() {
  const dir = mkdtempSync(path.join(tmpdir(), 'decks-'));
  return { dir, store: deckStore(dir), done: () => rmSync(dir, { recursive: true, force: true }) };
}

test('slugs for deck files', () => {
  assert.equal(slugify('Jinx: Loose Cannon!'), 'jinx-loose-cannon');
  assert.equal(slugify("Kai'Sa Évolution"), 'kai-sa-evolution');
  assert.equal(slugify('!!!'), 'deck');
});

test('validateDeck keeps only the name and card ids, and enforces section limits', () => {
  assert.deepEqual(validateDeck({ ...jinx, extra: 'dropped', name: '  Jinx  ' }), { ...jinx, name: 'Jinx' });
  assert.deepEqual(validateDeck({ name: 'Empty' }), { name: 'Empty', legend: null, champion: null, battlefields: [], main: [], sideboard: [] });
  assert.throws(() => validateDeck({ name: '' }), DeckError);
  assert.throws(() => validateDeck({ name: 'x', main: 'ogn-001' }), /list of card ids/);
  assert.throws(() => validateDeck({ name: 'x', main: Array(40).fill('ogn-001-298') }), /at most 39/);
  assert.throws(() => validateDeck({ name: 'x', battlefields: ['a', 'b', 'c', 'd'] }), /at most 3/);
  assert.throws(() => validateDeck({ name: 'x', sideboard: Array(11).fill('a') }), /at most 10/);
  assert.throws(() => validateDeck({ name: 'x', legend: '../etc/passwd' }), /Bad card id/);
  assert.throws(() => validateDeck({ name: 'x'.repeat(101) }), /longer than/);
});

test('store: create, list, get, rename (same id), delete', async () => {
  const { dir, store, done } = tempStore();
  try {
    const a = await store.create(jinx);
    assert.equal(a.id, 'jinx-loose-cannon');
    const b = await store.create(jinx);
    assert.equal(b.id, 'jinx-loose-cannon-2'); // names may repeat; files don't clash

    // On disk: only the name and the card ids
    assert.deepEqual(JSON.parse(readFileSync(path.join(dir, 'jinx-loose-cannon.json'), 'utf8')), jinx);

    const renamed = await store.update(a.id, { ...jinx, name: 'Jinx tempo', main: [...jinx.main, 'ogn-003-298'] });
    assert.equal(renamed.id, a.id);
    assert.equal(renamed.name, 'Jinx tempo');
    assert.equal(renamed.main.length, 4);

    const list = await store.list();
    assert.deepEqual(list.map((d) => d.id).sort(), ['jinx-loose-cannon', 'jinx-loose-cannon-2']);
    assert.equal(list.find((d) => d.id === a.id).cardCount, 5); // 4 main + champion

    await store.remove(b.id);
    await assert.rejects(store.get(b.id), (e) => e.status === 404);
    await assert.rejects(store.get('../../secret'), (e) => e.status === 404);
  } finally {
    done();
  }
});

test('HTTP endpoints', async () => {
  const { store, done } = tempStore();
  const app = express().use('/api/decks', decksRouter(store));
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api/decks`;
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    return { status: res.status, body: res.status === 204 ? null : await res.json() };
  };
  try {
    assert.deepEqual((await call('GET', '')).body, []);
    const created = await call('POST', '', { name: 'New deck' });
    assert.equal(created.status, 201);
    assert.equal(created.body.id, 'new-deck');
    const updated = await call('PUT', '/new-deck', { ...jinx, name: 'Jinx' });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.legend, 'ogn-251-298');
    assert.equal((await call('GET', '/new-deck')).body.champion, 'ogn-030a-298');
    assert.equal((await call('GET', '')).body.length, 1);
    assert.equal((await call('PUT', '/new-deck', { name: 'x', main: Array(40).fill('a') })).status, 400);
    assert.equal((await call('PUT', '/new-deck', '{bad json')).status, 400);
    assert.equal((await call('PUT', '/missing', jinx)).status, 404);
    assert.equal((await call('DELETE', '/new-deck')).status, 204);
    assert.equal((await call('GET', '/new-deck')).status, 404);
  } finally {
    server.close();
    done();
  }
});
