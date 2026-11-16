// Downloads the full card database from Riftcodex into data/ at the repo root.
// Run with: npm run sync

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE_URL, fetchAllCards, fetchAllSets, fetchIndexes } from './riftcodex.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.resolve(__dirname, '../../data');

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

export async function runSync({ log = console.log } = {}) {
  const started = Date.now();
  log(`Syncing from ${BASE_URL} ...`);

  const cards = await fetchAllCards({
    onPage: (page, pages, total) => log(`  cards page ${page}/${pages} (${total} total)`),
  });
  const sets = await fetchAllSets();
  const indexes = await fetchIndexes();

  const meta = {
    source: BASE_URL,
    syncedAt: new Date().toISOString(),
    cardCount: cards.length,
    setCount: sets.length,
  };

  await mkdir(DATA_DIR, { recursive: true });
  await writeJson(FILES.cards, cards);
  await writeJson(FILES.sets, sets);
  await writeJson(FILES.indexes, indexes);
  await writeJson(FILES.meta, meta);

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
