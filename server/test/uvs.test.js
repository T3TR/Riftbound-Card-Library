// Tests for UVS Games tournaments: normalising, the end date, the country, which events are
// kept, TopDeck duplicates, merging both sources, and a refresh against a fake API shaped like
// https://api.riftbound.uvsgames.com/api/v2 (no network).
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { listRows, metaDecks, standingRows } from '../src/sources/topdeck.js';
import { dueWindows, endDateOf, isDuplicate, lastRound, mergeSources, minPlayers, normalizeEvent, normalizeName, qualifies, refreshUvs, similarNames, storeCountry, topCutOf, venueCountry, windows } from '../src/sources/uvs.js';

const DAY = 86400;
const round = (id, n, extra = {}) => ({ id, round_number: n, status: 'COMPLETE', ...extra });
// Shaped like event 1227032 (Riftbound Regional Championship: Europe), trimmed
const event = (id = 1227032, extra = {}) => ({
  id,
  name: 'Riftbound Regional Championship: Europe',
  start_datetime: '2026-11-06T09:00:00+00:00',
  end_datetime: '2026-11-07T00:00:00+00:00', // an estimate: not used
  is_end_datetime_estimated: true,
  settings: { event_lifecycle_status: 'EVENT_FINISHED', is_team_event: false, maximum_number_of_players_in_match: 2 },
  starting_player_count: 315,
  full_address: 'Messepiazza 1, 70629 Stuttgart, Germany',
  event_address_override: 'Messepiazza 1, 70629 Stuttgart, Germany',
  event_is_online: false,
  latitude: 48.69,
  longitude: 9.19,
  top_cut_size: null,
  store: { country: 'US', full_address: '3150 Paradise Rd, Las Vegas, NV 89109, USA' }, // the organiser, not the venue
  gameplay_format: { name: 'Constructed' },
  is_test_event: false,
  tournament_phases: [
    // Out of order on purpose
    { order_in_phases: 3, round_type: 'RANKED_SINGLE_ELIMINATION', number_of_rounds: 3, rounds: [round(1573083, 15), round(1573081, 13), round(1573082, 14)] },
    { order_in_phases: 1, round_type: 'SWISS', number_of_rounds: 6, rounds: [round(1570555, 1), round(1570560, 6)] },
    { order_in_phases: 2, round_type: 'SWISS', number_of_rounds: 6, rounds: [round(1571090, 7), round(1571095, 12)] },
  ],
  ...extra,
});
const standing = (rank, name, legend, [w, l, d] = [3, 1, 0], playerId = rank * 10) => ({
  player: { id: playerId, best_identifier: `${name} (real name)` },
  user_event_status: { best_identifier: name, matches_won: w, matches_lost: l, matches_drawn: d, deck_defining_card: legend ? { name: legend } : null },
  rank,
  record: `${w}-${l}-${d}`,
});
const STANDINGS = [
  standing(2, 'Runner Up', 'Jinx, Loose Cannon', [11, 3, 1]),
  standing(1, 'ASC Evansrhim', 'Kennen, Heart of the Tempest', [12, 2, 1], 113672),
  standing(3, 'No Legend', null),
];

test('normalizeEvent: the TopDeck row shape, standings in placing order, venue country, no decklists', () => {
  const t = normalizeEvent(event(), STANDINGS);
  assert.equal(t.tid, 'uvs-1227032');
  assert.equal(t.source, 'uvs');
  assert.equal(t.uvsId, 1227032);
  assert.equal(t.name, 'Riftbound Regional Championship: Europe');
  assert.equal(t.startDate, Date.UTC(2026, 10, 6, 9) / 1000);
  assert.equal(t.endDate, t.startDate); // no round timestamps: the start, not the estimated end
  assert.equal(t.country, 'Germany'); // the venue's, not store.country (US)
  assert.equal(t.online, false);
  assert.deepEqual([t.latitude, t.longitude], [48.69, 9.19]);
  assert.equal(t.topCut, 8); // a final 3-round single elimination
  assert.equal(t.players, 3);
  assert.deepEqual(t.standings[0], {
    standing: 1,
    name: 'ASC Evansrhim',
    id: '113672',
    leader: 'Kennen, Heart of the Tempest',
    wins: 12,
    losses: 2,
    draws: 1,
    decklist: null,
    deckObj: null,
  });
  assert.deepEqual(t.standings.map((s) => s.standing), [1, 2, 3]);
  assert.equal(t.standings[2].leader, null);
  // No standings yet: the starting player count
  assert.equal(normalizeEvent(event()).players, 315);
});

