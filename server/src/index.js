import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCache, runSync } from './sync.js';
import { languagePayload } from './sources/openrift.js';
import { GLYPH_DIR, checkGlyphs, getGlyphStatus, loadGlyphMap } from './glyphs.js';
import { prepareJson, sendPrepared, serveClientDist, slimCard } from './http.js';
import { collectionRouter, deckStore, groupStore, libraryRouter, migrateGroups } from './library.js';
import { tagsRouter } from './tags.js';
import { getTopdeckKey, refreshTournaments } from './sources/topdeck.js';
import { refreshUvs, uvsEnabled } from './sources/uvs.js';
import { openriftDecksEnabled, openriftEventsEnabled, openriftStatus, syncUvsWithDecks } from './sources/openriftDecks.js';
import { openUvsStore } from './sources/uvsStore.js';
import { loadCoreRules, refreshCoreRules } from './sources/rules.js';
import { loadHub, refreshHub } from './sources/rulesHub.js';
import { PAGE_LIMIT, createTournamentService, rangeOf } from './tournamentService.js';
import { PRICE_FIELDS, buildPriceIndex, getApiKey, loadPrices, priceFields, refreshPrices } from './sources/prices.js';
import { loadOpenriftPrices, mergePrices, needsPokewallet, openriftFields, refreshOpenriftPrices } from './sources/openriftPrices.js';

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

// Prices: OpenRift's for every printing (no key; data/openrift-prices.json, refreshed daily), and
// PokéWallet's (optional, POKEWALLET_API_KEY; data/prices.json) only for what OpenRift has no price
// for. PRICES_ENABLED=false turns prices off.
const PRICES_ENABLED = !/^(0|false|off|no)$/i.test(process.env.PRICES_ENABLED ?? '');
const POKEWALLET_ENABLED = PRICES_ENABLED && Boolean(getApiKey());
if (PRICES_ENABLED && !POKEWALLET_ENABLED) console.log('Prices: from OpenRift; no POKEWALLET_API_KEY set (see .env.example), so no PokéWallet prices for what OpenRift lacks.');
let prices = POKEWALLET_ENABLED ? await loadPrices().catch((err) => (console.error('Could not read prices:', err.message), null)) : null;
let openriftPrices = PRICES_ENABLED ? await loadOpenriftPrices().catch((err) => (console.error('Could not read the OpenRift prices:', err.message), null)) : null;

let priceStats = null; // the last counts, for the log

/** A printing's prices: OpenRift's, PokéWallet's for what OpenRift lacks. */
function cardPrice(card, index) {
  const merged = mergePrices(openriftFields(card, openriftPrices), index ? priceFields(card, index) : null);
  if (!merged || (merged.usd === null && merged.eur === null && !merged.tcgplayerUrl && !merged.cardmarketUrl)) return null;
  return merged;
}

// Tournaments: TopDeck.gg results (needs TOPDECK_API_KEY), cached in data/tournaments.json, and
// UVS Games results (no key; UVS_ENABLED=false turns them off), cached in data/tournaments-uvs.json.
const TOPDECK_ENABLED = Boolean(getTopdeckKey());
const UVS_ENABLED = uvsEnabled();
// Decklists for UVS events from OpenRift (no key; OPENRIFT_DECKS_ENABLED=false turns them off)
const OPENRIFT_DECKS = UVS_ENABLED && openriftDecksEnabled();
// and OpenRift's own events with decklists (not from UVS or TopDeck): OPENRIFT_EVENTS_ENABLED=false turns them off
const OPENRIFT_EVENTS = OPENRIFT_DECKS && openriftEventsEnabled();
const TOURNAMENTS_ENABLED = TOPDECK_ENABLED || UVS_ENABLED;
// The UVS cache moved from one file (data/tournaments-uvs.json) to a file per month: move it once, here
if (UVS_ENABLED) await openUvsStore().catch((err) => console.error('Could not open the UVS tournaments:', err.message));
if (!TOPDECK_ENABLED) console.log(`Tournaments: no TOPDECK_API_KEY set (see .env.example), so TopDeck results are off${UVS_ENABLED ? '' : ', and so are tournaments (UVS_ENABLED=false)'}.`);

