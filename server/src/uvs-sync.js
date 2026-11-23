// npm run tournaments:uvs: one UVS Games sync now (what the server's scheduled refresh does), up
// to UVS_MAX_REQUESTS requests (default 600); run it again to carry on the backfill.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { refreshUvs } from './sources/uvs.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
try {
  process.loadEnvFile(path.resolve(__dirname, '../../.env'));
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
}
const started = Date.now();
const r = await refreshUvs();
console.log(`UVS sync: ${r.status}, ${r.requests} requests, ${r.listed} events listed, ${r.added} new tournaments in ${Math.round((Date.now() - started) / 1000)}s${r.message ? ` (${r.message})` : ''}`);
