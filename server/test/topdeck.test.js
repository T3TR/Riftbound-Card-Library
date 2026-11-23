// Tests for TopDeck tournaments: normalising, windows, the cached list, and a refresh
// against a fake API shaped like https://topdeck.gg/docs/tournaments-v2.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { HISTORY_START, applyInfo, compactDeck, countryFromAddress, deckRows, legendOf, standingRows, allCards, battlefieldsOf, championOf, dueWindows, metaDecks, playedCards, listRows, normalizeTournament, refreshTournaments, windows } from '../src/sources/topdeck.js';

const SAMPLE = JSON.parse(readFileSync(new URL('./fixtures/topdeck-tournament.json', import.meta.url), 'utf8'));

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

test('normalizeTournament keeps every standing with its compact decklist, the player count and the location', () => {
  const t = normalizeTournament(bulk('cup-1', 1_790_000_000, 30));
  assert.equal(t.tid, 'cup-1');
  assert.equal(t.players, 30);
  assert.equal(t.standings.length, 30);
  assert.equal(t.top, undefined);
  assert.deepEqual(t.standings[0], {
    standing: 1,
    name: 'Player 1',
    id: 'p1',
    leader: 'Ahri, Nine-Tailed Fox',
    wins: 8,
    losses: 1,
    draws: 1,
    decklist: null, // the structured list is kept, the text one isn't needed
    deckObj: { Legend: { 'Ahri, Nine-Tailed Fox': 1 }, 'Main Deck': { Cleave: 3 } },
  });
  assert.equal(t.standings[29].standing, 30);
  // A text-only (or link) decklist is kept as it is
  const text = normalizeTournament({ ...bulk('t', 1, 1), standings: [{ name: 'A', decklist: 'https://example.com/deck', deckObj: null }] });
  assert.deepEqual([text.standings[0].decklist, text.standings[0].deckObj], ['https://example.com/deck', null]);
  assert.deepEqual([t.country, t.city, t.online], ['Germany', 'Berlin', false]);
  assert.equal(normalizeTournament(bulk('online', 1, 4, { address: 'Online' })).online, true);
  assert.equal(normalizeTournament(bulk('none', 1, 4, null)).online, false); // no event page: location unknown, not online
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
  assert.equal(list[0].top.length, 8); // the list has each top 8; the rest come per tournament
  assert.equal(list[0].standings, undefined);
  assert.equal(list[0].top[0].decklist, undefined);
  assert.equal(list[0].top[0].hasDeck, true);
  assert.deepEqual(deckRows(cache, 'a').top[0].deckObj.Legend, { 'Ahri, Nine-Tailed Fox': 1 });
  assert.equal(deckRows(cache, 'a').top.length, 12); // every player who published one
  assert.equal(deckRows(cache, 'nope'), null);
  const full = standingRows(cache, 'a');
  assert.deepEqual([full.players, full.standings.length, full.standings[11].standing, full.standings[11].hasDeck, full.standings[11].deckObj], [12, 12, 12, true, undefined]);
  assert.equal(standingRows(cache, 'nope'), null);
  // A cache from before version 3 (top 8 under `top`) still lists
  const legacy = { tournaments: { old: { tid: 'old', top: [{ standing: 1, name: 'X', leader: null, decklist: null, deckObj: null }] } } };
  assert.deepEqual(listRows(legacy)[0].top.map((s) => s.hasDeck), [false]);
  assert.equal(standingRows(legacy, 'old').standings.length, 1);
  // No legend from TopDeck: the one in the list, as the meta breakdown has it
  const listed = { tournaments: { l: { tid: 'l', standings: [{ standing: 1, name: 'X', leader: null, decklist: null, deckObj: { Legend: { 'Jinx, Loose Cannon': 1 } } }] } } };
  assert.equal(listRows(listed)[0].top[0].leader, 'Jinx, Loose Cannon');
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
    // Next run: only from the newest cached start (day 31) less 3 days, up to now; no /info again
    calls.length = 0;
    await refreshTournaments(opts);
    assert.deepEqual(calls.map((c) => c.body?.start), [HISTORY_START + 28 * day, HISTORY_START + 58 * day]);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).tournaments.first.endDate, HISTORY_START + 2 * day); // kept
    // A full resync searches every window again, keeping the end dates
    calls.length = 0;
    await refreshTournaments({ ...opts, full: true });
    assert.deepEqual(calls.filter((c) => c.method === 'POST').map((c) => c.body.start), [HISTORY_START, HISTORY_START + 30 * day, HISTORY_START + 60 * day]);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).tournaments.first.endDate, HISTORY_START + 2 * day);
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

