// Tests for the Library: deck and synergy validation, file storage and the REST routes.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import express from 'express';
import { LibraryError, deckStore, libraryRouter, slugify, synergyStore, validateDeck, validateSynergy } from '../src/library.js';

const jinx = {
  name: 'Jinx: Loose Cannon!',
  legend: 'ogn-251-298',
  champion: 'ogn-030a-298',
  battlefields: ['ogn-275-298', 'ogn-276-298', 'ogn-277-298'],
  runes: ['ogn-r01', 'ogn-r01', 'ogn-r02'],
  main: ['ogn-001-298', 'ogn-001-298', 'ogn-301*-298'],
  sideboard: ['ogn-002-298'],
};

function temp() {
  const dir = mkdtempSync(path.join(tmpdir(), 'library-'));
  return { dir, done: () => rmSync(dir, { recursive: true, force: true }) };
}

test('slugs for file names', () => {
  assert.equal(slugify('Jinx: Loose Cannon!'), 'jinx-loose-cannon');
  assert.equal(slugify("Kai'Sa Évolution"), 'kai-sa-evolution');
  assert.equal(slugify('!!!'), 'untitled');
});

test('validateDeck keeps only the name and card ids, and enforces section limits', () => {
  assert.deepEqual(validateDeck({ ...jinx, extra: 'dropped', name: '  Jinx  ' }), { ...jinx, name: 'Jinx' });
  assert.deepEqual(validateDeck({ name: 'Empty' }), { name: 'Empty', legend: null, champion: null, battlefields: [], runes: [], main: [], sideboard: [] });
  assert.throws(() => validateDeck({ name: '' }), LibraryError);
  assert.throws(() => validateDeck({ name: 'x', main: 'ogn-001' }), /list of card ids/);
  // Sections may be overfilled while building (flagged in the app), up to a storage cap
  assert.equal(validateDeck({ name: 'x', main: Array(45).fill('ogn-001-298'), battlefields: ['a', 'b', 'c', 'd'] }).main.length, 45);
  assert.throws(() => validateDeck({ name: 'x', main: Array(201).fill('ogn-001-298') }), /at most 200/);
  assert.throws(() => validateDeck({ name: 'x', battlefields: Array(31).fill('a') }), /at most 30/);
  assert.throws(() => validateDeck({ name: 'x', runes: Array(61).fill('a') }), /at most 60/);
  assert.throws(() => validateDeck({ name: 'x', sideboard: Array(61).fill('a') }), /at most 60/);
  assert.throws(() => validateDeck({ name: 'x', legend: '../etc/passwd' }), /Bad card id/);
  assert.throws(() => validateDeck({ name: 'x'.repeat(101) }), /longer than/);
});

test('validateSynergy: a type, and copies by type', () => {
  assert.deepEqual(validateSynergy({ name: 'Burn', cards: ['a-1', 'b-2'], other: 1 }), { name: 'Burn', type: 'mechanical', cards: ['a-1', 'b-2'] }); // no type: mechanical
  assert.deepEqual(validateSynergy({ name: 'Empty', type: 'combo' }), { name: 'Empty', type: 'combo', cards: [] });
  assert.throws(() => validateSynergy({ name: 'Dup', type: 'mechanical', cards: ['a-1', 'a-1'] }), /each card once/);
  assert.deepEqual(validateSynergy({ name: 'C', type: 'combo', cards: ['a-1', 'a-1', 'a-1', 'b-2'] }).cards.length, 4);
  assert.throws(() => validateSynergy({ name: 'C', type: 'combo', cards: ['a-1', 'a-1', 'a-1', 'a-1'] }), /at most 3 copies/);
  assert.throws(() => validateSynergy({ name: 'X', type: 'other' }), /type must be/);
  assert.throws(() => validateSynergy({ name: 'Big', cards: Array.from({ length: 61 }, (_, i) => `c-${i}`) }), /at most 60/);
});