// API bodies are serialised and compressed once per (re)load, not per request.
function buildBodies(c) {
  const index = prices ? buildPriceIndex(prices) : null;
  const stats = { total: c.cards.length, matched: 0, priced: 0, usd: 0, eur: 0, openrift: { usd: 0, eur: 0 }, pokewallet: { usd: 0, eur: 0 } };
  const cards = c.cards.map((card) => {
    const slim = slimCard(card);
    const price = PRICES_ENABLED ? cardPrice(card, index) : null;
    if (price) {
      const { usdSource, eurSource, ...shown } = price;
      slim.price = shown;
      stats.matched++;
      if (price.usd !== null || price.eur !== null) stats.priced++;
      if (usdSource) (stats.usd++, stats[usdSource].usd++);
      if (eurSource) (stats.eur++, stats[eurSource].eur++);
    }
    return slim;
  });
  priceStats = stats;
  const cardsBody = prepareJson(cards);
  const meta = {
    ...c.meta,
    prices: PRICES_ENABLED ? priceMeta(stats) : { enabled: false },
    tournaments: { enabled: TOURNAMENTS_ENABLED, topdeck: TOPDECK_ENABLED, uvs: UVS_ENABLED, openriftDecks: OPENRIFT_DECKS, openriftEvents: OPENRIFT_EVENTS },
    dataVersion: cardsBody.etag, // changes whenever cards or prices change: open pages reload
    nextRefreshAt,
    refreshIntervalMinutes: REFRESH_INTERVAL_MS / 60000,
  };
  return {
    cards: cardsBody,
    sets: prepareJson(c.sets),
    indexes: prepareJson(c.indexes),
    meta: prepareJson(meta),
  };
}
// Before the first full refresh completes: when the newest search was made.
const latestSearch = (p) => Object.values(p?.queries ?? {}).map((q) => q.fetchedAt).filter(Boolean).sort().pop() ?? null;
function priceMeta(stats) {
  return {
    enabled: true,
    fields: PRICE_FIELDS,
    source: POKEWALLET_ENABLED ? 'OpenRift and PokéWallet' : 'OpenRift',
    sourceUrl: 'https://openrift.app',
    sources: [
      { name: 'OpenRift', url: 'https://openrift.app', fetchedAt: openriftPrices?.fetchedAt ?? null },
      ...(POKEWALLET_ENABLED ? [{ name: 'PokéWallet', url: 'https://pokewallet.io', fetchedAt: prices?.fetchedAt ?? latestSearch(prices) }] : []),
    ],
    fetchedAt: openriftPrices?.fetchedAt ?? prices?.fetchedAt ?? latestSearch(prices),
    ...stats,
  };
}

// Scheduled refresh: shortly after startup and then every REFRESH_INTERVAL_MINUTES
// (default 180). Each run re-syncs the card data, then OpenRift's prices (once a day, one
// request), then a batch of PokéWallet prices for the printings OpenRift has no price for
// (missing first, then those over a day old; at most 90 requests a run, 900 a day, under the
// Free plan's 100/hour and 1,000/day). Runs never
// overlap or block requests; a failure is logged and retried at the next run.
const REFRESH_INTERVAL_MS = (Number(process.env.REFRESH_INTERVAL_MINUTES) || 180) * 60 * 1000;
const FIRST_REFRESH_DELAY_MS = 15 * 1000;
// Prices are kept in data/prices.json across restarts; a search is fetched again
// only once it is a day old (PokéWallet updates prices daily), so restarting the
// app doesn't refetch them. Runs fill in anything missing first.
const PRICE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
let nextRefreshAt = null;
let refreshing = null;