test('a real (anonymised) TopDeck result: country from the address, leader and deck kept', () => {
  const t = normalizeTournament(SAMPLE);
  assert.equal(t.country, 'USA'); // eventData has no country, the address ends in one
  assert.equal(t.city, 'Columbia');
  assert.equal(t.online, false);
  assert.equal(t.players, 3);
  assert.equal(t.standings[0].leader, 'Azir, Emperor of the Sands');
  assert.deepEqual([t.standings[0].wins, t.standings[0].losses, t.standings[0].draws], [5, 1, 2]);
  assert.ok(t.standings[0].deckObj.Mainboard);
  assert.equal(t.standings[1].leader, null); // no deck submitted: TopDeck sends no leader
  assert.equal(countryFromAddress('Bangy Dreams - Piazzale Lubiana 29/A - Parma'), null);
  assert.equal(countryFromAddress('Calle 1, 28013 Madrid, Spain'), 'Spain');
  // Line breaks, postcodes and unit numbers (UVS addresses)
  assert.equal(countryFromAddress('3 Earls Lane\nCARLISLE\nCA38DG\nUNITED KINGDOM'), 'UNITED KINGDOM');
  assert.equal(countryFromAddress('Budapest, Kresz Géza u 36, 1132 Magyarország'), 'Magyarország');
  assert.equal(countryFromAddress('504 Jurong West Street 51, #04 211, Singapore 640504'), 'Singapore');
  assert.equal(countryFromAddress('119 Nashville Hwy, Columbia, TN 38401'), null); // a state, not a country
  assert.equal(countryFromAddress('259A Upper Thomson Rd, Singapore 574386'), null); // too few parts to tell
  assert.equal(normalizeTournament({ ...SAMPLE, eventData: { address: 'https://discord.gg/abc' } }).online, true);
  assert.equal(normalizeTournament({ ...SAMPLE, eventData: {} }).online, false); // no location: unknown, not online
});

