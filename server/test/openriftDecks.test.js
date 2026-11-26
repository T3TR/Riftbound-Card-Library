// Tests for OpenRift decklists on UVS events: reading the pages (small fixtures shaped like
// openrift.app's), the deckObj shape, matching events and standings, the decks-first schedule,
// and a run against a fake site with a real (temporary) UVS store. No network.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { parseDeckPage, parseEras, parseEventList, parseEventPage, toDeckObj } from '../src/sources/openriftParse.js';
import { attachDecks, backlogOrder, matchListing, matchStanding, refreshOpenriftDecks, syncUvsWithDecks } from '../src/sources/openriftDecks.js';
import { battlefieldsOf, championOf, legendOf, playedCards } from '../src/sources/topdeck.js';
import { openUvsStore } from '../src/sources/uvsStore.js';
import { createTournamentService } from '../src/tournamentService.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/openrift/${name}`, import.meta.url), 'utf8');
const DAY = 86400;
const START = Date.UTC(2026, 10, 6, 9) / 1000; // 6 Nov 2026 09:00

test('parseEventList: slug, name, date, players and decklists of each event, and the total', () => {
  const { total, events } = parseEventList(fixture('events.html'));
  assert.equal(total, 2);
  assert.deepEqual(events[0], { slug: 'test-regional-2026-11-06', name: 'Test Regional', date: '2026-11-06', players: 3, decks: 2, location: 'Somewhere 1, Stuttgart, Germany' });
  assert.deepEqual([events[1].name, events[1].players, events[1].decks, events[1].location], ['Nexus Night été', null, 0, null]);
  assert.deepEqual(parseEras(fixture('sitemap-meta-events.xml')), ['VEN', 'OGN']);
  assert.deepEqual(parseEventList('<html>nothing</html>'), { total: null, events: [] });
});

test('parseEventPage: the UVS event, and each player once with their deck link and legend', () => {
  const page = parseEventPage(fixture('event.html'));
  assert.equal(page.uvsId, 9001);
  assert.equal(page.total, 3);
  assert.equal(page.players.length, 3); // the repeated row isn't counted twice
  assert.deepEqual(page.players[0], { rank: 1, name: 'Alice "Ace"', key: 'u111', wins: 5, losses: 1, draws: 0, legend: 'Kennen, Heart of the Tempest', token: 'TOKfull1', status: 'full' });
  assert.deepEqual([page.players[1].key, page.players[1].token, page.players[1].status, page.players[1].legend], ['o01a0-other', 'TOKpart2', 'partial', 'Riven, The Exile']);
  assert.deepEqual([page.players[2].token, page.players[2].legend], [null, null]);
});

test('parseDeckPage and toDeckObj: TopDeck section names, the legend named in full, tokens left out', () => {
  const deck = parseDeckPage(fixture('deck.html'));
  assert.equal(deck.name, 'Kennen (Alice)');
  assert.equal(deck.cards.filter((c) => c.zone === 'main').length, 1); // the repeated entry once
  const obj = toDeckObj(deck, { url: 'https://openrift.app/meta/decks/TOKfull1' });
  assert.deepEqual(obj, {
    Mainboard: { 'Lightning Rush': 3 },
    Sideboard: { 'Lightning Rush': 1 },
    Legend: { 'Kennen, Heart of the Tempest': 1 },
    Champion: { 'Kennen, Storm of Shuriken': 1 },
    Battlefields: { 'Zaun Warrens': 1, Minefield: 1 },
    Runes: { 'Chaos Rune': 9, 'Order Rune': 3 },
    metadata: { importedFrom: 'https://openrift.app/meta/decks/TOKfull1', source: 'OpenRift' },
  });
  // What the Meta Breakdown reads from it, as from a TopDeck deck
  const s = { deckObj: obj };
  assert.equal(legendOf(s), 'Kennen, Heart of the Tempest');
  assert.equal(championOf(s), 'Kennen, Storm of Shuriken');
  assert.deepEqual(battlefieldsOf(s), ['Zaun Warrens', 'Minefield']);
  assert.deepEqual(playedCards(s), { 'Kennen, Storm of Shuriken': 1, 'Lightning Rush': 3 });
  // Partial lists are flagged; the event page's legend name wins; no cards, no deck
  const partial = toDeckObj(deck, { partial: true, legend: 'Kennen, Heart of the Tempest' });
  assert.equal(partial.metadata.partial, true);
  assert.equal(toDeckObj({ cards: [{ zone: 'tokens', quantity: 1, name: 'X' }] }), null);
});