test('end date: the last round of the last phase, its timestamp when it has one', () => {
  assert.equal(lastRound(event()).id, 1573083);
  const timed = event(1, { tournament_phases: [{ order_in_phases: 1, rounds: [round(1, 1, { end_datetime: '2026-11-07T18:30:00Z' })] }] });
  assert.equal(endDateOf(timed), Date.UTC(2026, 10, 7, 18, 30) / 1000);
  assert.equal(endDateOf(event()), Date.UTC(2026, 10, 6, 9) / 1000);
  assert.equal(lastRound(event(1, { tournament_phases: [] })), null);
});

test('country: the last part of the venue address, null when online or unclear', () => {
  assert.equal(normalizeEvent(event(1, { event_address_override: null, full_address: '3150 Paradise Rd, Las Vegas, NV 89109, USA' })).country, 'USA');
  // No country in the address: the store's, as the event was at the store
  assert.equal(normalizeEvent(event(1, { event_address_override: '', full_address: 'Somewhere' })).country, 'US');
  assert.equal(normalizeEvent(event(1, { event_address_override: '', full_address: '', store: null })).country, null);
  const sg = { latitude: 1.30, longitude: 103.79, store: { country: 'SG', latitude: 1.35, longitude: 103.83 } };
  assert.equal(venueCountry(event(1, { ...sg, event_address_override: '115A Commonwealth Dr, Singapore 149596 #04-05' })), 'SG'); // a venue near the store
  // A venue far from the store (a US organiser's event in Germany) doesn't get the store's country
  assert.equal(storeCountry(event(1, { event_address_override: 'Messe', store: { country: 'US', latitude: 36.1, longitude: -115.2 } })), null);
  assert.equal(storeCountry(event(1, { event_address_override: 'Messe' })), null); // no coordinates for the store: can't tell
  const online = normalizeEvent(event(1, { event_is_online: true }));
  assert.deepEqual([online.online, online.country], [true, null]);
});

test('top cut: top_cut_size, else a final elimination phase, else none', () => {
  assert.equal(topCutOf(event(1, { top_cut_size: 16 })), 16);
  assert.equal(topCutOf(event(1, { tournament_phases: [{ order_in_phases: 1, round_type: 'SWISS', number_of_rounds: 5, rounds: [round(1, 5)] }] })), 0);
});

test('kept: finished Constructed events with enough players, not team, test or multiplayer events', () => {
  assert.equal(qualifies(event(), 16), true);
  assert.equal(qualifies(event(1, { starting_player_count: 15 }), 16), false);
  assert.equal(qualifies(event(1, { starting_player_count: 15 }), 8), true);
  assert.equal(qualifies(event(1, { gameplay_format: { name: 'Sealed' } }), 16), false);
  assert.equal(qualifies(event(1, { is_test_event: true }), 16), false);
  assert.equal(qualifies(event(1, { settings: { event_lifecycle_status: 'EVENT_IN_PROGRESS' } }), 16), false);
  assert.equal(qualifies(event(1, { name: '2v2 Team Constructed Sunday 1:00pm' }), 16), false);
  assert.equal(qualifies(event(1, { name: 'Constructed Free For All Saturday' }), 16), false);
  assert.equal(qualifies(event(1, { name: 'Thursday Evening Nexus Nights - 1v1' }), 16), true); // 1v1 is the normal kind
  assert.equal(qualifies(event(1, { settings: { event_lifecycle_status: 'EVENT_FINISHED', maximum_number_of_players_in_match: 4 } }), 16), false);
  assert.equal(qualifies(event(1, { tournament_phases: [] }), 16), false);
  // Any size by default, as long as games were played
  assert.equal(qualifies(event(1, { starting_player_count: 2 })), true);
  assert.equal(qualifies(event(1, { starting_player_count: 1 })), false);
  assert.equal(qualifies(event(1, { starting_player_count: 0 })), false);
  assert.equal(qualifies(event(1, { starting_player_count: 6, finished_without_rounds_played: true })), false);
});

