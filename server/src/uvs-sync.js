// npm run tournaments:uvs: one UVS Games sync now (what the server's scheduled refresh does), up
// to UVS_MAX_REQUESTS requests (default 600); run it again to carry on the backfill.
//
// npm run tournaments:uvs:backfill [-- --hours=10]: keep going (no request cap) until the backfill
// to July 2025 is done, or for that many hours. Same pacing (about a request a second). It can run
// while the dev server is up: the server's own UVS refresh skips while this one holds the cache,
// and the pages show the new results as they're saved (every 500 tournaments). Ctrl+C stops it
// cleanly, keeping what was fetched; the next run carries on from there.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { maxRequests, refreshUvs } from './sources/uvs.js';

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
const r = await refreshUvs({
  requestCap: backfill ? Infinity : maxRequests(),
  deadline: hours ? started + hours * 3600_000 : Infinity,
  signal: stop.signal,
  progressEvery: backfill ? 1000 : 0,
});
console.log(`UVS sync: ${r.status}, ${r.requests} requests, ${r.listed} events listed, ${r.added} new tournaments in ${Math.round((Date.now() - started) / 1000)}s${r.message ? ` (${r.message})` : ''}`);