test('matchListing: same day (or next), similar name, about the same size', () => {
  const ours = [
    { tid: 'uvs-9001', startDate: START, name: 'Test Regional', players: 3 },
    { tid: 'uvs-9002', startDate: START, name: 'Other Cup', players: 40 },
    { tid: 'uvs-9003', startDate: START + DAY, name: 'Big Store Summer Cup', players: 100 },
  ];
  const byDay = new Map();
  for (const u of ours) {
    const d = Math.floor(u.startDate / DAY);
    byDay.set(d, [...(byDay.get(d) ?? []), u]);
  }
  assert.equal(matchListing({ name: 'Test Regional', date: '2026-11-06', players: 3 }, byDay)?.tid, 'uvs-9001');
  assert.equal(matchListing({ name: 'Summer Cup at Big Store', date: '2026-11-06', players: 98 }, byDay)?.tid, 'uvs-9003'); // a day apart
  assert.equal(matchListing({ name: 'Test Regional', date: '2026-11-09', players: 3 }, byDay), null);
  assert.equal(matchListing({ name: 'Other Cup', date: '2026-11-06', players: 12 }, byDay), null); // a different size
  assert.equal(matchListing({ name: 'Other Cup', date: '2026-11-06', players: null }, byDay)?.tid, 'uvs-9002');
});

test('matchStanding: UVS player id, else place and name, else place and legend', () => {
  const standings = [
    { standing: 1, id: '111', name: 'ALICE', leader: 'Kennen, Heart of the Tempest' },
    { standing: 2, id: '222', name: 'Bobby', leader: 'Riven, The Exile' },
    { standing: 3, id: '333', name: 'Café Carol', leader: null },
  ];
  assert.equal(matchStanding({ key: 'u111', rank: 9, name: 'x' }, standings).id, '111');
  assert.equal(matchStanding({ key: 'o-x', rank: 3, name: 'cafe carol' }, standings).id, '333');
  assert.equal(matchStanding({ key: 'o-x', rank: 2, name: 'Bob', legend: 'Riven, The Exile' }, standings).id, '222');
  assert.equal(matchStanding({ key: 'o-x', rank: 2, name: 'Bob', legend: 'Jinx, Loose Cannon' }, standings), null);
  assert.equal(matchStanding({ key: 'u999', rank: 4, name: 'Dan' }, standings), null);
});

test('attachDecks puts each deck on its standing; a standing without a legend takes the deck\'s', () => {
  const row = { tid: 'uvs-9001', standings: [{ standing: 1, id: '111', name: 'Alice', leader: null }, { standing: 2, id: '222', name: 'Bob', leader: 'Riven, The Exile' }] };
  const players = parseEventPage(fixture('event.html')).players;
  const deck = parseDeckPage(fixture('deck.html'));
  const { row: out, attached } = attachDecks(row, players, { TOKfull1: deck, TOKpart2: { cards: [] } });
  assert.equal(attached, 1);
  assert.equal(out.standings[0].leader, 'Kennen, Heart of the Tempest');
  assert.equal(out.standings[0].deckObj.metadata.importedFrom, 'https://openrift.app/meta/decks/TOKfull1');
  assert.equal(out.standings[1].deckObj, undefined);
  assert.equal(row.standings[0].deckObj, undefined); // the input is left as it was
});

test('the backlog goes biggest first, then newest', () => {
  const rows = [
    { uvsId: 'a', players: 16, start: 3 },
    { uvsId: 'b', players: 300, start: 1 },
    { uvsId: 'c', players: 16, start: 9 },
  ];
  assert.deepEqual(rows.sort(backlogOrder).map((r) => r.uvsId), ['b', 'c', 'a']);
});