test('names compare without case, punctuation, accents or filler words', () => {
  assert.equal(normalizeName('Riftbound Regional Championship: Europe!'), 'regional europe');
  assert.equal(normalizeName('Café Nexus-Night'), 'cafe');
  assert.ok(similarNames('Riftbound Regional Championship: Europe', 'Regional Championship Europe'));
  assert.ok(similarNames('RQ Lyon - Riftbound', 'RQ Lyon'));
  assert.ok(similarNames('Big Store Summer Cup 2026', 'Summer Cup 2026 at Big Store')); // most words
  assert.ok(!similarNames('Nexus Night', 'Summer Cup'));
  assert.ok(!similarNames('Riftbound', 'Riftbound')); // nothing left to compare
  // Seen in the real data: weekly locals share words, and a side event contains the main one's name
  assert.ok(!similarNames('Wednesday Nexus Nights', 'Wednesday Night Nexus'));
  assert.ok(!similarNames('MMG NEXUS NIGHT', 'Sunday Nexus Night'));
  assert.ok(!similarNames('Super Nexus Night Friday 7:30pm - Riftbound Regional Championship: Europe', 'Regional Championship Europe'));
});

test('isDuplicate: within a day, and a similar name with a close player count, or the same count for big events', () => {
  const uvs = { ...normalizeEvent(event(), STANDINGS), players: 315 }; // 6 Nov 09:00
  const start = uvs.startDate;
  const td = (extra) => ({ tid: 'td', name: 'Something else', startDate: start, endDate: null, players: 40, ...extra });
  assert.ok(isDuplicate(uvs, [td({ name: 'Regional Championship - Europe', players: 300 })]));
  assert.ok(isDuplicate(uvs, [td({ startDate: start - 2 * DAY, endDate: start + DAY - 60, name: 'RIFTBOUND REGIONAL CHAMPIONSHIP EUROPE', players: 315 })])); // the end date is close
  assert.ok(!isDuplicate(uvs, [td({ name: 'Regional Championship - Europe', players: 40 })])); // same name, a different size: a side event
  assert.ok(isDuplicate(uvs, [td({ players: 317 })])); // 315 players, give or take 2
  assert.ok(!isDuplicate(uvs, [td({ players: 318 })]));
  assert.ok(!isDuplicate(uvs, [td({ name: 'Regional Championship Europe', players: 315, startDate: start + 2 * DAY })])); // too far apart
  // Small events: the count alone is a coincidence (many 16-20 player locals a day)
  const local = { ...uvs, name: 'Game Haven Saturday Nexus Nights', players: 18 };
  assert.ok(!isDuplicate(local, [td({ name: 'Card Shop Cup', players: 18 })]));
  assert.ok(isDuplicate(local, [td({ name: 'Riftbound - Game Haven Nexus Night', players: 17 })]));
  assert.ok(!isDuplicate(uvs, []));
  assert.ok(!isDuplicate({ ...uvs, startDate: null, endDate: null }, [td({ players: 315 })]));
});