async function refreshPricesNow({ force = false } = {}) {
  if (!PRICES_ENABLED) return;
  const or = await refreshOpenriftPrices({ force });
  if (or.status === 'updated' || or.status === 'unchanged') openriftPrices = await loadOpenriftPrices();
  if (!POKEWALLET_ENABLED) return;
  // PokéWallet only for the printings OpenRift has no TCGplayer or Cardmarket price for
  const missing = cache.cards.filter((card) => needsPokewallet(card, openriftPrices));
  const result = await refreshPrices({ cards: missing, force, maxAge: PRICE_MAX_AGE_MS });
  if (result.requests) prices = await loadPrices();
  if (result.status === 'error') console.error('Price refresh (PokéWallet) failed:', result.message);
  bodies = buildBodies(cache);
  const m = priceStats;
  if (m?.total) console.log(`Prices: ${m.usd} of ${m.total} printings have a TCGplayer price, ${m.eur} a Cardmarket one (PokéWallet asked about ${missing.length})`);
}

function scheduledRefresh() {
  nextRefreshAt = new Date(Date.now() + REFRESH_INTERVAL_MS).toISOString();
  bodies = buildBodies(cache); // publish the new nextRefreshAt
  if (refreshing) return; // the previous run is still going: skip this one
  refreshing = (async () => {
    try {
      cache = await syncCards();
      runGlyphCheck();
    } catch (err) {
      console.error('Scheduled card sync failed (keeping the current data):', err.message);
    }
    try {
      await refreshPricesNow();
    } catch (err) {
      console.error('Scheduled price refresh failed:', err.message);
    }
    bodies = buildBodies(cache);
    languagesBody = null; // the sync refreshed the language images too
  })().finally(() => {
    refreshing = null;
  });
}

let syncInProgress = null;
/** One card sync at a time (Sync now and the schedule share it). */
function syncCards() {
  syncInProgress ??= runSync().then(loadCache).finally(() => {
    syncInProgress = null;
  });
  return syncInProgress;
}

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

let bodies = buildBodies(cache);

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

// Card images in other languages (the collection's Language): our id -> OpenRift image id
let languagesBody = null; // rebuilt after each sync
app.get('/api/languages', async (req, res, next) => {
  try {
    languagesBody ??= prepareJson(await languagePayload());
    sendPrepared(req, res, languagesBody);
  } catch (err) {
    next(err);
  }
});

// The Rules page. The Core Rules (data/rules/core-rules.json): at startup (and once a day) the
// Rules Hub's "last updated" date is checked and the PDF downloaded and parsed only when it
// changed. The hub's legality lists, patch notes and errata (data/rules/hub.json) are read again
// at the same time.
let rulesBody = null;
let hubBody = null;
let rulesCheck = null; // the running check, if any
let rulesCheckedAt = null;
function checkRules() {
  rulesCheck ??= Promise.all([
    refreshCoreRules().then((result) => {
      if (result.status === 'error') console.error('Rules: could not check the Rules Hub (keeping the saved copy):', result.message);
      else rulesCheckedAt = result.checkedAt;
      if (result.rules) rulesBody = prepareJson({ ...result.rules, checkedAt: rulesCheckedAt });
    }),
    refreshHub().then((result) => {
      if (result.status === 'error') console.error('Rules Hub: could not read the legality, patch notes and errata (keeping the saved copy):', result.message);
      if (result.hub) hubBody = prepareJson(result.hub);
    }),
  ]).finally(() => (rulesCheck = null));
  return rulesCheck;
}
// Serve the saved copy; with none yet (first run), wait for the download
async function rulesFile(get, load) {
  if (!get()) {
    const saved = await load();
    if (saved) return saved;
    await checkRules();
  }
  return null;
}
app.get('/api/rules/core', async (req, res, next) => {
  try {
    const saved = await rulesFile(() => rulesBody, loadCoreRules);
    if (saved) rulesBody = prepareJson({ ...saved, checkedAt: rulesCheckedAt });
    if (!rulesBody) return res.status(503).json({ error: 'The Core Rules could not be downloaded yet' });
    sendPrepared(req, res, rulesBody);
  } catch (err) {
    next(err);
  }
});
app.get('/api/rules/hub', async (req, res, next) => {
  try {
    const saved = await rulesFile(() => hubBody, loadHub);
    if (saved) hubBody = prepareJson(saved);
    if (!hubBody) return res.status(503).json({ error: 'The Rules Hub could not be read yet' });
    sendPrepared(req, res, hubBody);
  } catch (err) {
    next(err);
  }
});