test('an older cache version fetches every window again but keeps end dates', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'topdeck-'));
  const file = path.join(dir, 'tournaments.json');
  try {
    const old = { version: 1, windows: { [HISTORY_START]: { count: 1 } }, tournaments: { 'sample-tid': { tid: 'sample-tid', endDate: 123, infoFetched: true, top: [] } } };
    writeFileSync(file, JSON.stringify(old));
    const posts = [];
    const fetchImpl = async (url, opts) => {
      if (opts.method === 'POST') posts.push(JSON.parse(opts.body).start);
      const body = opts.method === 'POST' ? (JSON.parse(opts.body).start === HISTORY_START ? [SAMPLE] : []) : {};
      return { ok: true, status: 200, headers: new Map(), json: async () => body };
    };
    await refreshTournaments({ key: 'k', fetchImpl, file, postGapMs: 0, getGapMs: 0, log: () => {}, now: () => (HISTORY_START + 40 * 86400) * 1000 });
    const cache = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(cache.version, 3);
    assert.equal(posts[0], HISTORY_START); // fetched again
    assert.equal(cache.tournaments['sample-tid'].endDate, 123);
    assert.equal(cache.tournaments['sample-tid'].country, 'USA');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the search and /info tiers are paced separately: end dates come in while the searches wait', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'topdeck-'));
  const file = path.join(dir, 'tournaments.json');
  try {
    const log = [];
    const fetchImpl = async (url, opts) => {
      if (opts.method === 'POST') {
        const { start } = JSON.parse(opts.body);
        log.push('search');
        const body = [0, 1, 2].map((i) => ({ ...SAMPLE, TID: `t-${start}-${i}` }));
        return { ok: true, status: 200, headers: new Map(), json: async () => body };
      }
      log.push('info');
      return { ok: true, status: 200, headers: new Map(), json: async () => ({ endDate: 1 }) };
    };
    const nowMs = (HISTORY_START + 85 * 86400) * 1000; // three windows
    let clock = nowMs;
    const r = await refreshTournaments({ key: 'k', fetchImpl, file, postGapMs: 40, getGapMs: 0, log: () => {}, now: () => (clock += 1) });
    assert.equal(r.status, 'complete');
    assert.equal(log.filter((x) => x === 'search').length, 3);
    assert.equal(log.filter((x) => x === 'info').length, 9);
    assert.notEqual(log.at(-1), 'search'); // the last search's tournaments still get their info
    assert.ok(log.indexOf('info') < log.lastIndexOf('search')); // info ran before the searches were done
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a timed-out or dropped request is tried again instead of stopping the sync', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'topdeck-'));
  const file = path.join(dir, 'tournaments.json');
  try {
    let infos = 0;
    const fetchImpl = async (url, opts) => {
      if (opts.method === 'POST') return { ok: true, status: 200, headers: new Map(), json: async () => [SAMPLE] };
      if (++infos === 1) throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
      return { ok: true, status: 200, headers: new Map(), json: async () => ({ endDate: 42 }) };
    };
    const r = await refreshTournaments({ key: 'k', fetchImpl, file, postGapMs: 0, getGapMs: 0, log: () => {}, now: () => (HISTORY_START + 10 * 86400) * 1000 });
    assert.equal(r.status, 'complete');
    assert.equal(infos, 2);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).tournaments['sample-tid'].endDate, 42);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('compactDeck: names and copies only, metadata.importedFrom kept, null without cards', () => {
  assert.deepEqual(compactDeck({ Mainboard: { Cleave: { id: 'x', count: 3 }, Gone: { count: 0 } }, Runes: { 'Fury Rune': 7 }, metadata: { game: 'Riftbound', importedFrom: 'https://p.example/d' } }), {
    Mainboard: { Cleave: 3 },
    Runes: { 'Fury Rune': 7 },
    metadata: { importedFrom: 'https://p.example/d' },
  });
  assert.deepEqual(compactDeck({ Mainboard: { Cleave: 3 } }), { Mainboard: { Cleave: 3 } }); // already compact: unchanged
  assert.equal(compactDeck({ metadata: { game: 'Riftbound' } }), null);
  assert.equal(compactDeck(null), null);
});

test('meta breakdown: every player with a known legend, its record and whether it made the top cut', () => {
  const t = normalizeTournament(bulk('cup', 1, 12));
  const decks = metaDecks({ tournaments: { cup: t } });
  assert.equal(decks.length, 12);
  assert.deepEqual(decks.map((d) => d.top8), [...Array(8).fill(true), ...Array(4).fill(false)]);
  assert.deepEqual([decks[0].wins, decks[0].losses, decks[0].draws], [8, 1, 1]);
  const cut4 = metaDecks({ tournaments: { cup: { ...t, topCut: 4 } } });
  assert.equal(cut4.filter((d) => d.top8).length, 4);
  const noDeck = { ...t, standings: t.standings.map((s, i) => (i === 2 ? { ...s, deckObj: null } : s)) };
  // No decklist: still a player on that legend (for the legends tables), without the card fields
  const third = metaDecks({ tournaments: { cup: noDeck } });
  assert.equal(third.length, 12);
  assert.deepEqual(Object.keys(third[2]).sort(), ['draws', 'leader', 'losses', 'standing', 'tid', 'top8', 'wins']);
  const noDeckNoLeader = { ...t, standings: t.standings.map((s, i) => (i === 2 ? { ...s, deckObj: null, leader: null } : s)) };
  assert.equal(metaDecks({ tournaments: { cup: noDeckNoLeader } }).length, 11); // no legend at all: left out
  // No legend from TopDeck: the one in the list
  const noLeader = { ...t, standings: t.standings.map((s, i) => (i === 0 ? { ...s, leader: null } : s)) };
  assert.equal(metaDecks({ tournaments: { cup: noLeader } })[0].leader, 'Ahri, Nine-Tailed Fox');
  const neither = { ...t, standings: [{ ...t.standings[0], leader: null, deckObj: { 'Main Deck': { Cleave: 3 } } }] };
  assert.equal(metaDecks({ tournaments: { cup: neither } }).length, 0);
  assert.equal(legendOf({ decklist: "~~Legend~~\\n1 Kai\\'Sa, Daughter of the Void\\n\\n~~Runes~~" }), "Kai'Sa, Daughter of the Void");
  assert.equal(legendOf({ deckObj: { Mainboard: { Cleave: 3 } } }), null);
});

test('meta breakdown decks: champion and main deck only', () => {
  const [first] = SAMPLE.standings;
  const cards = playedCards(first);
  assert.equal(Object.values(cards).reduce((a, b) => a + b, 0), 40); // 1 champion + 39 main
  assert.equal(cards['Azir, Sovereign'], 1);
  assert.equal(cards['Calm Rune'], undefined); // runes aren't counted
  assert.equal(cards['Azir, Emperor of the Sands'], undefined); // nor the legend
  assert.deepEqual(playedCards({ decklist: first.decklist }), cards); // the text list gives the same
  assert.deepEqual(playedCards({ decklist: 'https://example.com/deck' }), {});
  const t = normalizeTournament(SAMPLE);
  const cache = { tournaments: { [t.tid]: { ...t, topCut: 1 } } };
  const decks = metaDecks(cache);
  assert.equal(decks.length, 1);
  assert.deepEqual(Object.keys(decks[0]).sort(), ['all', 'battlefields', 'cards', 'champion', 'draws', 'leader', 'losses', 'standing', 'tid', 'top8', 'wins']);
  assert.equal(decks[0].champion, 'Azir, Sovereign');
  assert.equal(championOf({ decklist: first.decklist }), 'Azir, Sovereign'); // the text list gives the same
  assert.equal(championOf({ deckObj: { Mainboard: {} } }), null);
  const total = (m) => Object.values(m).reduce((a, b) => a + b, 0);
  assert.equal(total(decks[0].all), 1 + 1 + 3 + 12 + 39 + 10); // every section, sideboard included
  assert.deepEqual(allCards({ decklist: first.decklist }), decks[0].all); // the text list gives the same
  assert.deepEqual(decks[0].battlefields, ['Hall of Legends', 'Seat of Power', 'Trifarian War Camp']);
  assert.deepEqual(battlefieldsOf({ decklist: first.decklist }), decks[0].battlefields); // the text list gives the same
  assert.deepEqual(battlefieldsOf({ decklist: 'https://example.com/deck' }), []);
  assert.equal(decks[0].leader, 'Azir, Emperor of the Sands');
});

test('a normal refresh searches only from the newest cached tournament forward', () => {
  const day = 86400;
  const now = HISTORY_START + 400 * day;
  const all = windows(now);
  const fetched = Object.fromEntries(all.map(([s]) => [s, { count: 1 }]));
  const cache = { windows: fetched, tournaments: { a: { startDate: HISTORY_START + 395 * day }, b: { startDate: HISTORY_START + 100 * day } } };
  assert.deepEqual(dueWindows(cache, now), [[HISTORY_START + 392 * day, now]]); // one search: newest start less 3 days, to now
  assert.equal(dueWindows(cache, now, { full: true }).length, all.length);
  assert.equal(dueWindows({ windows: {}, tournaments: {} }, now).length, all.length); // nothing cached: everything
  // an interrupted first sync resumes the windows it missed, plus the newest
  const partial = { windows: { [all[0][0]]: { count: 1 } }, tournaments: { a: { startDate: HISTORY_START + 5 * day } } };
  const due = dueWindows(partial, now);
  assert.ok(due.length > 1 && due.every(([s]) => s !== all[0][0]));
});
