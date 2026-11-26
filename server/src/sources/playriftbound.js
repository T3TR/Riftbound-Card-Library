// One event from Riot's Play Riftbound events site (playriftbound.com/<locale>/events/<id>), where
// store events moved on 15 October 2026. There's no public list of events, so they're added one at
// a time from a link (the Tournaments page's "Add event"). The event page is server rendered with
// its data embedded as Next.js flight data (JSON): we read that, never run it, and never call the
// site's private API. No legends or decklists: Play Riftbound doesn't publish them.
//
//   parsePrbUrl(url)       the event id from a playriftbound.com or events.playriftbound.com link
//   parsePrbEvent(html)    the tournament: name, dates, venue, and the final standings
//   prbRow(event)          as a tournament row like the others: tid 'prb-<id>', source 'playriftbound'
//   importPrbEvent(url)    read the page once and store it (data/uvs/ and data/playriftbound/)

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { countryFromAddress, loadTournaments } from './topdeck.js';
import { UVS_DIR, duplicateCheck, openUvsStore, readMonthSearch, readUvsIndex } from './uvsStore.js';
import { lock } from './uvs.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PRB_DIR = path.resolve(__dirname, '../../../data/playriftbound');
const USER_AGENT = 'rbdb (personal project)';
const HOSTS = new Set(['playriftbound.com', 'www.playriftbound.com', 'events.playriftbound.com']);

/** The event id of a Play Riftbound event link, or null: https only, those hosts, /<locale>/events/<digits>. */
export function parsePrbUrl(input) {
  let u;
  try {
    u = new URL(String(input ?? '').trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || !HOSTS.has(u.hostname.toLowerCase()) || u.username || u.password || u.port) return null;
  const m = u.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?events\/(\d{6,25})\/?$/i);
  return m ? m[1] : null;
}

