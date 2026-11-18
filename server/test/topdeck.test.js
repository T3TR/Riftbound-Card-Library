// Tests for TopDeck tournaments: normalising, windows, the cached list, and a refresh
// against a fake API shaped like https://topdeck.gg/docs/tournaments-v2.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { HISTORY_START, applyInfo, deckRows, listRows, normalizeTournament, refreshTournaments, windows } from '../src/sources/topdeck.js';

const standing = (i, leader, extra = {}) => ({
  name: `Player ${i}`,
  id: `p${i}`,
  leader,
  wins: 9 - i,
  losses: i,
  draws: i % 2,
  decklist: `~~Legend~~\n1 ${leader}\n\n~~Main Deck~~\n3 Cleave`,
  deckObj: { Legend: { [leader]: { count: 1 } }, 'Main Deck': { Cleave: { count: 3 } } },
  ...extra,
});
const bulk = (tid, startDate, n = 12, eventData = { city: 'Berlin', state: 'Berlin', country: 'Germany' }) => ({
  TID: tid,
  tournamentName: `Cup ${tid}`,
  swissNum: 5,
  startDate,
  game: 'Riftbound',
  format: 'Constructed',
  topCut: 8,
  ...(eventData ? { eventData } : {}),
  standings: Array.from({ length: n }, (_, i) => standing(i + 1, i % 2 ? 'Jinx, Loose Cannon' : 'Ahri, Nine-Tailed Fox')),
});

test('normalizeTournament keeps the top 8 with decklists, the player count and the location', () => {
  const t = normalizeTournament(bulk('cup-1', 1_790_000_000, 30));
  assert.equal(t.tid, 'cup-1');
  assert.equal(t.players, 30);
  assert.equal(t.top.length, 8);
  assert.deepEqual(
    { ...t.top[0], decklist: Boolean(t.top[0].decklist), deckObj: Boolean(t.top[0].deckObj) },
    { standing: 1, name: 'Player 1', id: 'p1', leader: 'Ahri, Nine-Tailed Fox', wins: 8, losses: 1, draws: 1, decklist: true, deckObj: true },
  );
  assert.equal(t.top[7].standing, 8);
  assert.deepEqual([t.country, t.city, t.online], ['Germany', 'Berlin', false]);
  assert.equal(normalizeTournament(bulk('online', 1, 4, { address: 'Online' })).online, true);
  assert.equal(normalizeTournament(bulk('none', 1, 4, null)).online, true); // no event page: no place
});

test('applyInfo adds the end date and fills in a missing location', () => {
  const t = applyInfo(normalizeTournament(bulk('x', 100, 4, null)), { endDate: 200, location: { country: 'France', city: 'Paris' } });
  assert.deepEqual([t.endDate, t.country, t.city, t.infoFetched], [200, 'France', 'Paris', true]);
  assert.equal(applyInfo(normalizeTournament(bulk('y', 100)), { endDate: null }).endDate, null);
});

test('30-day windows from the start of Riftbound, and the page list without decklists, newest first', () => {
  const w = windows(HISTORY_START + 65 * 86400);
  assert.deepEqual(w.map(([s, e]) => [(s - HISTORY_START) / 86400, (e - HISTORY_START) / 86400]), [[0, 30], [30, 60], [60, 65]]);
  const cache = {
    tournaments: {
      a: { ...normalizeTournament(bulk('a', 100)), endDate: 300 },
      b: normalizeTournament(bulk('b', 500)), // no end date yet: its start date sorts it
    },
  };
  const list = listRows(cache);
  assert.deepEqual(list.map((t) => t.tid), ['b', 'a']);
  assert.equal(list[0].top[0].decklist, undefined);
  assert.equal(list[0].top[0].hasDeck, true);
  assert.equal(deckRows(cache, 'a').top[0].decklist.startsWith('~~Legend~~'), true);
  assert.equal(deckRows(cache, 'nope'), null);
});

