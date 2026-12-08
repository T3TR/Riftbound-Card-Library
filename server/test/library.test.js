// Tests for the Library: deck and group validation, file storage, the REST routes and
// the move of older saved groups.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import express from 'express';
import { LibraryError, deckStore, groupStore, libraryRouter, migrateGroups, slugify, validateDeck, validateGroup } from '../src/library.js';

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
  assert.deepEqual(validateDeck({ ...jinx, extra: 'dropped', name: '  Jinx  ' }), { ...jinx, tags: [], name: 'Jinx' });
  assert.deepEqual(validateDeck({ name: 'Empty' }), { name: 'Empty', tags: [], legend: null, champion: null, battlefields: [], runes: [], main: [], sideboard: [] });
  assert.equal(validateDeck({ name: 'x', championAt: 3 }).championAt, 3);
  for (const bad of [0, -1, 1.5, '2', 10000]) assert.equal('championAt' in validateDeck({ name: 'x', championAt: bad }), false);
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

test('validateGroup: a type, and copies by type', () => {
  assert.deepEqual(validateGroup({ name: 'Burn', cards: ['a-1', 'b-2'], other: 1 }), { name: 'Burn', type: 'synergy', tags: [], cards: ['a-1', 'b-2'] }); // no type: synergy
  assert.deepEqual(validateGroup({ name: 'Old', type: 'mechanical', cards: [] }).type, 'synergy'); // the old name
  assert.deepEqual(validateGroup({ name: 'Empty', type: 'combo' }), { name: 'Empty', type: 'combo', tags: [], cards: [] });
  assert.deepEqual(validateGroup({ name: 'T', tags: [' Aggro ', 'aggro', 'Testing'] }).tags, ['Aggro', 'Testing']); // tags as a deck's
  assert.throws(() => validateGroup({ name: 'Dup', type: 'synergy', cards: ['a-1', 'a-1'] }), /each card once/);
  assert.deepEqual(validateGroup({ name: 'C', type: 'combo', cards: ['a-1', 'a-1', 'a-1', 'b-2'] }).cards.length, 4);
  assert.throws(() => validateGroup({ name: 'C', type: 'combo', cards: ['a-1', 'a-1', 'a-1', 'a-1'] }), /at most 3 copies/);
  assert.throws(() => validateGroup({ name: 'X', type: 'other' }), /type must be/);
  assert.throws(() => validateGroup({ name: 'Big', cards: Array.from({ length: 61 }, (_, i) => `c-${i}`) }), /at most 60/);
});

test('migrateGroups: data/synergies moves to data/groups, "mechanical" becomes "synergy", after a backup', async () => {
  const { dir, done } = temp();
  try {
    mkdirSync(path.join(dir, 'synergies'));
    const combo = { name: 'Orianna Hold', type: 'combo', cards: ['a-1', 'a-1', 'b-2'] };
    const mech = { name: 'Test', type: 'mechanical', cards: ['c-3', 'd-4'] };
    const untyped = { name: 'Old', cards: ['e-5'] };
    writeFileSync(path.join(dir, 'synergies', 'new-synergy.json'), JSON.stringify(combo));
    writeFileSync(path.join(dir, 'synergies', 'new-synergy-2.json'), JSON.stringify(mech));
    writeFileSync(path.join(dir, 'synergies', 'old.json'), JSON.stringify(untyped));
    const r = await migrateGroups({ dataDir: dir, now: new Date('2026-11-18T10:00:00Z') });
    assert.equal(path.basename(r.backup), 'backup-2026-11-18-10-00-00');
    assert.deepEqual(r.moved.sort(), ['new-synergy-2.json', 'new-synergy.json', 'old.json']);
    assert.deepEqual(r.converted.sort(), ['new-synergy-2.json', 'old.json']);
    const read = (f) => JSON.parse(readFileSync(path.join(dir, 'groups', f), 'utf8'));
    assert.deepEqual(read('new-synergy.json'), combo); // untouched apart from the folder
    assert.deepEqual(read('new-synergy-2.json'), { ...mech, type: 'synergy' });
    assert.deepEqual(read('old.json'), { ...untyped, type: 'synergy' });
    assert.equal(existsSync(path.join(dir, 'synergies')), false);
    assert.deepEqual(readdirSync(path.join(r.backup, 'synergies')).sort(), ['new-synergy-2.json', 'new-synergy.json', 'old.json']);
    assert.deepEqual(JSON.parse(readFileSync(path.join(r.backup, 'synergies', 'new-synergy-2.json'), 'utf8')), mech);
    // Nothing left to do the second time
    assert.deepEqual(await migrateGroups({ dataDir: dir }), { backup: null, moved: [], converted: [] });
    // A stray old type in data/groups is fixed (with a backup too)
    writeFileSync(path.join(dir, 'groups', 'stray.json'), JSON.stringify({ name: 'Stray', type: 'mechanical', cards: [] }));
    const again = await migrateGroups({ dataDir: dir, now: new Date('2026-11-18T11:00:00Z') });
    assert.deepEqual(again.converted, ['stray.json']);
    assert.equal(read('stray.json').type, 'synergy');
  } finally {
    done();
  }
});