/** The page's flight data, parsed: every JSON value it embeds (strings only; nothing is run). */
function flightValues(html) {
  const chunks = [];
  for (const m of String(html ?? '').matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    try {
      chunks.push(JSON.parse(m[1]));
    } catch {
      // a chunk that isn't a plain string: skipped
    }
  }
  const values = [];
  for (const line of chunks.join('').split('\n')) {
    const i = line.indexOf(':');
    const payload = line.slice(i + 1);
    if (i < 0 || !/^[[{]/.test(payload)) continue;
    try {
      values.push(JSON.parse(payload));
    } catch {
      // not JSON (a script reference or text): skipped
    }
  }
  return values;
}

function findTournament(values) {
  let found = null;
  const walk = (v, depth) => {
    if (found || !v || typeof v !== 'object' || depth > 60) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    if (v.__typename === 'CompeteTournament' && Array.isArray(v.stages)) {
      found = v;
      return;
    }
    for (const x of Object.values(v)) walk(x, depth + 1);
  };
  values.forEach((v) => walk(v, 0));
  return found;
}

const sec = (iso) => {
  const t = Date.parse(iso ?? '');
  return Number.isFinite(t) ? Math.floor(t / 1000) : null;
};

/**
 * An event page as { id, name, status, format, playerFormat, startDate, endDate, address,
 * country, city, latitude, longitude, players, standings: [{ standing, name, id, wins, losses,
 * draws }] }, or null when the page has no tournament. The standings are the last round of the
 * last stage (Swiss, then the top cut: its standings give everyone's final place and record).
 * The end date is the last round's start, or when the results were last updated if later rounds
 * (a top cut) give no times.
 */
export function parsePrbEvent(html) {
  const t = findTournament(flightValues(html));
  if (!t) return null;
  const rounds = (t.stages ?? []).flatMap((s) => (s.sections ?? []).flatMap((x) => x.rounds ?? []));
  const last = [...rounds].reverse().find((r) => r.endOfRoundStandings?.length);
  const names = new Map();
  for (const p of t.tournamentParticipants ?? []) names.set(p.esportsTeamId, p.player);
  for (const r of rounds) for (const m of r.matches ?? []) for (const team of m.teams ?? []) if (!names.has(team.esportsTeamId) && team.players?.[0]) names.set(team.esportsTeamId, team.players[0]);
  const standings = (last?.endOfRoundStandings ?? []).map((e) => {
    const p = names.get(e.esportsTeamId);
    const name = p ? (p.tagLine ? `${p.displayName}#${p.tagLine}` : p.displayName) : 'Unknown player';
    return { standing: e.rank, name, id: p?.id ?? e.esportsTeamId, wins: e.matchWins ?? 0, losses: e.matchLosses ?? 0, draws: e.matchDraws ?? 0 };
  });
  const started = rounds.map((r) => sec(r.startedAt)).filter(Boolean);
  const lastStart = started.length ? Math.max(...started) : sec(t.startsAt);
  const untimedAfter = rounds.findLastIndex?.((r) => r.startedAt) < rounds.length - 1;
  const updated = sec(t.updatedAt);
  const endDate = untimedAfter && updated && lastStart && updated > lastStart ? updated : lastStart;
  const loc = t.tournamentLocation ?? {};
  const registered = (t.registrantCounts ?? []).find((c) => c.status === 'REGISTERED')?.count ?? null;
  return {
    id: String(t.id),
    name: t.name ?? 'Unnamed tournament',
    status: t.status ?? null,
    format: t.config?.format ?? null,
    playerFormat: t.config?.playerFormat ?? null,
    topCut: t.config?.finalBracketStage?.participantCount ?? t.config?.finalBracketStage?.size ?? null,
    startDate: sec(t.startsAt),
    endDate,
    address: loc.formattedAddress ?? null,
    country: loc.countryCode ?? null,
    city: loc.city ?? null,
    latitude: typeof loc.latitude === 'number' ? loc.latitude : null,
    longitude: typeof loc.longitude === 'number' ? loc.longitude : null,
    players: standings.length || registered || 0,
    standings,
  };
}

/** An event as a tournament row like UVS's and OpenRift's (no legends or decklists). */
export function prbRow(ev, url = null) {
  return {
    tid: `prb-${ev.id}`,
    source: 'playriftbound',
    prbId: ev.id,
    url,
    name: ev.name,
    startDate: ev.startDate,
    endDate: ev.endDate ?? ev.startDate,
    country: ev.country || countryFromAddress(ev.address),
    state: null,
    city: ev.city ?? null,
    online: false,
    latitude: ev.latitude,
    longitude: ev.longitude,
    topCut: Number(ev.topCut) || 0,
    swissRounds: null,
    players: ev.players,
    standings: ev.standings.map((s) => ({ ...s, leader: null, decklist: null, deckObj: null })),
  };
}

// ---------------------------------------------------------------------------------------
// Importing
// ---------------------------------------------------------------------------------------

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw err;
  }
}
async function writeJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, JSON.stringify(value), 'utf8');
  await rename(`${file}.tmp`, file);
}

/** The events added from links: { [id]: { url, tid, name, addedAt, refreshedAt } }. */
export const addedEvents = async (dir = PRB_DIR) => (await readJson(path.join(dir, 'events.json'), {})) ?? {};

/**
 * Who already has this event, or null: TopDeck (same day, name or size), UVS (same day and name
 * or size), or an OpenRift event that came from this Play Riftbound id.
 */
async function alreadyHave(ev, { uvsDir, topdeckRows }) {
  const row = { name: ev.name, startDate: ev.startDate, endDate: ev.endDate, players: ev.players };
  const td = (await topdeckRows()).map((t) => ({ ...t, source: 'topdeck' }));
  if (duplicateCheck(td)(row)) return { source: 'topdeck' };
  const index = await readUvsIndex(uvsDir);
  const near = [];
  for (const m of Object.keys(index.months ?? {})) {
    for (const r of await readMonthSearch(m, uvsDir)) {
      if (String(r.tid).startsWith('prb-')) continue;
      if (typeof r.s === 'number' && Math.abs(r.s - (ev.startDate ?? 0)) <= 3 * 86400) near.push({ tid: r.tid, name: r.n, players: r.p, startDate: r.s, endDate: r.e, ids: r.ids ?? [] });
    }
  }
  const byId = near.find((r) => r.ids.includes(`playriftbound:${ev.id}`));
  if (byId) return { source: byId.tid.startsWith('or-') ? 'openrift' : 'uvs', tid: byId.tid };
  const same = near.find((r) => duplicateCheck([r])(row));
  return same ? { source: same.tid.startsWith('or-') ? 'openrift' : 'uvs', tid: same.tid } : null;
}