test('schedule: decklists first; new UVS events wait while any are left; then a batch and its decklists', async () => {
  const calls = [];
  let backlog = 2;
  let added = 0;
  const refreshDecks = async () => (calls.push('decks'), { status: 'complete', backlog });
  const sync = (refreshUvs) => syncUvsWithDecks({ refreshUvs, refreshDecks, decksOn: true, log: () => {} });
  const uvs = async () => (calls.push('uvs'), { status: 'partial', added });
  let r = await sync(uvs);
  assert.equal(r.paused, true);
  assert.deepEqual(calls, ['decks']); // no new UVS events while decklists are left
  backlog = 0;
  added = 5;
  calls.length = 0;
  r = await sync(uvs);
  assert.deepEqual(calls, ['decks', 'uvs', 'decks']); // caught up: a batch, then its decklists
  added = 0;
  calls.length = 0;
  await sync(uvs);
  assert.deepEqual(calls, ['decks', 'uvs']); // nothing new: no second decklist run
  // Another sync holds the cache: nothing else this time
  calls.length = 0;
  r = await syncUvsWithDecks({ refreshUvs: uvs, refreshDecks: async () => (calls.push('decks'), { status: 'busy' }), decksOn: true, log: () => {} });
  assert.deepEqual(calls, ['decks']);
  // Off: UVS alone
  calls.length = 0;
  await syncUvsWithDecks({ refreshUvs: uvs, refreshDecks, decksOn: false });
  assert.deepEqual(calls, ['uvs']);
});

// --- a run against a fake site ---------------------------------------------------------------

function fakeSite() {
  const calls = [];
  const pages = {
    '/sitemap-meta-events.xml': fixture('sitemap-meta-events.xml'),
    '/meta/events': fixture('events.html'),
    '/meta/test-regional-2026-11-06': fixture('event.html'),
    '/meta/decks/TOKfull1': fixture('deck.html'),
    '/meta/decks/TOKpart2': fixture('deck.html').replace('Kennen (Alice)', 'Riven (Bob)'),
  };
  const fetchImpl = async (url, opts) => {
    const u = new URL(url);
    calls.push({ path: u.pathname, query: u.search, ua: opts.headers['User-Agent'] });
    const body = pages[u.pathname];
    if (u.pathname === '/meta/events' && u.searchParams.get('era') === 'OGN') return { ok: true, status: 200, text: async () => '<html></html>' };
    return body == null ? { ok: false, status: 404, text: async () => '' } : { ok: true, status: 200, text: async () => body };
  };
  return { fetchImpl, calls };
}

async function uvsStoreWithEvent(uvsDir) {
  const store = await openUvsStore({ dir: uvsDir, legacyFile: path.join(uvsDir, 'none.json') });
  await store.put({
    tid: 'uvs-9001', source: 'uvs', uvsId: 9001, name: 'Test Regional', startDate: START, endDate: START, country: 'Germany', state: null, city: null, online: false, topCut: 0, players: 3,
    standings: [
      { standing: 1, name: 'Alice "Ace"', id: '111', leader: 'Kennen, Heart of the Tempest', wins: 5, losses: 1, draws: 0, decklist: null, deckObj: null },
      { standing: 2, name: 'Bob', id: '222', leader: 'Riven, The Exile', wins: 4, losses: 2, draws: 0, decklist: null, deckObj: null },
      { standing: 3, name: 'Carol', id: '333', leader: null, wins: 4, losses: 2, draws: 0, decklist: null, deckObj: null },
    ],
  });
  await store.flush();
}