app.post('/api/sync', async (req, res) => {
  try {
    cache = await syncCards();
    bodies = buildBodies(cache);
    languagesBody = null;
    runGlyphCheck(); // new cards may use new icon codes
    res.json(JSON.parse(bodies.meta.raw));
  } catch (err) {
    console.error('Sync failed:', err);
    res.status(502).json({ error: 'Sync failed', detail: err.message });
  }
});

// The Library: saved decks (data/decks/) and groups (data/groups/: combos and synergies)
try {
  const m = await migrateGroups();
  if (m.backup) console.log(`Library: moved ${m.moved.length} groups to data/groups (${m.converted.length} retyped as synergies); backup in ${m.backup}`);
} catch (err) {
  console.error('Library: could not migrate saved groups (left as they were):', err.message);
}
app.use('/api/decks', libraryRouter(deckStore()));
const groupsRouter = libraryRouter(groupStore());
app.use('/api/groups', groupsRouter);
app.use('/api/synergies', groupsRouter); // the old path, for pages opened before the update
app.use('/api/collection', collectionRouter()); // data/collection.json
app.use('/api/tags', tagsRouter()); // data/tags.json: deck, synergy and combo tags with their colours

// Tournaments, by time range (?range=1m|6m|all): the page's list a page at a time, the Meta
// Breakdown's legends and decklists, one tournament's standings and decks, and a manual refresh.
// Both sources are read through tournamentService.js (UVS a month at a time). Responses are
// serialised and compressed once and kept until the data changes.
const tournaments = createTournamentService({ topdeckOn: TOPDECK_ENABLED, uvsOn: UVS_ENABLED });
let tournamentRefresh = null;
const tBodies = new Map(); // request key -> prepared body
const MAX_BODIES = 60;
let tBodiesVersion = null;
function invalidateTournaments() {
  tournaments.invalidate();
  tBodies.clear();
}
// One prepared body per key, until the data changes (a refresh here, or a manual UVS sync)
async function preparedBody(key, build) {
  const version = await tournaments.version();
  if (version !== tBodiesVersion) {
    tBodies.clear();
    tBodiesVersion = version;
  }
  let body = tBodies.get(key);
  if (!body) {
    body = prepareJson(await build());
    tBodies.set(key, body);
    while (tBodies.size > MAX_BODIES) tBodies.delete(tBodies.keys().next().value);
  }
  return body;
}
const rangeParam = (req) => rangeOf(String(req.query.range ?? '1m'));
// Both sources refresh side by side; one failing is logged and keeps its cached data, and each
// one's results show as soon as it's done (a UVS backfill run can take a while)
const refreshSource = (name, run) =>
  run()
    .then((r) => {
      if (r.status === 'error') console.error(`Tournament refresh (${name}) failed:`, r.message);
      return r;
    })
    .catch((err) => console.error(`Tournament refresh (${name}) failed:`, err.message))
    .finally(invalidateTournaments);
