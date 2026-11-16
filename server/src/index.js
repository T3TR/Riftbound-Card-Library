import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCache, runSync } from './sync.js';
import { GLYPH_DIR, checkGlyphs, getGlyphStatus, loadGlyphMap } from './glyphs.js';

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

// Background glyph check: never delays or fails startup.
const GLYPHS_AUTO_UPDATE = process.env.GLYPHS_AUTO_UPDATE === 'true';
function runGlyphCheck() {
  checkGlyphs({ cards: cache.cards, update: GLYPHS_AUTO_UPDATE }).catch((err) =>
    console.error('Glyph check failed:', err.message),
  );
}

const app = express();

app.get('/api/cards', (req, res) => res.json(cache.cards));
app.get('/api/sets', (req, res) => res.json(cache.sets));
app.get('/api/indexes', (req, res) => res.json(cache.indexes));
app.get('/api/meta', (req, res) => res.json(cache.meta));
app.get('/api/glyphs', async (req, res, next) => {
  try {
    res.json(await loadGlyphMap());
  } catch (err) {
    next(err);
  }
});
app.get('/api/glyphs/status', (req, res) => res.json(getGlyphStatus()));

app.post('/api/sync', async (req, res) => {
  try {
    // Coalesce concurrent requests into one sync.
    syncInProgress ??= runSync().then(loadCache).finally(() => {
      syncInProgress = null;
    });
    cache = await syncInProgress;
    runGlyphCheck(); // new cards may use new icon codes
    res.json(cache.meta);
  } catch (err) {
    console.error('Sync failed:', err);
    res.status(502).json({ error: 'Sync failed', detail: err.message });
  }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Glyph SVGs (Vite serves these itself in dev; this covers production and
// glyphs downloaded after the client was built).
app.use('/glyphs', express.static(GLYPH_DIR, { maxAge: '1d' }));

if (existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.get('/{*splat}', (req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));
}

app.listen(PORT, () => {
  console.log(`API listening on http://localhost:${PORT}`);
  runGlyphCheck();
});
