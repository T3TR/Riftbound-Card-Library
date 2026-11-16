import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCache, runSync } from './sync.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = path.resolve(__dirname, '../../client/dist');
const PORT = Number(process.env.PORT) || 3001;

let cache = await loadCache();
if (!cache) {
  console.log('No local card cache found; running initial sync.');
  await runSync();
  cache = await loadCache();
}
console.log(`Loaded ${cache.meta.cardCount} cards (synced ${cache.meta.syncedAt}).`);

let syncInProgress = null;

const app = express();

app.get('/api/cards', (req, res) => res.json(cache.cards));
app.get('/api/sets', (req, res) => res.json(cache.sets));
app.get('/api/indexes', (req, res) => res.json(cache.indexes));
app.get('/api/meta', (req, res) => res.json(cache.meta));

app.post('/api/sync', async (req, res) => {
  try {
    // Coalesce concurrent requests into one sync.
    syncInProgress ??= runSync().then(loadCache).finally(() => {
      syncInProgress = null;
    });
    cache = await syncInProgress;
    res.json(cache.meta);
  } catch (err) {
    console.error('Sync failed:', err);
    res.status(502).json({ error: 'Sync failed', detail: err.message });
  }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

if (existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.get('/{*splat}', (req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));
}

app.listen(PORT, () => console.log(`API listening on http://localhost:${PORT}`));