test('deck store: create, list, get, rename (same id), delete; old decks without runes load', async () => {
  const { dir, done } = temp();
  try {
    const store = deckStore(dir);
    const a = await store.create(jinx);
    assert.equal(a.id, 'jinx-loose-cannon');
    const b = await store.create(jinx);
    assert.equal(b.id, 'jinx-loose-cannon-2'); // names may repeat; files don't clash

    // On disk: only the name and the card ids
    assert.deepEqual(JSON.parse(readFileSync(path.join(dir, 'jinx-loose-cannon.json'), 'utf8')), jinx);

    const renamed = await store.update(a.id, { ...jinx, name: 'Jinx tempo', main: [...jinx.main, 'ogn-003-298'] });
    assert.equal(renamed.id, a.id);
    assert.equal(renamed.name, 'Jinx tempo');

    const list = await store.list();
    assert.deepEqual(list.map((d) => d.id).sort(), ['jinx-loose-cannon', 'jinx-loose-cannon-2']);
    assert.equal(list.find((d) => d.id === a.id).cardCount, 5); // 4 main + champion

    // A deck saved before runes existed
    const { runes, ...old } = jinx;
    writeFileSync(path.join(dir, 'old.json'), JSON.stringify(old));
    assert.deepEqual((await store.get('old')).runes, []);

    await store.remove(b.id);
    await assert.rejects(store.get(b.id), (e) => e.status === 404);
    await assert.rejects(store.get('../../secret'), (e) => e.status === 404);
  } finally {
    done();
  }
});

test('HTTP routes for decks and synergies', async () => {
  const { dir, done } = temp();
  const app = express()
    .use('/api/decks', libraryRouter(deckStore(path.join(dir, 'decks'))))
    .use('/api/synergies', libraryRouter(synergyStore(path.join(dir, 'synergies'))));
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (method, url, body) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    return { status: res.status, body: res.status === 204 ? null : await res.json() };
  };
  try {
    assert.deepEqual((await call('GET', '/decks')).body, []);
    const created = await call('POST', '/decks', { name: 'New deck' });
    assert.equal(created.status, 201);
    assert.equal(created.body.id, 'new-deck');
    assert.deepEqual(created.body.runes, []);
    const updated = await call('PUT', '/decks/new-deck', { ...jinx, name: 'Jinx' });
    assert.equal(updated.body.legend, 'ogn-251-298');
    assert.equal((await call('GET', '/decks/new-deck')).body.champion, 'ogn-030a-298');
    assert.equal((await call('PUT', '/decks/new-deck', { name: 'x', main: Array(201).fill('a') })).status, 400);
    assert.equal((await call('PUT', '/decks/new-deck', '{bad json')).status, 400);
    assert.equal((await call('PUT', '/decks/missing', jinx)).status, 404);
    assert.equal((await call('DELETE', '/decks/new-deck')).status, 204);
    assert.equal((await call('GET', '/decks/new-deck')).status, 404);

    const syn = await call('POST', '/synergies', { name: 'Burn', type: 'combo', cards: ['ogn-001-298', 'ogn-001-298'] });
    assert.equal(syn.status, 201);
    assert.equal(syn.body.id, 'burn');
    assert.equal((await call('PUT', '/synergies/burn', { name: 'Burn', type: 'mechanical', cards: ['a-1', 'a-1'] })).status, 400);
    assert.deepEqual((await call('GET', '/synergies')).body.map((s) => [s.id, s.type, s.cardCount]), [['burn', 'combo', 2]]);
    // Saved before types existed: mechanical
    writeFileSync(path.join(dir, 'synergies', 'old.json'), JSON.stringify({ name: 'Old', cards: ['a-1'] }));
    assert.equal((await call('GET', '/synergies/old')).body.type, 'mechanical');
    assert.equal((await call('DELETE', '/synergies/old')).status, 204);
    assert.equal((await call('DELETE', '/synergies/burn')).status, 204);
  } finally {
    server.close();
    done();
  }
});
