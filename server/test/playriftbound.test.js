// Tests for adding an event from a Play Riftbound link: the link check, reading the page's
// embedded data (a small fixture shaped like playriftbound.com's), the row, and importing,
// refreshing, duplicates and removing against a fake site and a temporary store. No network.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { addedEvents, importPrbEvent, parsePrbEvent, parsePrbUrl, prbRow, removePrbEvent } from '../src/sources/playriftbound.js';
import { openUvsStore } from '../src/sources/uvsStore.js';
import { createTournamentService } from '../src/tournamentService.js';

const PAGE = readFileSync(new URL('./fixtures/playriftbound/event.html', import.meta.url), 'utf8');
const ID = '117581588139325486';
const URL_OK = `https://playriftbound.com/en-US/events/${ID}`;

test('parsePrbUrl: only Play Riftbound event links, the id from the path', () => {
  assert.equal(parsePrbUrl(URL_OK), ID);
  assert.equal(parsePrbUrl(`https://events.playriftbound.com/en-US/events/${ID}?tab=standings`), ID);
  assert.equal(parsePrbUrl(`  https://www.playriftbound.com/en-us/events/${ID}/  `), ID);
  assert.equal(parsePrbUrl(`https://playriftbound.com/events/${ID}`), ID);
  for (const bad of [
    `http://playriftbound.com/en-US/events/${ID}`, // not https
    `https://evil.example/en-US/events/${ID}`,
    `https://playriftbound.com.evil.example/en-US/events/${ID}`,
    `https://user:pw@playriftbound.com/en-US/events/${ID}`,
    `https://playriftbound.com:8443/en-US/events/${ID}`,
    'https://playriftbound.com/en-US/events/abc',
    'https://playriftbound.com/en-US/events/123', // too short to be an event id
    `https://playriftbound.com/en-US/news/${ID}`,
    `https://playriftbound.com/en-US/events/${ID}/../../admin`,
    'javascript:alert(1)',
    '',
    null,
  ]) assert.equal(parsePrbUrl(bad), null, String(bad));
});

test('parsePrbEvent: name, dates, venue, and the final standings (the top cut\'s last round)', () => {
  const ev = parsePrbEvent(PAGE);
  assert.equal(ev.id, ID);
  assert.equal(ev.name, 'Test Shop Win a Case');
  assert.deepEqual([ev.status, ev.format, ev.playerFormat, ev.topCut], ['COMPLETED', 'CONSTRUCTED', 'ONE_V_ONE', 2]);
  assert.equal(ev.startDate, Date.UTC(2026, 10, 21, 8, 30) / 1000);
  // The top cut has no round times: the end is when its results were last updated (22 Nov)
  assert.equal(new Date(ev.endDate * 1000).toISOString().slice(0, 10), '2026-11-22');
  assert.deepEqual([ev.address, ev.country, ev.city, ev.latitude], ['Arch 1, Some St, London SE1 6FX, UK', 'GB', 'London', 51.5]);
  assert.equal(ev.players, 4);
  assert.deepEqual(ev.standings, [
    { standing: 1, name: 'Ace#EUW', id: 'u-ace', wins: 3, losses: 0, draws: 0 },
    { standing: 2, name: 'Bea#X1', id: 'u-bea', wins: 1, losses: 1, draws: 1 },
    { standing: 3, name: 'Cy', id: 'u-cy', wins: 0, losses: 1, draws: 1 }, // no tag line
    { standing: 4, name: 'Dee "D"#NA1', id: 'u-dee', wins: 0, losses: 2, draws: 0 },
  ]);
  assert.equal(parsePrbEvent('<html>no data</html>'), null);
});

test('prbRow: a tournament row like the others, no legends or decklists', () => {
  const row = prbRow(parsePrbEvent(PAGE), URL_OK);
  assert.deepEqual([row.tid, row.source, row.prbId, row.url, row.country, row.players, row.topCut], [`prb-${ID}`, 'playriftbound', ID, URL_OK, 'GB', 4, 2]);
  assert.ok(row.standings.every((s) => s.leader === null && s.deckObj === null && s.decklist === null));
});

function site(html = PAGE, status = 200) {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, ua: opts.headers['User-Agent'] });
    return { ok: status === 200, status, text: async () => html };
  };
  return { fetchImpl, calls };
}