test('refresh: every window the first time, recent ones later; /info once per tournament; key header; no key, no calls', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'topdeck-'));
  const file = path.join(dir, 'tournaments.json');
  const calls = [];
  const day = 86400;
  const fakeFetch = async (url, opts) => {
    const u = new URL(url);
    calls.push({ path: u.pathname, method: opts.method, key: opts.headers.Authorization, body: opts.body ? JSON.parse(opts.body) : null });
    const json = (v) => ({ ok: true, status: 200, headers: new Map(), json: async () => v });
    if (opts.method === 'POST') {
      const { start } = JSON.parse(opts.body);
      return json(start === HISTORY_START ? [bulk('first', HISTORY_START + day)] : start === HISTORY_START + 30 * day ? [bulk('second', HISTORY_START + 31 * day), { ...bulk('team', 1), isTeamEvent: true }] : []);
    }
    const tid = u.pathname.split('/')[4]; // /api/v2/tournaments/{TID}/info
    return json({ tid, endDate: tid === 'first' ? HISTORY_START + 2 * day : null, location: { country: 'Germany' } });
  };
  try {
    assert.equal((await refreshTournaments({ key: null, fetchImpl: fakeFetch, file })).status, 'disabled');
    assert.equal(calls.length, 0);
    const now = () => (HISTORY_START + 75 * day) * 1000; // windows: 0-30, 30-60, 60-75
    const opts = { key: 'td_key', fetchImpl: fakeFetch, file, now, postGapMs: 0, getGapMs: 0, log: () => {} };
    const r = await refreshTournaments(opts);
    assert.equal(r.status, 'complete');
    const posts = calls.filter((c) => c.method === 'POST');
    assert.equal(posts.length, 3);
    assert.deepEqual(posts[0].body, { game: 'Riftbound', format: 'Constructed', start: HISTORY_START, end: HISTORY_START + 30 * day, columns: ['name', 'id', 'decklist', 'wins', 'losses', 'draws'] });
    assert.ok(calls.every((c) => c.key === 'td_key'));
    assert.deepEqual(calls.filter((c) => c.method === 'GET').map((c) => c.path).sort(), ['/api/v2/tournaments/first/info', '/api/v2/tournaments/second/info']);
    const cache = JSON.parse(readFileSync(file, 'utf8'));
    assert.deepEqual(Object.keys(cache.tournaments).sort(), ['first', 'second']); // the team event is left out
    assert.equal(cache.tournaments.first.endDate, HISTORY_START + 2 * day);
    // Next run: only the two most recent windows, and no /info again
    calls.length = 0;
    await refreshTournaments(opts);
    assert.deepEqual(calls.map((c) => c.body?.start), [HISTORY_START + 30 * day, HISTORY_START + 60 * day]);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).tournaments.first.endDate, HISTORY_START + 2 * day); // kept
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a refused key is an error, not a crash; 429 waits for Retry-After and tries again', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'topdeck-'));
  const file = path.join(dir, 'tournaments.json');
  try {
    const refused = async () => ({ ok: false, status: 401, headers: new Map(), json: async () => ({ error: 'Invalid API key' }) });
    const r = await refreshTournaments({ key: 'bad', fetchImpl: refused, file, postGapMs: 0, getGapMs: 0, log: () => {} });
    assert.equal(r.status, 'error');
    assert.match(r.message, /refused the API key/);
    let n = 0;
    const limited = async (url, opts) => {
      n++;
      if (n === 1) return { ok: false, status: 429, headers: new Map([['retry-after', '0']]), json: async () => ({}) };
      return { ok: true, status: 200, headers: new Map(), json: async () => (opts.method === 'POST' ? [] : {}) };
    };
    const r2 = await refreshTournaments({ key: 'k', fetchImpl: limited, file, postGapMs: 0, getGapMs: 0, log: () => {}, now: () => (HISTORY_START + 10 * 86400) * 1000 });
    assert.equal(r2.status, 'complete');
    assert.equal(n, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