test('mergeSources: TopDeck tagged and kept, UVS added unless TopDeck has it or it has no standings', () => {
  const uvsRow = normalizeEvent(event(), STANDINGS);
  const other = normalizeEvent(event(2, { name: 'Nexus Night Berlin', start_datetime: '2026-10-01T18:00:00Z' }), STANDINGS);
  const empty = normalizeEvent(event(3, { name: 'Empty' }), []);
  const topdeck = {
    fetchedAt: '2026-11-20T00:00:00.000Z',
    tournaments: {
      td1: { tid: 'td1', name: 'Regional Championship Europe', startDate: uvsRow.startDate, endDate: uvsRow.startDate + 3600, players: 3, topCut: 8, standings: [{ standing: 1, name: 'A', leader: 'Ahri, Nine-Tailed Fox', wins: 9, losses: 0, draws: 0, decklist: null, deckObj: { Legend: { 'Ahri, Nine-Tailed Fox': 1 }, 'Main Deck': { Cleave: 3 } } }] },
    },
  };
  const uvs = { fetchedAt: '2026-11-23T00:00:00.000Z', tournaments: { [uvsRow.tid]: uvsRow, [other.tid]: other, [empty.tid]: empty } };
  const merged = mergeSources(topdeck, uvs);
  assert.deepEqual(Object.keys(merged.tournaments).sort(), ['td1', 'uvs-2']);
  assert.equal(merged.tournaments.td1.source, 'topdeck');
  assert.equal(merged.skipped, 1);
  assert.equal(merged.fetchedAt, '2026-11-23T00:00:00.000Z');
  // The endpoints' helpers work on the merged cache
  const rows = listRows(merged);
  assert.deepEqual(rows.map((r) => r.tid), ['td1', 'uvs-2']);
  assert.equal(rows[1].source, 'uvs');
  assert.deepEqual(rows[1].top.map((s) => [s.standing, s.leader, s.hasDeck]), [[1, 'Kennen, Heart of the Tempest', false], [2, 'Jinx, Loose Cannon', false], [3, null, false]]);
  assert.equal(standingRows(merged, 'uvs-2').standings.length, 3);
  // Every player with a legend counts for the legends tables; only TopDeck's has cards
  const meta = metaDecks(merged);
  assert.deepEqual(meta.map((d) => [d.tid, d.standing, Boolean(d.cards)]), [['td1', 1, true], ['uvs-2', 1, false], ['uvs-2', 2, false]]);
  // Either source missing
  assert.deepEqual(Object.keys(mergeSources(null, uvs).tournaments).sort(), ['uvs-1227032', 'uvs-2']);
  assert.deepEqual(Object.keys(mergeSources(topdeck, null).tournaments), ['td1']);
});

test('windows: 7 days each, newest first; a window is listed again until it has settled', () => {
  const nowSec = Date.UTC(2026, 10, 23) / 1000;
  const all = windows(nowSec);
  assert.ok(all[0][1] === nowSec && all[0][0] < nowSec);
  assert.ok(all.every(([s, e]) => e - s <= 7 * DAY));
  assert.equal(all.at(-1)[0], Date.UTC(2025, 6, 1) / 1000);
  const [oldStart, oldEnd] = all.at(-1);
  const [newStart, newEnd] = all[0];
  const cache = {
    windows: {
      [oldStart]: { done: true, end: oldEnd, fetchedAt: new Date((oldEnd + 30 * DAY) * 1000).toISOString() }, // settled
      [newStart]: { done: true, end: newEnd, fetchedAt: new Date(nowSec * 1000).toISOString() }, // too recent
    },
  };
  const due = dueWindows(cache, nowSec).map(([s]) => s);
  assert.ok(!due.includes(oldStart));
  assert.ok(due.includes(newStart));
  assert.equal(due.length, all.length - 1);
});

// --- refresh against a fake API ---------------------------------------------------------

function fakeApi(events, standings, { failFirst = 0, status = 503 } = {}) {
  const calls = [];
  let failures = failFirst;
  const fetchImpl = async (url, opts) => {
    calls.push({ url, ua: opts.headers['User-Agent'] });
    if (failures > 0) {
      failures--;
      return { ok: false, status, headers: { get: () => '0' } };
    }
    const u = new URL(url);
    const json = (body) => ({ ok: true, status: 200, json: async () => body });
    if (u.pathname === '/api/v2/events/') {
      const after = Date.parse(u.searchParams.get('start_date_after'));
      const before = Date.parse(u.searchParams.get('start_date_before'));
      const size = Number(u.searchParams.get('page_size'));
      const page = Number(u.searchParams.get('page'));
      const all = events.filter((e) => Date.parse(e.start_datetime) >= after && Date.parse(e.start_datetime) < before);
      const results = all.slice((page - 1) * size, page * size);
      return json({ count: all.length, next: page * size < all.length ? page + 1 : null, results });
    }
    const one = u.pathname.match(/^\/api\/v2\/events\/(\d+)\/$/);
    if (one) {
      const e = events.find((x) => String(x.id) === one[1]);
      return e ? json(e) : { ok: false, status: 404 };
    }
    const m = u.pathname.match(/tournament-rounds\/(\d+)\/standings/);
    if (m) return json({ count: (standings[m[1]] ?? []).length, next: null, results: standings[m[1]] ?? [] });
    return { ok: false, status: 404 };
  };
  return { fetchImpl, calls };
}