// UVS: decklists for the events we have first (new events wait while any are left), then a batch
// of new events and their decklists (see openriftDecks.js syncUvsWithDecks)
async function syncUvs() {
  const r = await syncUvsWithDecks({ refreshUvs, decksOn: OPENRIFT_DECKS });
  const failed = [r.decks, r.uvs, r.decksAfter].find((x) => x?.status === 'error');
  return failed ?? { status: 'complete' };
}
function runTournamentRefresh() {
  if (!TOURNAMENTS_ENABLED || tournamentRefresh) return tournamentRefresh;
  invalidateTournaments();
  tournamentRefresh = Promise.all([TOPDECK_ENABLED && refreshSource('TopDeck', () => refreshTournaments()), UVS_ENABLED && refreshSource('UVS', () => syncUvs())]).finally(() => {
    tournamentRefresh = null;
    invalidateTournaments();
  });
  return tournamentRefresh;
}
// ?range, ?nodecks=1 (tournaments without a top-8 decklist too), ?q (search), ?offset, ?limit
// (default 500): { enabled, fetchedAt, refreshing, decklists, total, offset, limit, tournaments }
// (decklists: OpenRift's progress, { backlog, events, attached }, when it's on)
app.get('/api/tournaments', async (req, res, next) => {
  try {
    if (!TOURNAMENTS_ENABLED) return sendPrepared(req, res, prepareJson({ enabled: false, total: 0, tournaments: [] }));
    const params = { range: rangeParam(req), nodecks: req.query.nodecks === '1', q: String(req.query.q ?? '').slice(0, 100), offset: Number(req.query.offset) || 0, limit: Number(req.query.limit) || PAGE_LIMIT };
    const refreshing = Boolean(tournamentRefresh);
    const key = `list:${JSON.stringify(params)}:${refreshing}`;
    const body = await preparedBody(key, async () => ({ enabled: true, fetchedAt: await tournaments.fetchedAt(), refreshing, decklists: OPENRIFT_DECKS ? await openriftStatus().catch(() => null) : null, ...(await tournaments.list(params)) }));
    sendPrepared(req, res, body);
  } catch (err) {
    next(err);
  }
});
// The Meta Breakdown's tournaments in the range: dates, top cut and the top-cut places' legends
app.get('/api/tournaments/meta', async (req, res, next) => {
  try {
    const range = rangeParam(req);
    const body = await preparedBody(`meta:${range}`, async () => ({ enabled: TOURNAMENTS_ENABLED, tournaments: TOURNAMENTS_ENABLED ? await tournaments.meta({ range }) : [] }));
    sendPrepared(req, res, body);
  } catch (err) {
    next(err);
  }
});
// The Meta Breakdown's players in the range: every player with a known legend in both sources
// (place, legend and record), and for a published deck (TopDeck, and OpenRift for UVS events) its champion, main deck
// and every card for its price
app.get('/api/tournaments/decklists', async (req, res, next) => {
  try {
    const range = rangeParam(req);
    const body = await preparedBody(`decks:${range}`, async () => ({ decks: TOURNAMENTS_ENABLED ? await tournaments.decklists({ range }) : [] }));
    sendPrepared(req, res, body);
  } catch (err) {
    next(err);
  }
});
// Every player's place, name, record and legend (the Tournaments page's Show top 32 / Show all)
app.get('/api/tournaments/:tid/standings', async (req, res, next) => {
  try {
    const rows = await tournaments.standings(req.params.tid);
    if (!rows) return res.status(404).json({ error: 'Tournament not found' });
    res.json(rows);
  } catch (err) {
    next(err);
  }
});
app.get('/api/tournaments/:tid/decks', async (req, res, next) => {
  try {
    const decks = await tournaments.decks(req.params.tid);
    if (!decks) return res.status(404).json({ error: 'Tournament not found' });
    res.json(decks);
  } catch (err) {
    next(err);
  }
});
app.post('/api/tournaments/refresh', (req, res) => {
  if (!TOURNAMENTS_ENABLED) return res.status(400).json({ error: 'Add TOPDECK_API_KEY to .env (or remove UVS_ENABLED=false) to load tournaments' });
  runTournamentRefresh();
  tBodies.clear();
  res.status(202).json({ refreshing: true });
});
// TOURNAMENT_REFRESH_MINUTES (default 360): TopDeck allows 5 searches a minute, UVS is paced at about
// one request a second, and results change slowly
const TOURNAMENT_REFRESH_MS = (Number(process.env.TOURNAMENT_REFRESH_MINUTES) || 360) * 60 * 1000;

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
  checkRules();
  setInterval(checkRules, 24 * 60 * 60 * 1000).unref();
  console.log(`Refreshing cards${PRICES_ENABLED ? ' and prices' : ''} every ${REFRESH_INTERVAL_MS / 60000} minutes.`);
  setTimeout(() => {
    scheduledRefresh();
    setInterval(scheduledRefresh, REFRESH_INTERVAL_MS).unref();
    if (TOURNAMENTS_ENABLED) {
      runTournamentRefresh();
      setInterval(runTournamentRefresh, TOURNAMENT_REFRESH_MS).unref();
    }
  }, FIRST_REFRESH_DELAY_MS).unref();
  nextRefreshAt = new Date(Date.now() + FIRST_REFRESH_DELAY_MS).toISOString();
  bodies = buildBodies(cache);
});