/**
 * Read one Play Riftbound event link and store it (again, to refresh it). Returns
 * { status: 'added' | 'updated' | 'duplicate' | 'invalid' | 'not-found' | 'not-finished' | 'busy' | 'error', tid?, name?, players?, message? }
 * ('invalid' also for an event that isn't 1v1 Constructed).
 */
export async function importPrbEvent(url, { fetchImpl = fetch, dir = PRB_DIR, uvsDir = UVS_DIR, now = () => Date.now(), topdeckRows = async () => Object.values((await loadTournaments().catch(() => null))?.tournaments ?? {}) } = {}) {
  const id = parsePrbUrl(url);
  if (!id) return { status: 'invalid', message: 'Paste a Play Riftbound event link, like https://playriftbound.com/en-US/events/117581588139325486' };
  let html;
  try {
    const res = await fetchImpl(`https://playriftbound.com/en-US/events/${id}`, { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' }, signal: AbortSignal.timeout(30_000) });
    if (res.status === 404) return { status: 'not-found', message: 'Play Riftbound has no event with that link' };
    if (!res.ok) return { status: 'error', message: `Play Riftbound answered HTTP ${res.status}` };
    html = await res.text();
  } catch (err) {
    return { status: 'error', message: `Couldn't reach Play Riftbound (${err.message})` };
  }
  const ev = parsePrbEvent(html);
  if (!ev || ev.id !== id) return { status: 'not-found', message: "That page doesn't have the event's results" };
  if (ev.status && ev.status !== 'COMPLETED') return { status: 'not-finished', name: ev.name, message: 'The event has no final results yet' };
  if (!ev.standings.length) return { status: 'not-finished', name: ev.name, message: 'The event has no standings' };
  if ((ev.format && ev.format !== 'CONSTRUCTED') || (ev.playerFormat && ev.playerFormat !== 'ONE_V_ONE')) return { status: 'invalid', name: ev.name, message: 'Only 1v1 Constructed events can be added' };
  const added = await addedEvents(dir);
  if (!added[id]) {
    const dup = await alreadyHave(ev, { uvsDir, topdeckRows });
    if (dup) return { status: 'duplicate', ...dup, name: ev.name, message: `Already in the list (from ${dup.source === 'topdeck' ? 'TopDeck' : dup.source === 'uvs' ? 'UVS Games' : 'OpenRift'})` };
  }
  const unlock = await lock(uvsDir);
  if (!unlock) return { status: 'busy', message: 'A tournament sync is running; try again in a minute' };
  try {
    const store = await openUvsStore({ dir: uvsDir, topdeckRows });
    const row = prbRow(ev, `https://playriftbound.com/en-US/events/${id}`);
    await store.put(row);
    await store.flush();
    const at = new Date(now()).toISOString();
    added[id] = { url: row.url, tid: row.tid, name: ev.name, addedAt: added[id]?.addedAt ?? at, refreshedAt: at };
    await writeJson(path.join(dir, 'events.json'), added);
    return { status: added[id].addedAt === at ? 'added' : 'updated', tid: row.tid, name: ev.name, players: row.players };
  } finally {
    await unlock();
  }
}

/** Take an added event out again. */
export async function removePrbEvent(tid, { dir = PRB_DIR, uvsDir = UVS_DIR } = {}) {
  const id = /^prb-(\d+)$/.exec(String(tid))?.[1];
  if (!id) return { status: 'invalid' };
  const unlock = await lock(uvsDir);
  if (!unlock) return { status: 'busy', message: 'A tournament sync is running; try again in a minute' };
  try {
    const store = await openUvsStore({ dir: uvsDir });
    const was = await store.remove(tid);
    await store.flush();
    const added = await addedEvents(dir);
    delete added[id];
    await writeJson(path.join(dir, 'events.json'), added);
    return { status: was ? 'removed' : 'not-found' };
  } finally {
    await unlock();
  }
}