test('refresh: lists newest first, keeps qualifying events with standings, skips the rest, resumes when capped', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rbdb-uvs-'));
  const file = path.join(dir, 'tournaments-uvs.json');
  try {
    const events = [
      event(1227032),
      event(2, { name: 'Small local', starting_player_count: 6, start_datetime: '2026-11-05T18:00:00Z' }),
      event(3, { name: 'Empty one', start_datetime: '2026-11-04T18:00:00Z', tournament_phases: [{ order_in_phases: 1, rounds: [round(999, 1)] }] }),
      event(4, { name: 'Older Cup', start_datetime: '2026-10-01T10:00:00Z', tournament_phases: [{ order_in_phases: 1, rounds: [round(444, 5)] }] }),
    ];
    const api = fakeApi(events, { 1573083: STANDINGS, 444: STANDINGS.slice(0, 2) }, { failFirst: 1 });
    const now = () => Date.UTC(2026, 10, 23);
    const logs = [];
    // A small cap: the first run stops part way back
    const first = await refreshUvs({ fetchImpl: api.fetchImpl, file, now, gapMs: 0, requestCap: 6, min: 16, log: (m) => logs.push(m) });
    assert.equal(first.status, 'partial');
    assert.equal(first.requests, 6);
    assert.equal(api.calls[0].ua, 'rbdb (personal project)');
    assert.ok(logs.some((l) => /HTTP 503/.test(l))); // a 5xx is tried again
    let cache = JSON.parse(readFileSync(file, 'utf8'));
    assert.deepEqual(Object.keys(cache.tournaments), ['uvs-1227032']);
    assert.deepEqual(Object.keys(cache.empty), ['3']); // no standings: remembered, not kept
    assert.equal(cache.tournaments['uvs-1227032'].standings[0].name, 'ASC Evansrhim');
    // Later runs carry on back to July 2025
    let r;
    for (let i = 0; i < 20 && r?.status !== 'complete'; i++) r = await refreshUvs({ fetchImpl: api.fetchImpl, file, now, gapMs: 0, requestCap: 50, min: 16, log: () => {} });
    assert.equal(r.status, 'complete');
    cache = JSON.parse(readFileSync(file, 'utf8'));
    assert.deepEqual(Object.keys(cache.tournaments).sort(), ['uvs-1227032', 'uvs-4']);
    assert.deepEqual(cache.pending, {});
    // Standings are fetched once: a refresh now only lists the recent windows again
    const before = api.calls.length;
    const again = await refreshUvs({ fetchImpl: api.fetchImpl, file, now, gapMs: 0, requestCap: 50, min: 16, log: () => {} });
    assert.equal(again.added, 0);
    assert.ok(api.calls.slice(before).every((c) => c.url.includes('/events/')));
    assert.ok(again.requests < 10);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('refresh: an API error stops the run without throwing and keeps what was cached', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rbdb-uvs-'));
  const file = path.join(dir, 'tournaments-uvs.json');
  try {
    const now = () => Date.UTC(2026, 10, 23);
    const ok = fakeApi([event()], { 1573083: STANDINGS });
    await refreshUvs({ fetchImpl: ok.fetchImpl, file, now, gapMs: 0, requestCap: 10, min: 16, log: () => {} });
    const bad = fakeApi([], {}, { failFirst: 100, status: 403 });
    const r = await refreshUvs({ fetchImpl: bad.fetchImpl, file, now, gapMs: 0, requestCap: 50, min: 16, log: () => {} });
    assert.equal(r.status, 'error');
    assert.match(r.message, /HTTP 403/);
    assert.ok(JSON.parse(readFileSync(file, 'utf8')).tournaments['uvs-1227032']);
    const down = fakeApi([], {}, { failFirst: 100 });
    down.fetchImpl = async () => {
      throw new Error('getaddrinfo ENOTFOUND');
    };
    const r2 = await refreshUvs({ fetchImpl: down.fetchImpl, file, now, gapMs: 0, requestCap: 50, min: 16, log: () => {} });
    assert.equal(r2.status, 'error');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('refresh: events cached without a country are looked up once for the store country', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rbdb-uvs-'));
  const file = path.join(dir, 'tournaments-uvs.json');
  try {
    const now = () => Date.UTC(2026, 10, 23);
    const local = event(7, { name: 'Nexus Night', event_address_override: null, full_address: '259A Upper Thomson Rd, Singapore 574386', store: { country: 'SG' } });
    // As an older cache had it: no country, no store kept
    const old = { ...normalizeEvent(local, STANDINGS), country: null };
    const gone = { ...normalizeEvent(event(8), STANDINGS), country: null, tid: 'uvs-8', uvsId: 8 };
    const windowsDone = Object.fromEntries(windows(now() / 1000).map(([s, e]) => [s, { end: e, done: true, fetchedAt: new Date(now()).toISOString(), page: 1 }]));
    writeFileSync(file, JSON.stringify({ version: 1, minPlayers: 0, windows: windowsDone, tournaments: { [old.tid]: old, [gone.tid]: gone }, pending: {}, empty: {} }));
    const api = fakeApi([local], {});
    const logs = [];
    await refreshUvs({ fetchImpl: api.fetchImpl, file, now, gapMs: 0, requestCap: 50, min: 0, log: (m) => logs.push(m) });
    const cache = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(cache.tournaments['uvs-7'].country, 'SG');
    assert.equal(cache.tournaments['uvs-8'].country, null); // the lookup failed: logged, not tried again
    assert.ok(logs.some((l) => /no details for event 8/.test(l)));
    const before = api.calls.length;
    await refreshUvs({ fetchImpl: api.fetchImpl, file, now, gapMs: 0, requestCap: 50, min: 0, log: () => {} });
    assert.ok(api.calls.slice(before).every((c) => !/\/events\/\d+\/$/.test(new URL(c.url).pathname)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('UVS_MIN_PLAYERS: 0 (any size) unless set; lowering it lists every window again', async () => {
  const old = process.env.UVS_MIN_PLAYERS;
  try {
    delete process.env.UVS_MIN_PLAYERS;
    assert.equal(minPlayers(), 0);
    process.env.UVS_MIN_PLAYERS = '32';
    assert.equal(minPlayers(), 32);
    process.env.UVS_MIN_PLAYERS = 'lots';
    assert.equal(minPlayers(), 0);
  } finally {
    if (old === undefined) delete process.env.UVS_MIN_PLAYERS;
    else process.env.UVS_MIN_PLAYERS = old;
  }
  const dir = mkdtempSync(path.join(tmpdir(), 'rbdb-uvs-'));
  const file = path.join(dir, 'tournaments-uvs.json');
  try {
    const now = () => Date.UTC(2026, 10, 23);
    const small = event(5, { name: 'Tiny Cup', starting_player_count: 4, start_datetime: '2025-08-02T10:00:00Z', tournament_phases: [{ order_in_phases: 1, rounds: [round(555, 2)] }] });
    const api = fakeApi([small], { 555: STANDINGS });
    const run = (min) => refreshUvs({ fetchImpl: api.fetchImpl, file, now, gapMs: 0, requestCap: 500, min, log: () => {} });
    await run(16);
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(file, 'utf8')).tournaments), []);
    await run(0); // the July/August windows had settled, but are listed again for the smaller events
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(file, 'utf8')).tournaments), ['uvs-5']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