test('a run: listing, event page, each deck page once, decks on the standings, served as decklists', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rbdb-openrift-'));
  try {
    const uvsDir = path.join(dir, 'uvs');
    const orDir = path.join(dir, 'openrift');
    await uvsStoreWithEvent(uvsDir);
    const site = fakeSite();
    const now = () => Date.UTC(2026, 10, 25) * 1;
    const logs = [];
    const r = await refreshOpenriftDecks({ fetchImpl: site.fetchImpl, dir: orDir, uvsDir, now, gapMs: 0, requestCap: 50, log: (m) => logs.push(m) });
    assert.equal(r.status, 'complete');
    assert.deepEqual([r.matched, r.decks, r.attached, r.backlog], [1, 2, 2, 0]);
    assert.ok(site.calls.every((c) => c.ua === 'rbdb (personal project)'));
    assert.ok(site.calls.every((c) => !c.path.startsWith('/decks') && !c.path.endsWith('/submit'))); // robots.txt
    assert.ok(site.calls.some((c) => c.path === '/meta/events' && /holds=decks/.test(c.query)));
    assert.ok(logs.some((l) => /1 of our UVS events have decklists on OpenRift, 0 still to fetch/.test(l)));
    // On the UVS standings, in TopDeck's shape
    const store = await openUvsStore({ dir: uvsDir });
    const row = await store.get('uvs-9001');
    assert.equal(row.standings[0].deckObj.Legend['Kennen, Heart of the Tempest'], 1);
    assert.equal(row.standings[0].deckObj.metadata.partial, undefined);
    assert.equal(row.standings[1].deckObj.metadata.partial, true); // OpenRift's "Partial list"
    assert.equal(row.standings[2].deckObj, null);
    // Served: the Tournaments page lists it without "Show no decklist", and the Meta Breakdown
    // gets its card fields
    const svc = createTournamentService({ topdeckOn: false, uvsDir });
    const nowSec = Date.UTC(2026, 10, 25) / 1000;
    const list = await svc.list({ range: '1m', nowSec });
    assert.deepEqual(list.tournaments.map((t) => t.tid), ['uvs-9001']);
    assert.equal(list.tournaments[0].top[0].hasDeck, true);
    const decks = await svc.decklists({ range: '1m', nowSec });
    const alice = decks.find((d) => d.standing === 1);
    assert.equal(alice.champion, 'Kennen, Storm of Shuriken');
    assert.deepEqual(alice.cards, { 'Kennen, Storm of Shuriken': 1, 'Lightning Rush': 3 });
    assert.equal(decks.find((d) => d.standing === 3), undefined); // no legend, no deck: not a row
    assert.equal((await svc.decks('uvs-9001')).top.length, 2);
    // Again: caught up, nothing fetched (the listing is fresh, deck pages are never fetched twice)
    site.calls.length = 0;
    const again = await refreshOpenriftDecks({ fetchImpl: site.fetchImpl, dir: orDir, uvsDir, now, gapMs: 0, requestCap: 50, log: () => {} });
    assert.deepEqual([again.requests, again.backlog], [0, 0]);
    // Much later the listing is read again, but the decks still aren't
    const later = await refreshOpenriftDecks({ fetchImpl: site.fetchImpl, dir: orDir, uvsDir, now: () => now() + 7 * 3600_000, gapMs: 0, requestCap: 50, log: () => {} });
    assert.ok(later.requests > 0);
    assert.ok(site.calls.every((c) => !c.path.startsWith('/meta/decks/')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a capped run stops part way, keeps what it fetched and reports the backlog; errors never throw', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rbdb-openrift-'));
  try {
    const uvsDir = path.join(dir, 'uvs');
    const orDir = path.join(dir, 'openrift');
    await uvsStoreWithEvent(uvsDir);
    const site = fakeSite();
    const now = () => Date.UTC(2026, 10, 25) * 1;
    const capped = await refreshOpenriftDecks({ fetchImpl: site.fetchImpl, dir: orDir, uvsDir, now, gapMs: 0, requestCap: 4, log: () => {} });
    assert.equal(capped.status, 'partial');
    assert.equal(capped.backlog, 1); // the listing fitted in the cap, the decks didn't
    const rest = await refreshOpenriftDecks({ fetchImpl: site.fetchImpl, dir: orDir, uvsDir, now, gapMs: 0, requestCap: 50, log: () => {} });
    assert.equal(rest.backlog, 0);
    assert.equal(rest.attached, 2);
    // A site that's down: an error result, the cache kept
    const down = await refreshOpenriftDecks({ fetchImpl: async () => ({ ok: false, status: 403, text: async () => '' }), dir: path.join(dir, 'fresh'), uvsDir, now, gapMs: 0, requestCap: 50, log: () => {} });
    assert.equal(down.status, 'error');
    assert.match(down.message, /403/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
