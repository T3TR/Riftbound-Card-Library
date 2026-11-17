// Minimal client for the public Riftcodex API (https://api.riftcodex.com).
// No longer the default card source (it stopped receiving regular updates); kept so
// it can be selected with CARD_SOURCE=riftcodex.

export const BASE_URL = 'https://api.riftcodex.com';
const USER_AGENT = 'riftbound-card-library (personal project)';
const PAGE_SIZE = 100; // API maximum
const REQUEST_DELAY_MS = 250;

export const INDEX_NAMES = [
  'domains',
  'card-types',
  'card-supertypes',
  'rarities',
  'keywords',
  'tags',
  'artists',
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJson(path, { retries = 3 } = {}) {
  const url = `${BASE_URL}${path}`;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      });
      if (!res.ok) {
        throw new Error(`GET ${url} failed: ${res.status} ${res.statusText}`);
      }
      return await res.json();
    } catch (err) {
      if (attempt >= retries) throw err;
      await sleep(REQUEST_DELAY_MS * 2 ** attempt);
    }
  }
}

/** Fetch every page of a paginated endpoint and return the concatenated items. */
async function fetchAllPages(path, { onPage } = {}) {
  const items = [];
  let page = 1;
  let pages = 1;
  do {
    const sep = path.includes('?') ? '&' : '?';
    const data = await getJson(`${path}${sep}page=${page}&size=${PAGE_SIZE}`);
    items.push(...data.items);
    pages = data.pages;
    onPage?.(page, pages, data.total);
    page++;
    if (page <= pages) await sleep(REQUEST_DELAY_MS);
  } while (page <= pages);
  return items;
}

export function fetchAllCards(options) {
  return fetchAllPages('/cards', options);
}

export function fetchAllSets() {
  return fetchAllPages('/sets');
}

/** Returns { domains: [...], 'card-types': [...], ... } */
export async function fetchIndexes() {
  const indexes = {};
  for (const name of INDEX_NAMES) {
    const data = await getJson(`/index/${name}`);
    indexes[name] = data.values;
    await sleep(REQUEST_DELAY_MS);
  }
  return indexes;
}

/**
 * Card source interface (see ../sync.js): fetch everything and return it in the
 * app's internal card shape. Riftcodex already uses that shape.
 */
export async function fetchCatalog({ log = console.log } = {}) {
  log(`Fetching from Riftcodex (${BASE_URL}) ...`);
  const cards = await fetchAllCards({
    onPage: (page, pages, total) => log(`  cards page ${page}/${pages} (${total} total)`),
  });
  const sets = await fetchAllSets();
  const indexes = await fetchIndexes();
  return { cards, sets, indexes, source: { name: 'Riftcodex', url: BASE_URL, fetchedAt: new Date().toISOString() } };
}
