// npm run tournaments:resync: fetch every Riftbound tournament again from the start, not just
// the newest (what the server's scheduled refresh and the Refresh button do). Keeps end dates
// already fetched. Needs TOPDECK_API_KEY in .env; takes several minutes (TopDeck allows 5
// searches a minute).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getTopdeckKey, refreshTournaments } from './sources/topdeck.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
try {
  process.loadEnvFile(path.resolve(__dirname, '../../.env'));
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
}
if (!getTopdeckKey()) {
  console.error('Add TOPDECK_API_KEY to .env first.');
  process.exit(1);
}
const r = await refreshTournaments({ full: true });
console.log(`Full resync: ${r.status}, ${r.requests} requests, ${r.added} new tournaments${r.message ? ` (${r.message})` : ''}`);
