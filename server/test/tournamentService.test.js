// Tests for the per-month UVS store (sources/uvsStore.js) and serving by time range
// (tournamentService.js): the month split, moving the old single file in, range filtering,
// paging, search, the Meta Breakdown's rows and the one-sync-at-a-time lock. No network.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { metaRow, monthOf, openUvsStore, summarise } from '../src/sources/uvsStore.js';
import { refreshUvs } from '../src/sources/uvs.js';
import { createTournamentService, matches, sinceOf } from '../src/tournamentService.js';

const DAY = 86400;
const NOW = Date.UTC(2026, 10, 23) / 1000; // 23 Nov 2026
const tmp = () => mkdtempSync(path.join(tmpdir(), 'rbdb-tsvc-'));

const standing = (n, leader = null, extra = {}) => ({ standing: n, name: `P${n}`, id: String(n), leader, wins: 3, losses: 1, draws: 0, decklist: null, deckObj: null, ...extra });
/** A UVS row `daysAgo` days before NOW. */
const uvsRow = (id, daysAgo, { players = 10, leader = 'Kennen, Heart of the Tempest', name = `Local ${id}`, country = 'Germany' } = {}) => ({
  tid: `uvs-${id}`,
  source: 'uvs',
  uvsId: id,
  name,
  startDate: NOW - daysAgo * DAY,
  endDate: NOW - daysAgo * DAY,
  country,
  state: null,
  city: null,
  online: false,
  topCut: 0,
  players,
  standings: Array.from({ length: players }, (_, i) => standing(i + 1, i === 0 ? leader : null)),
});
/** A TopDeck cache with one tournament per entry: [tid, daysAgo, { decks }]. */
const topdeckCache = (rows) => ({
  fetchedAt: '2026-11-20T00:00:00.000Z',
  tournaments: Object.fromEntries(
    rows.map(([tid, daysAgo, { decks = true, name = `TopDeck ${tid}`, players = 40 } = {}]) => [
      tid,
      {
        tid,
        name,
        startDate: NOW - daysAgo * DAY,
        endDate: NOW - daysAgo * DAY + 3600,
        country: 'United States',
        topCut: 8,
        players,
        standings: Array.from({ length: 10 }, (_, i) =>
          standing(i + 1, 'Ahri, Nine-Tailed Fox', decks ? { deckObj: { Legend: { 'Ahri, Nine-Tailed Fox': 1 }, 'Main Deck': { Cleave: 3 } } } : {}),
        ),
      },
    ]),
  ),
});

async function storeWith(dir, rows) {
  const store = await openUvsStore({ dir, legacyFile: path.join(dir, 'none.json') });
  for (const r of rows) await store.put(r);
  await store.flush();
  return store;
}

