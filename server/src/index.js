import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCache, runSync } from './sync.js';
import { GLYPH_DIR, checkGlyphs, getGlyphStatus, loadGlyphMap } from './glyphs.js';
import { prepareJson, sendPrepared, serveClientDist, slimCard } from './http.js';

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

// API bodies are serialised and compressed once per (re)load, not per request.
let bodies = buildBodies(cache);
function buildBodies(c) {
  return {
    cards: prepareJson(c.cards.map(slimCard)),
    sets: prepareJson(c.sets),
    indexes: prepareJson(c.indexes),
    meta: prepareJson(c.meta),
  };
}

let syncInProgress = null;

// Background glyph check: never delays or fails startup.
const GLYPHS_AUTO_UPDATE = process.env.GLYPHS_AUTO_UPDATE === 'true';
let glyphBody = null; // the glyph map, rebuilt after each check (it may add glyphs)
function runGlyphCheck() {
  checkGlyphs({ cards: cache.cards, update: GLYPHS_AUTO_UPDATE })
    .catch((err) => console.error('Glyph check failed:', err.message))
    .finally(() => {
      glyphBody = null;
    });
}

const app = express();
app.disable('x-powered-by');

for (const name of ['cards', 'sets', 'indexes', 'meta']) {
  app.get(`/api/${name}`, (req, res) => sendPrepared(req, res, bodies[name]));
}
app.get('/api/glyphs', async (req, res, next) => {
  try {
    glyphBody ??= prepareJson(await loadGlyphMap());
    sendPrepared(req, res, glyphBody);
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
    bodies = buildBodies(cache);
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

// Production: the built client, compressed and cached (see http.js).
const client = serveClientDist(CLIENT_DIST);
if (client) {
  app.use(client);
  app.use(express.static(CLIENT_DIST, { maxAge: '1d' })); // anything not preloaded (e.g. images)
}

app.listen(PORT, () => {
  console.log(`API listening on http://localhost:${PORT}`);
  runGlyphCheck();
});