test('deck store: create, list, get, rename (the file follows the name), delete; old decks without runes load', async () => {
  const { dir, done } = temp();
  try {
    const store = deckStore(dir);
    const a = await store.create(jinx);
    assert.equal(a.id, 'jinx-loose-cannon');
    const b = await store.create(jinx);
    assert.equal(b.id, 'jinx-loose-cannon-2'); // names may repeat; files don't clash

    // On disk: only the name, tags, card ids and when it was created
    const { createdAt, ...onDisk } = JSON.parse(readFileSync(path.join(dir, 'jinx-loose-cannon.json'), 'utf8'));
    assert.deepEqual(onDisk, { ...jinx, tags: [] });
    assert.equal(a.createdAt, createdAt);

    const renamed = await store.update(a.id, { ...jinx, name: 'Jinx tempo', main: [...jinx.main, 'ogn-003-298'] });
    assert.equal(renamed.id, 'jinx-tempo'); // the file is renamed after the deck
    assert.equal(renamed.name, 'Jinx tempo');
    assert.equal(renamed.createdAt, a.createdAt); // saving keeps when it was created
    await assert.rejects(store.get(a.id), (e) => e.status === 404);
    // Saving without a new name, or a name the file already fits, keeps the file
    assert.equal((await store.update('jinx-tempo', { ...jinx, name: 'Jinx tempo', main: [...jinx.main, 'ogn-003-298'] })).id, 'jinx-tempo');
    assert.equal((await store.update(b.id, { ...jinx, name: 'Jinx: Loose Cannon!' })).id, b.id);
    // A name another deck's file has: the next free one
    assert.equal((await store.update(b.id, { ...jinx, name: 'Jinx tempo' })).id, 'jinx-tempo-2');
    assert.equal((await store.update('jinx-tempo-2', { ...jinx, name: 'Jinx' })).id, 'jinx');
    const jinxId = 'jinx';

    const list = await store.list();
    assert.deepEqual(list.map((d) => d.id).sort(), ['jinx', 'jinx-tempo']);
    const row = list.find((d) => d.id === 'jinx-tempo');
    assert.equal(row.cardCount, 5); // 4 main + champion
    assert.equal(row.createdAt, a.createdAt);
    assert.deepEqual(row.tags, []);
    // Every distinct card id, for the Deck Builder's card search and domains
    const ids = [jinx.legend, jinx.champion, ...jinx.battlefields, ...jinx.runes, ...jinx.main, ...jinx.sideboard, 'ogn-003-298'].filter(Boolean);
    assert.deepEqual([...row.cards].sort(), [...new Set(ids)].sort());

    // A deck saved before runes existed
    const { runes, ...old } = jinx;
    writeFileSync(path.join(dir, 'old.json'), JSON.stringify(old));
    assert.deepEqual((await store.get('old')).runes, []);
    assert.ok(!Number.isNaN(Date.parse((await store.get('old')).createdAt))); // no createdAt: the file's time

    await store.remove(jinxId);
    await assert.rejects(store.get(jinxId), (e) => e.status === 404);
    await assert.rejects(store.get('../../secret'), (e) => e.status === 404);
  } finally {
    done();
  }
});

test('HTTP routes for decks and groups', async () => {
  const { dir, done } = temp();
  const app = express()
    .use('/api/decks', libraryRouter(deckStore(path.join(dir, 'decks'))))
    .use('/api/groups', libraryRouter(groupStore(path.join(dir, 'groups'))));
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
    assert.equal(updated.body.id, 'jinx'); // renamed: the file follows
    assert.equal((await call('GET', '/decks/jinx')).body.champion, 'ogn-030a-298');
    assert.equal((await call('GET', '/decks/new-deck')).status, 404);
    assert.equal((await call('PUT', '/decks/jinx', { name: 'x', main: Array(201).fill('a') })).status, 400);
    assert.equal((await call('PUT', '/decks/jinx', '{bad json')).status, 400);
    assert.equal((await call('PUT', '/decks/missing', jinx)).status, 404);
    assert.equal((await call('DELETE', '/decks/jinx')).status, 204);
    assert.equal((await call('GET', '/decks/jinx')).status, 404);

    const group = await call('POST', '/groups', { name: 'Burn', type: 'combo', tags: ['Aggro'], cards: ['ogn-001-298', 'ogn-001-298'] });
    assert.equal(group.status, 201);
    assert.equal(group.body.id, 'burn');
    assert.equal((await call('PUT', '/groups/burn', { name: 'Burn', type: 'synergy', cards: ['a-1', 'a-1'] })).status, 400);
    assert.deepEqual((await call('GET', '/groups')).body.map((g) => [g.id, g.type, g.cardCount]), [['burn', 'combo', 2]]);
    assert.deepEqual((await call('GET', '/groups')).body[0].tags, ['Aggro']);
    // Older files: "mechanical" or no type read as a synergy
    writeFileSync(path.join(dir, 'groups', 'old.json'), JSON.stringify({ name: 'Old', type: 'mechanical', cards: ['a-1'] }));
    assert.equal((await call('GET', '/groups/old')).body.type, 'synergy');
    assert.equal((await call('DELETE', '/groups/old')).status, 204);
    assert.equal((await call('DELETE', '/groups/burn')).status, 204);
  } finally {
    server.close();
    done();
  }
});

test('deck tags: trimmed, no blanks or repeats, limited', () => {
  assert.deepEqual(validateDeck({ name: 'x', tags: [' Aggro ', 'aggro', '', 'Testing'] }).tags, ['Aggro', 'Testing']);
  assert.throws(() => validateDeck({ name: 'x', tags: 'Aggro' }), /tags must be a list/);
  assert.throws(() => validateDeck({ name: 'x', tags: ['a'.repeat(31)] }), /at most 30/);
  assert.throws(() => validateDeck({ name: 'x', tags: Array.from({ length: 21 }, (_, i) => `t${i}`) }), /At most 20 tags/);
});