test('the store keeps a file per month, with list and meta summaries, and only a few months in memory', async () => {
  const dir = tmp();
  try {
    // 10 months, newest first, as a refresh adds them
    const rows = Array.from({ length: 10 }, (_, i) => uvsRow(i + 1, i * 31 + 1, { leader: i % 2 ? null : 'Kennen, Heart of the Tempest' }));
    const store = await storeWith(dir, rows);
    const months = [...new Set(rows.map((r) => monthOf(r.endDate)))];
    assert.equal(months.length, 10);
    for (const m of months) {
      for (const kind of ['', '.list', '.meta', '.search', '.players']) assert.ok(existsSync(path.join(dir, `${m}${kind}.json`)));
    }
    const index = JSON.parse(readFileSync(path.join(dir, 'index.json'), 'utf8'));
    assert.equal(index.events['3'], monthOf(rows[2].endDate));
    assert.deepEqual(Object.keys(index.months).sort(), [...months].sort());
    assert.equal(index.months[months[0]].count, 1);
    assert.equal(index.months[months[1]].meta, 0); // no legend: no meta row
    assert.equal(index.months[months[1]].players, 0); // nor a players row
    assert.deepEqual(JSON.parse(readFileSync(path.join(dir, `${months[0]}.players.json`), 'utf8'))[0].rows, [[1, 'Kennen, Heart of the Tempest', 3, 1, 0]]);
    // The list summary has the top 8 without decklists
    const list = JSON.parse(readFileSync(path.join(dir, `${months[0]}.list.json`), 'utf8'));
    assert.equal(list[0].top.length, 8);
    assert.equal(list[0].top[0].hasDeck, false);
    assert.equal(list[0].standings, undefined);
    // Reading back through the store (months are read again from disk when needed)
    assert.equal((await store.get('uvs-10')).players, 10);
    assert.equal(await store.get('uvs-99'), null);
    assert.ok(store.has(1) && !store.has(99));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a tournament whose date moves to another month is moved there', async () => {
  const dir = tmp();
  try {
    const store = await storeWith(dir, [uvsRow(1, 1)]);
    await store.put({ ...uvsRow(1, 1), startDate: NOW - 60 * DAY, endDate: NOW - 60 * DAY });
    await store.flush();
    const m = monthOf(NOW - 60 * DAY);
    assert.equal(store.index.events['1'], m);
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(path.join(dir, `${monthOf(NOW - DAY)}.json`), 'utf8')).tournaments), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the old single file is moved in on first use, sync state and all', async () => {
  const dir = tmp();
  try {
    const legacyFile = path.join(dir, 'tournaments-uvs.json');
    const legacy = {
      version: 1,
      fetchedAt: '2026-11-23T10:00:00.000Z',
      minPlayers: 0,
      windows: { 1795000000: { done: true, end: 1795600000, fetchedAt: '2026-11-23T10:00:00.000Z' } },
      pending: { 77: { roundId: 5, start: NOW, event: { id: 77 } } },
      empty: { 66: true },
      tournaments: { 'uvs-1': uvsRow(1, 2), 'uvs-2': uvsRow(2, 40) },
    };
    writeFileSync(legacyFile, JSON.stringify(legacy));
    const store = await openUvsStore({ dir: path.join(dir, 'uvs'), legacyFile });
    assert.equal(store.count(), 2);
    assert.deepEqual(store.index.pending, legacy.pending);
    assert.deepEqual(store.index.empty, legacy.empty);
    assert.deepEqual(store.index.windows, legacy.windows);
    assert.equal(store.index.minPlayers, 0);
    assert.ok(!existsSync(legacyFile) && existsSync(`${legacyFile}.migrated`)); // kept, out of the way
    assert.equal((await store.get('uvs-2')).name, 'Local 2');
    // Opening again uses the index, not the (moved) old file
    const again = await openUvsStore({ dir: path.join(dir, 'uvs'), legacyFile });
    assert.equal(again.count(), 2);
    // The service moves it in too when it's the first to look
    const dir2 = tmp();
    writeFileSync(path.join(dir2, 'old.json'), JSON.stringify(legacy));
    const svc = createTournamentService({ topdeckOn: false, uvsDir: path.join(dir2, 'uvs'), legacyFile: path.join(dir2, 'old.json') });
    assert.equal((await svc.list({ range: 'all', nodecks: true, nowSec: NOW })).total, 2);
    rmSync(dir2, { recursive: true, force: true });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('list: the range, decklists only unless nodecks, newest first, both sources', async () => {
  const dir = tmp();
  try {
    await storeWith(dir, [uvsRow(1, 1), uvsRow(2, 20), uvsRow(3, 100), uvsRow(4, 300)]);
    const td = topdeckCache([['td-new', 5], ['td-old', 200], ['td-nodecks', 10, { decks: false }]]);
    const svc = createTournamentService({ loadTopdeck: async () => td, uvsDir: dir });
    const tids = async (opts) => (await svc.list({ nowSec: NOW, ...opts })).tournaments.map((t) => t.tid);
    // Default: decklists only (UVS has none)
    assert.deepEqual(await tids({ range: '1m' }), ['td-new']);
    assert.deepEqual(await tids({ range: 'all' }), ['td-new', 'td-old']);
    // With nodecks: everything in the range, newest first
    assert.deepEqual(await tids({ range: '1m', nodecks: true }), ['uvs-1', 'td-new', 'td-nodecks', 'uvs-2']);
    assert.deepEqual(await tids({ range: '6m', nodecks: true }), ['uvs-1', 'td-new', 'td-nodecks', 'uvs-2', 'uvs-3']);
    const all = await svc.list({ range: 'all', nodecks: true, nowSec: NOW });
    assert.equal(all.total, 7);
    assert.equal(all.all, 7);
    assert.deepEqual(all.tournaments.map((t) => t.source), ['uvs', 'topdeck', 'topdeck', 'uvs', 'uvs', 'topdeck', 'uvs']);
    assert.equal(all.tournaments[1].top.length, 8);
    assert.equal(all.tournaments[1].top[0].hasDeck, true);
    assert.equal(all.tournaments[1].top[0].deckObj, undefined); // no decklists in the list
    // An empty range still says whether there are tournaments at all
    const none = await svc.list({ range: '1m', nowSec: NOW + 400 * DAY });
    assert.deepEqual([none.total, none.all], [0, 7]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('list: pages of `limit` rows, counted without reading months wholly in the range', async () => {
  const dir = tmp();
  try {
    // 60 events over ~6 months, two a few days apart
    await storeWith(dir, Array.from({ length: 60 }, (_, i) => uvsRow(i + 1, i * 3 + 1)));
    const svc = createTournamentService({ topdeckOn: false, uvsDir: dir });
    const pages = [];
    for (let offset = 0; offset < 60; offset += 25) pages.push(await svc.list({ range: 'all', nodecks: true, offset, limit: 25, nowSec: NOW }));
    assert.deepEqual(pages.map((p) => p.tournaments.length), [25, 25, 10]);
    assert.ok(pages.every((p) => p.total === 60));
    const ids = pages.flatMap((p) => p.tournaments.map((t) => t.uvsId));
    assert.deepEqual(ids, Array.from({ length: 60 }, (_, i) => i + 1)); // newest first, none twice or missed
    // Past the end: empty, still the total
    const past = await svc.list({ range: 'all', nodecks: true, offset: 100, limit: 25, nowSec: NOW });
    assert.deepEqual([past.total, past.tournaments.length], [60, 0]);
    // The range's first month is only partly in it: counted from its rows
    const month = await svc.list({ range: '1m', nodecks: true, limit: 5, nowSec: NOW });
    assert.equal(month.total, 11); // days 1, 4, ..., 31
    assert.equal(month.tournaments.length, 5);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('list: search on the server (name, place, top-8 legends), across every month of the range', async () => {
  const dir = tmp();
  try {
    await storeWith(dir, [uvsRow(1, 1, { name: 'Café Cup', country: 'France' }), uvsRow(2, 90, { leader: 'Jinx, Loose Cannon' }), uvsRow(3, 200)]);
    const svc = createTournamentService({ topdeckOn: false, uvsDir: dir });
    const q = async (text) => (await svc.list({ range: 'all', nodecks: true, q: text, nowSec: NOW })).tournaments.map((t) => t.uvsId);
    assert.deepEqual(await q('cafe'), [1]);
    assert.deepEqual(await q('france cup'), [1]);
    assert.deepEqual(await q('jinx'), [2]);
    assert.deepEqual(await q('kennen germany'), [3]);
    assert.equal((await svc.list({ range: 'all', nodecks: true, q: 'jinx', nowSec: NOW })).total, 1);
    assert.ok(matches({ name: 'X', top: [] }, '  '));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('UVS events TopDeck also has are left out of the list and the breakdown', async () => {
  const dir = tmp();
  try {
    await storeWith(dir, [uvsRow(1, 5, { name: 'Big Store Summer Cup', players: 40 }), uvsRow(2, 5, { name: 'Other' })]);
    const td = topdeckCache([['td', 5, { name: 'Summer Cup at Big Store', players: 41 }]]);
    const svc = createTournamentService({ loadTopdeck: async () => td, uvsDir: dir });
    const list = await svc.list({ range: '1m', nodecks: true, nowSec: NOW });
    assert.deepEqual(list.tournaments.map((t) => t.tid).sort(), ['td', 'uvs-2']);
    assert.deepEqual((await svc.meta({ range: '1m', nowSec: NOW })).map((t) => t.tid).sort(), ['td', 'uvs-2']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('meta and decklists: the range only; top-cut legends; UVS players without decklists', async () => {
  const dir = tmp();
  try {
    await storeWith(dir, [uvsRow(1, 3), uvsRow(2, 50), uvsRow(3, 4, { leader: null })]);
    const td = topdeckCache([['td-a', 2], ['td-b', 100]]);
    const svc = createTournamentService({ loadTopdeck: async () => td, uvsDir: dir });
    const meta = await svc.meta({ range: '1m', nowSec: NOW });
    assert.deepEqual(meta.map((t) => t.tid), ['td-a', 'uvs-1']); // uvs-3 has no legends
    assert.deepEqual(meta[1].top.slice(0, 2), [{ standing: 1, leader: 'Kennen, Heart of the Tempest' }, { standing: 2, leader: null }]);
    assert.equal(meta[1].top.length, 8);
    assert.deepEqual((await svc.meta({ range: 'all', nowSec: NOW })).map((t) => t.tid), ['td-a', 'uvs-1', 'uvs-2', 'td-b']);
    const decks = await svc.decklists({ range: '1m', nowSec: NOW });
    // TopDeck's decklists, and UVS's players with a legend (results only: no card fields)
    assert.ok(decks.filter((d) => d.tid === 'td-a').length > 0 && decks.filter((d) => d.tid === 'td-a').every((d) => d.cards));
    assert.deepEqual(decks.filter((d) => d.tid.startsWith('uvs-')), [{ tid: 'uvs-1', standing: 1, leader: 'Kennen, Heart of the Tempest', top8: true, wins: 3, losses: 1, draws: 0 }]);
    assert.equal(new Set(decks.map((d) => d.tid)).size, 2); // the range only
    assert.equal((await svc.decklists({ range: 'all', nowSec: NOW })).filter((d) => d.tid === 'td-b').length, 10);
    // One tournament's standings and decks, from either source
    assert.equal((await svc.standings('uvs-2')).standings.length, 10);
    assert.equal((await svc.standings('td-b')).standings.length, 10);
    assert.deepEqual((await svc.decks('uvs-2')).top, []);
    assert.equal(await svc.standings('uvs-404'), null);
    // metaRow: tournaments with decklists count even without legends
    assert.ok(metaRow({ tid: 'x', topCut: 4, standings: [standing(1, null, { hasDeck: true })] }));
    assert.equal(metaRow({ tid: 'x', standings: [standing(1)] }), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the service notices a refresh by another process (the index changes) and reads it again', async () => {
  const dir = tmp();
  try {
    await storeWith(dir, [uvsRow(1, 1)]);
    const svc = createTournamentService({ topdeckOn: false, uvsDir: dir });
    const before = await svc.version();
    assert.equal((await svc.list({ range: '1m', nodecks: true, nowSec: NOW })).total, 1);
    await new Promise((r) => setTimeout(r, 20)); // a newer modification time
    await storeWith(dir, [uvsRow(2, 2)]);
    assert.notEqual(await svc.version(), before);
    assert.equal((await svc.list({ range: '1m', nodecks: true, nowSec: NOW })).total, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('one UVS sync at a time: a second one returns busy; a lock left by a finished process is taken over', async () => {
  const dir = tmp();
  try {
    const uvsDir = path.join(dir, 'uvs');
    let release;
    const slow = new Promise((r) => (release = r));
    const fetchImpl = async () => {
      await slow;
      return { ok: true, status: 200, json: async () => ({ next: null, results: [] }) };
    };
    const opts = { dir: uvsDir, legacyFile: path.join(dir, 'none.json'), topdeckRows: async () => [], gapMs: 0, requestCap: 2, now: () => NOW * 1000, log: () => {} };
    const first = refreshUvs({ ...opts, fetchImpl });
    await new Promise((r) => setTimeout(r, 30));
    const second = await refreshUvs({ ...opts, fetchImpl });
    assert.equal(second.status, 'busy');
    release();
    assert.equal((await first).status, 'partial');
    assert.ok(!existsSync(path.join(uvsDir, '.lock')));
    // A stale lock (a process id that isn't running)
    writeFileSync(path.join(uvsDir, '.lock'), '999999');
    assert.notEqual((await refreshUvs({ ...opts, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ next: null, results: [] }) }) })).status, 'busy');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('sinceOf and summarise', () => {
  assert.equal(sinceOf('1m', NOW), NOW - 31 * DAY);
  assert.equal(sinceOf('6m', NOW), NOW - 183 * DAY);
  assert.equal(sinceOf('all', NOW), -Infinity);
  assert.equal(sinceOf('2w', NOW), NOW - 31 * DAY); // unknown: the default
  const { list, meta } = summarise({ a: uvsRow(1, 5), b: uvsRow(2, 1), c: { ...uvsRow(3, 2), standings: [] } });
  assert.deepEqual(list.map((r) => r.uvsId), [2, 1]); // newest first, none without standings
  assert.equal(meta.length, 2);
});

test('duplicateCheck gives the same answers as isDuplicate, comparing only rows within a day', async () => {
  const { duplicateCheck, searchRow } = await import('../src/sources/uvsStore.js');
  const { isDuplicate } = await import('../src/sources/uvs.js');
  const td = Object.values(topdeckCache([['a', 5, { name: 'Summer Cup at Big Store', players: 41 }], ['b', 40, { name: 'Winter Cup', players: 100 }], ['c', 5, { name: 'Other', players: 300 }]]).tournaments);
  const dup = duplicateCheck(td);
  const rows = [uvsRow(1, 5, { name: 'Big Store Summer Cup', players: 40 }), uvsRow(2, 40, { name: 'Winter Cup', players: 100 }), uvsRow(3, 41.5, { name: 'Winter Cup', players: 100 }), uvsRow(4, 5, { players: 301 }), uvsRow(5, 5, { players: 20 }), uvsRow(6, 12)];
  for (const r of rows) assert.equal(dup(r), isDuplicate(r, td), r.tid);
  assert.deepEqual(rows.map(dup), [true, true, false, true, false, false]);
  // Search rows carry what the check and the search need
  const s = searchRow(uvsRow(7, 1, { name: 'Café Cup' }));
  assert.deepEqual([s.tid, s.n, s.p, s.h], ['uvs-7', 'Café Cup', 10, 'cafe cup germany kennen heart of the tempest']);
});

test('decklists: every UVS player with a legend, as meta counts them, even below the top cut; old months without a players file', async () => {
  const dir = tmp();
  try {
    // uvs-1: legends in 1st and 12th (12th is outside the top 8); uvs-2: a legend only in 10th, so no meta row
    const one = uvsRow(1, 3, { players: 12 });
    one.standings[11].leader = 'Jinx, Loose Cannon';
    const two = uvsRow(2, 4, { players: 12, leader: null });
    two.standings[9].leader = 'Ahri, Nine-Tailed Fox';
    await storeWith(dir, [one, two]);
    const svc = createTournamentService({ loadTopdeck: async () => null, uvsDir: dir });
    const meta = await svc.meta({ range: '1m', nowSec: NOW });
    assert.deepEqual(meta.map((t) => t.tid), ['uvs-1']);
    const rows = (await svc.decklists({ range: '1m', nowSec: NOW })).map((d) => [d.tid, d.standing, d.leader, d.top8]);
    assert.deepEqual(rows.sort(), [
      ['uvs-1', 1, 'Kennen, Heart of the Tempest', true],
      ['uvs-1', 12, 'Jinx, Loose Cannon', false],
      ['uvs-2', 10, 'Ahri, Nine-Tailed Fox', false],
    ]);
    // A month written before the players files: made from the full month instead
    const m = monthOf(one.endDate);
    unlinkSync(path.join(dir, `${m}.players.json`));
    const fresh = createTournamentService({ loadTopdeck: async () => null, uvsDir: dir });
    assert.equal((await fresh.decklists({ range: '1m', nowSec: NOW })).length, 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