test('import: reads the one page, stores it, lists it; again to refresh; remove takes it out', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rbdb-prb-'));
  try {
    const opts = { dir: path.join(dir, 'prb'), uvsDir: path.join(dir, 'uvs'), topdeckRows: async () => [] };
    const s = site();
    const r = await importPrbEvent(`https://events.playriftbound.com/en-US/events/${ID}`, { ...opts, fetchImpl: s.fetchImpl });
    assert.deepEqual([r.status, r.tid, r.name, r.players], ['added', `prb-${ID}`, 'Test Shop Win a Case', 4]);
    assert.deepEqual(s.calls.map((c) => c.url), [URL_OK]); // the canonical page, once, never the API
    assert.equal(s.calls[0].ua, 'rbdb (personal project)');
    const svc = createTournamentService({ topdeckOn: false, uvsDir: opts.uvsDir });
    const nowSec = Date.UTC(2026, 10, 25) / 1000;
    const list = await svc.list({ range: '1m', nodecks: true, nowSec });
    assert.deepEqual(list.tournaments.map((t) => [t.tid, t.source, t.url]), [[`prb-${ID}`, 'playriftbound', URL_OK]]);
    assert.equal((await svc.list({ range: '1m', nowSec })).total, 0); // no decklists: only with "Show no decklist"
    assert.equal((await svc.standings(`prb-${ID}`)).standings[0].name, 'Ace#EUW');
    assert.deepEqual(Object.keys(await addedEvents(opts.dir)), [ID]);
    // Again: refreshed in place
    const again = await importPrbEvent(URL_OK, { ...opts, fetchImpl: site(PAGE.replaceAll('Test Shop Win a Case', 'Test Shop Win a Case (final)')).fetchImpl });
    assert.equal(again.status, 'updated');
    assert.equal((await (await openUvsStore({ dir: opts.uvsDir })).get(`prb-${ID}`)).name, 'Test Shop Win a Case (final)');
    // Remove
    assert.equal((await removePrbEvent(`prb-${ID}`, opts)).status, 'removed');
    assert.equal(await (await openUvsStore({ dir: opts.uvsDir })).get(`prb-${ID}`), null);
    assert.deepEqual(await addedEvents(opts.dir), {});
    assert.equal((await removePrbEvent(`prb-${ID}`, opts)).status, 'not-found');
    assert.equal((await removePrbEvent('uvs-1', opts)).status, 'invalid'); // only events added from links
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('import: a bad link, a missing or unfinished event, another format, and the site down are reported', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rbdb-prb-'));
  try {
    const opts = { dir: path.join(dir, 'prb'), uvsDir: path.join(dir, 'uvs'), topdeckRows: async () => [] };
    const none = site();
    assert.equal((await importPrbEvent('https://evil.example/events/117581588139325486', { ...opts, fetchImpl: none.fetchImpl })).status, 'invalid');
    assert.equal(none.calls.length, 0); // nothing fetched for a bad link
    assert.equal((await importPrbEvent(URL_OK, { ...opts, fetchImpl: site('', 404).fetchImpl })).status, 'not-found');
    assert.equal((await importPrbEvent(URL_OK, { ...opts, fetchImpl: site('<html></html>').fetchImpl })).status, 'not-found');
    assert.equal((await importPrbEvent(URL_OK, { ...opts, fetchImpl: site(PAGE.replaceAll('COMPLETED', 'IN_PROGRESS')).fetchImpl })).status, 'not-finished');
    assert.equal((await importPrbEvent(URL_OK, { ...opts, fetchImpl: site(PAGE.replaceAll('CONSTRUCTED', 'SEALED')).fetchImpl })).status, 'invalid');
    assert.equal((await importPrbEvent(URL_OK, { ...opts, fetchImpl: site('', 503).fetchImpl })).status, 'error');
    const down = await importPrbEvent(URL_OK, {
      ...opts,
      fetchImpl: async () => {
        throw new Error('getaddrinfo ENOTFOUND');
      },
    });
    assert.equal(down.status, 'error');
    assert.match(down.message, /ENOTFOUND/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('import: left out when TopDeck, UVS or OpenRift already has the event', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rbdb-prb-'));
  try {
    const uvsDir = path.join(dir, 'uvs');
    const day = Date.UTC(2026, 10, 21, 9) / 1000;
    // TopDeck: same day, similar name
    const td = await importPrbEvent(URL_OK, { dir: path.join(dir, 'p1'), uvsDir, fetchImpl: site().fetchImpl, topdeckRows: async () => [{ tid: 'td1', name: 'Test Shop - Win a Case', startDate: day, endDate: day, players: 4 }] });
    assert.deepEqual([td.status, td.source], ['duplicate', 'topdeck']);
    // OpenRift: an event it got from this Play Riftbound id
    const store = await openUvsStore({ dir: uvsDir, legacyFile: path.join(dir, 'none.json') });
    await store.put({ tid: 'or-abc', source: 'openrift', name: 'Something else entirely', startDate: day, endDate: day, players: 90, sourceIds: [`playriftbound:${ID}`], standings: [{ standing: 1, name: 'X', wins: 1, losses: 0, draws: 0 }] });
    await store.flush();
    const or = await importPrbEvent(URL_OK, { dir: path.join(dir, 'p2'), uvsDir, fetchImpl: site().fetchImpl, topdeckRows: async () => [] });
    assert.deepEqual([or.status, or.source, or.tid], ['duplicate', 'openrift', 'or-abc']);
    // UVS: same day and name
    await store.remove('or-abc');
    await store.put({ tid: 'uvs-5', source: 'uvs', uvsId: 5, name: 'Test Shop Win a Case', startDate: day, endDate: day, players: 4, standings: [{ standing: 1, name: 'X', wins: 1, losses: 0, draws: 0 }] });
    await store.flush();
    const uvs = await importPrbEvent(URL_OK, { dir: path.join(dir, 'p3'), uvsDir, fetchImpl: site().fetchImpl, topdeckRows: async () => [] });
    assert.deepEqual([uvs.status, uvs.source, uvs.tid], ['duplicate', 'uvs', 'uvs-5']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
