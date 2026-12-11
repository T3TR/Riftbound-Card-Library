// Refreshes the card database into data/ at the repo root. Run with: npm run sync
//
// The source is chosen with the CARD_SOURCE environment variable:
//   riot       (default) Riot's card gallery via the riftbound-card-data scraper
//   riftcodex  the Riftcodex API (no longer updated regularly)
// Each source's fetchCatalog() returns { cards, sets, indexes, source } in the app's
// internal card shape.

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as riot from './sources/riot-scraper.js';
import * as riftcodex from './sources/riftcodex.js';
import { syncLanguageImages } from './sources/openrift.js';
import { applyCorrections, applyLegality, buildIndexes, loadCorrections, loadLegality } from './catalog.js';
import { landscapeImage, syncPromos } from './sources/promos.js';

const SOURCES = { riot, riftcodex };
export const CARD_SOURCE = process.env.CARD_SOURCE?.trim().toLowerCase() || 'riot';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../data');

const FILES = {
  cards: 'cards.json',
  sets: 'sets.json',
  indexes: 'indexes.json',
  meta: 'meta.json',
};

async function writeJson(name, value) {
  const file = path.join(DATA_DIR, name);
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify(value, null, 2), 'utf8');
  await rename(tmp, file); // swap in only once fully written
}

export async function runSync({ log = console.log, source = CARD_SOURCE } = {}) {
  const started = Date.now();
  const impl = SOURCES[source];
  if (!impl) throw new Error(`Unknown CARD_SOURCE "${source}" (expected: ${Object.keys(SOURCES).join(', ')})`);

  const { cards, sets, indexes: sourceIndexes, source: info } = await impl.fetchCatalog({ log });
  if (!cards?.length) throw new Error('The card source returned no cards; existing data was kept');

  // Fixes for Riot's mistakes (shared/card-corrections.json), before anything reads the domains
  const corrections = loadCorrections();
  const fixed = applyCorrections(cards, corrections);
  log(`Corrections: ${corrections?.cards?.length ?? 0} cards in shared/card-corrections.json (checked ${corrections?.checked ?? '?'}), ${fixed.printings} printings fixed`);
  if (fixed.riotFixed.length) log(`  Riot's data now matches these (their corrections can be removed): ${fixed.riotFixed.join(', ')}`);
  if (fixed.unmatched.length) log(`  Corrections that match no card: ${fixed.unmatched.join(', ')}`);
  const indexes = fixed.printings ? buildIndexes(cards) : sourceIndexes;

  // Ban list (shared/legality.json): applied to every printing by card name.
  const legality = loadLegality();
  const unmatched = applyLegality(cards, legality);
  const bannedPrintings = cards.filter((c) => c.bans.length).length;
  log(`Legality: ${legality?.bans?.length ?? 0} bans from shared/legality.json (checked ${legality?.checked ?? '?'}), ${bannedPrintings} printings affected`);
  if (unmatched.length) log(`  Bans that match no card: ${unmatched.join(', ')}`);

  // Promo and special-edition printings (OpenRift): extra printings of these cards, with the
  // card's corrected text and its ban status. Never fails the sync (the last ones are kept).
  let promoCount = 0;
  try {
    const promos = await syncPromos({ cards, log });
    // Each standard printing's OpenRift printings (normal and foil), for its prices
    for (const c of cards) if (promos.ids?.[c.id]) c.metadata = { ...(c.metadata ?? {}), openrift: promos.ids[c.id] };
    // Battlefields Riot serves turned on their side: OpenRift's landscape image of the same printing
    const turned = [];
    for (const c of cards) {
      const media = landscapeImage(c, promos.ids?.[c.id]);
      if (media) {
        c.media = media;
        turned.push(c.public_code);
      }
    }
    if (turned.length) log(`Images: ${turned.length} landscape cards with a portrait image from Riot use OpenRift's landscape one (${turned.join(', ')})`);
    if (promos.printings.length) {
      const known = new Set(cards.map((c) => c.id));
      const added = promos.printings.filter((p) => !known.has(p.id));
      cards.push(...added);
      promoCount = added.length;
      let order = sets.length;
      for (const s of promos.sets) {
        if (sets.some((x) => x.set_id === s.set_id)) continue;
        sets.push({ id: s.set_id, set_id: s.set_id, name: s.label, order: order++, card_count: 0, collector_number_max: null, promo: true });
      }
      for (const s of sets) s.card_count = cards.filter((c) => c.set?.set_id === s.set_id).length;
    }
  } catch (err) {
    log(`Promos failed: ${err.message}`);
  }
  const allIndexes = promoCount ? buildIndexes(cards) : indexes;

  const meta = {
    source: info?.name ?? source,
    sourceId: source,
    sourceUrl: info?.url ?? null,
    sourceFetchedAt: info?.fetchedAt ?? null,
    sourceOrigin: info?.origin ?? 'live',
    syncedAt: new Date().toISOString(),
    legalityChecked: legality?.checked ?? null,
    correctionsChecked: corrections?.checked ?? null,
    cardCount: cards.length,
    setCount: sets.length,
    promoCount,
  };

  await mkdir(DATA_DIR, { recursive: true });
  await writeJson(FILES.cards, cards);
  await writeJson(FILES.sets, sets);
  await writeJson(FILES.indexes, allIndexes);
  await writeJson(FILES.meta, meta);

  // Card images in other languages (OpenRift); never fails the sync
  try {
    await syncLanguageImages({ cards: cards.filter((c) => !c.metadata?.promo), log }); // promos have their own images
  } catch (err) {
    log(`Language images failed: ${err.message}`);
  }

  log(`Synced ${cards.length} cards and ${sets.length} sets in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  return meta;
}

/** Reads the cache; returns null if any file is missing. */
export async function loadCache() {
  try {
    const read = async (name) => JSON.parse(await readFile(path.join(DATA_DIR, name), 'utf8'));
    return {
      cards: await read(FILES.cards),
      sets: await read(FILES.sets),
      indexes: await read(FILES.indexes),
      meta: await read(FILES.meta),
    };
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

// Allow `node src/sync.js`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runSync().catch((err) => {
    console.error('Sync failed:', err);
    process.exit(1);
  });
}
