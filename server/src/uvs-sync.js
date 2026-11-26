// npm run tournaments:uvs: one UVS Games sync now (what the server's scheduled refresh does): the
// OpenRift decklists still to fetch for our UVS events first (up to OPENRIFT_DECKS_MAX_REQUESTS),
// and only when those are done, up to UVS_MAX_REQUESTS (default 600) requests of new UVS events
// and then their decklists. Run it again to carry on.
//
// npm run tournaments:uvs:backfill [-- --hours=10]: keep going (no request cap) until the backfill
// to July 2025 is done, or for that many hours. Same pacing (about a request a second). It can run
// while the dev server is up: the server's own UVS refresh skips while this one holds the cache,
// and the pages show the new results as they're saved (every 500 tournaments). Ctrl+C stops it
// cleanly, keeping what was fetched; the next run carries on from there.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { maxRequests, refreshUvs, uvsEnabled } from './sources/uvs.js';
import { openriftDecksEnabled, syncUvsWithDecks } from './sources/openriftDecks.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
try {
  process.loadEnvFile(path.resolve(__dirname, '../../.env'));
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
}
const backfill = process.argv.includes('--backfill');
const hours = Number(process.argv.find((a) => a.startsWith('--hours='))?.slice(8)) || null;
const stop = new AbortController();
process.on('SIGINT', () => {
  if (stop.signal.aborted) process.exit(130);
  console.log('Stopping after the current request (Ctrl+C again to quit at once)…');
  stop.abort();
});
const started = Date.now();
const deadline = hours ? started + hours * 3600_000 : Infinity;
const decksOn = uvsEnabled() && openriftDecksEnabled();
const line = (name, r) => r && console.log(`${name}: ${r.status}, ${r.requests} requests${r.listed != null ? `, ${r.listed} events listed, ${r.added} new tournaments` : `, ${r.decks} decks fetched, ${r.attached} attached, ${r.backlog ?? '?'} events still to fetch`}${r.message ? ` (${r.message})` : ''}`);
// Decklists first, then a batch of UVS events (UVS_MAX_REQUESTS requests) and their decklists. The
// backfill repeats that, with no cap on the decklists, until both are done or time is up.
for (let round = 1; ; round++) {
  const r = await syncUvsWithDecks({
    refreshUvs,
    decksOn,
    uvsOptions: { requestCap: maxRequests(), deadline, signal: stop.signal, progressEvery: backfill ? 1000 : 0 },
    deckOptions: { requestCap: backfill ? Infinity : undefined, deadline, signal: stop.signal },
  });
  line('Decklists (OpenRift)', r.decks);
  line('UVS sync', r.uvs);
  line('Decklists for the new events', r.decksAfter);
  const busy = [r.decks, r.uvs].some((x) => x?.status === 'busy');
  const failed = [r.decks, r.uvs, r.decksAfter].some((x) => x?.status === 'error');
  const uvsDone = r.uvs?.status === 'complete';
  if (!backfill || busy || failed || stop.signal.aborted || Date.now() >= deadline || (uvsDone && !r.paused)) break;
  console.log(`Round ${round} done after ${Math.round((Date.now() - started) / 60000)} min; carrying on`);
}
console.log(`Done in ${Math.round((Date.now() - started) / 1000)}s`);
