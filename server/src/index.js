import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCache, runSync } from './sync.js';
import { GLYPH_DIR, checkGlyphs, getGlyphStatus, loadGlyphMap } from './glyphs.js';
import { prepareJson, sendPrepared, serveClientDist, slimCard } from './http.js';
import { buildPriceIndex, getApiKey, loadPrices, matchStats, priceFields, refreshPrices } from './sources/prices.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = path.resolve(__dirname, '../../client/dist');
const PORT = Number(process.env.PORT) || 3001;

// Local settings such as POKEWALLET_API_KEY live in .env at the repo root (git ignores it).
try {
  process.loadEnvFile(path.resolve(__dirname, '../../.env'));
} catch (err) {
  if (err.code !== 'ENOENT') console.warn('Could not read .env:', err.message);
}

let cache = await loadCache();
if (!cache) {
  console.log('No local card cache found; running initial sync.');
  await runSync();
  cache = await loadCache();
}
console.log(`Loaded ${cache.meta.cardCount} cards (synced ${cache.meta.syncedAt}).`);

// Prices (optional): cached in data/prices.json and merged into the card payload.
const PRICES_ENABLED = Boolean(getApiKey());
if (!PRICES_ENABLED) console.log('Prices: no POKEWALLET_API_KEY set (see .env.example), so prices are off.');
let prices = PRICES_ENABLED ? await loadPrices().catch((err) => (console.error('Could not read prices:', err.message), null)) : null;

// API bodies are serialised and compressed once per (re)load, not per request.
let bodies = buildBodies(cache);
function buildBodies(c) {
  const index = prices ? buildPriceIndex(prices) : null;
  const cards = c.cards.map((card) => {
    const slim = slimCard(card);
    const price = index && priceFields(card, index);
    if (price) slim.price = price;
    return slim;
  });
  const meta = { ...c.meta, prices: PRICES_ENABLED ? priceMeta(c, index) : { enabled: false } };
  return {
    cards: prepareJson(cards),
    sets: prepareJson(c.sets),
    indexes: prepareJson(c.indexes),
    meta: prepareJson(meta),
  };
}
// Before the first full refresh completes: when the newest search was made.
const latestSearch = (p) => Object.values(p?.queries ?? {}).map((q) => q.fetchedAt).filter(Boolean).sort().pop() ?? null;
function priceMeta(c, index) {
  const stats = matchStats(c.cards, index);
  return { enabled: true, source: 'PokéWallet', sourceUrl: 'https://pokewallet.io', fetchedAt: prices?.fetchedAt ?? latestSearch(prices), ...stats };
}

// Background price refresh: on startup when stale, after each Sync, and hourly
// (a no-op unless something is due; finishes a refresh the hourly limit cut short).
let priceRefresh = null;
function runPriceRefresh({ force = false } = {}) {
  if (!PRICES_ENABLED || priceRefresh) return;
  priceRefresh = refreshPrices({ cards: cache.cards, force })
    .then(async (result) => {
      if (result.requests) {
        prices = await loadPrices();
        bodies = buildBodies(cache);
        const s = priceMeta(cache, buildPriceIndex(prices));
        console.log(`Prices: ${s.priced} of ${s.total} printings priced, ${s.total - s.matched} unmatched`);
      }
      if (result.status === 'error') console.error('Price refresh failed:', result.message);
    })
    .catch((err) => console.error('Price refresh failed:', err.message))
    .finally(() => {
      priceRefresh = null;
    });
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
    runPriceRefresh(); // new printings may need prices (only stale prefixes are fetched)
    res.json(JSON.parse(bodies.meta.raw));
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
  runPriceRefresh();
  if (PRICES_ENABLED) setInterval(runPriceRefresh, 60 * 60 * 1000).unref();
});
