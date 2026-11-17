// Card source: Riot's public card gallery, via the riftbound-card-data scraper
// (https://github.com/Dystorted888/riftbound-card-data), vendored as a git submodule
// at vendor/riftbound-card-data.
//
// fetchCatalog():
//   1. updates the submodule to its latest commit (skipped quietly when offline)
//   2. runs the scraper's own refresh() into data/raw/riot-cards.json. refresh() keeps
//      its safety checks (no large count drops, no vanished sets, no conflicting IDs).
//      While it downloads, we keep a copy of each raw row to recover two fields the
//      scraper drops: Gear `effect` text and `mightBonus` (data/raw/riot-extras.json).
//   3. if that fails, falls back to the last good data/raw copy, then to the snapshot
//      committed in the submodule
//   4. maps the result to the app's internal card shape (mapCatalog)

import { execFile } from 'node:child_process';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIndexes } from '../catalog.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../..');
export const VENDOR_DIR = path.join(ROOT, 'vendor/riftbound-card-data');
export const RAW_DIR = path.join(ROOT, 'data/raw');
const RAW_CATALOG = path.join(RAW_DIR, 'riot-cards.json');
const RAW_EXTRAS = path.join(RAW_DIR, 'riot-extras.json');
const SUBMODULE = 'vendor/riftbound-card-data';
const USER_AGENT = 'riftbound-card-library (personal project)';

// Riot's set feed has no release dates. Known sets in release order; any new set
// is placed after these (newest last).
export const SET_ORDER = ['OGN', 'OGS', 'SFD', 'UNL', 'VEN', 'RAD'];

// ---------------------------------------------------------------------------------
// Mapping (pure, unit-tested)
// ---------------------------------------------------------------------------------

/** Riot's gallery ID -> the scraper's card ID (lowercase, "-star-" -> "*-"). */
export const toCardId = (galleryId) => String(galleryId).toLowerCase().replace(/-star-/g, '*-');

function htmlToText(html) {
  return String(html || '')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&(apos|#39);/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

/** What we keep from a raw gallery row that the scraper's normalizer drops. */
export function extractExtras(rawRow) {
  const effect = rawRow.effect?.richText?.body || null;
  const bonus = Number(rawRow.mightBonus?.value?.id);
  return {
    // The scraper uses `effect` only when there is no `text`; keep it when both exist.
    effect: rawRow.text?.richText?.body && effect ? effect : null,
    mightBonus: Number.isFinite(bonus) ? bonus : null,
  };
}

/**
 * Display name in the "Champion - Title" style the app uses.
 * Riot names Legends by title only ("Loose Cannon", champion in the tags); the
 * champion comes from the one tag that names a Champion unit. A Legend subtitle
 * (e.g. "Starter") becomes a printing suffix: "Annie - Dark Child (Starter)".
 */
export function displayName(card, championNames) {
  if (card.type === 'Legend') {
    const champion = card.tags?.find((t) => championNames.has(t));
    const base = champion ? `${champion} - ${card.name}` : card.name;
    return card.subtitle ? `${base} (${card.subtitle})` : base;
  }
  return card.display_name || card.name;
}

/**
 * Which kind of printing this is. A printing is the card's standard (base) printing
 * only if it is none of the kinds below. The scraper's flags come from Riot's IDs,
 * codes and explicit flags; where they are missing we derive them from the code:
 *
 *   signature     scraper flag, or a star in the code (OGN-301 star, id ogn-301*-298)
 *   overnumbered  scraper flag, or collector number above the set total   OGN-301/298
 *   alternate_art scraper flag ("a" suffix: OGN-030a/298), or
 *                 a special "SP" code (RAD-SP1/005: Showcase champion art that Riot
 *                 does not flag), or Showcase rarity on an otherwise unflagged
 *                 printing (every Showcase printing is a variant art)
 *   special       the "SP" codes above (kept so the detail panel can name them)
 *
 * Rune codes (RAD-R01) and token codes (UNL-T01) are standard printings; their
 * "a" versions (RAD-R01a) are alternate art.
 */
export function classifyPrinting(card) {
  const code = String(card.public_code ?? card.id ?? '').toUpperCase();
  const flags = card.printing ?? {};
  const normal = code.match(/^[A-Z0-9]+-(\d+)[A*]?\/(\d+)$/); // SET-NNN/TOTAL with optional a / *
  const special = /-SP\d+(\/|$)/.test(code);
  const signature = Boolean(flags.signature) || code.includes('*');
  const overnumbered = Boolean(flags.overnumbered) || (normal ? Number(normal[1]) > Number(normal[2]) : false);
  const alternate_art =
    Boolean(flags.alternate_art) || special || (card.rarity === 'Showcase' && !signature && !overnumbered);
  return { alternate_art, overnumbered, signature, special };
}

/** One scraper card -> the app's internal card shape (the same shape Riftcodex used). */
export function mapCard(card, { championNames, extras = {} }) {
  const extra = extras[card.id] ?? {};
  const rich = [card.text?.rich, extra.effect].filter(Boolean).join('');
  const plain = [card.text?.plain, extra.effect ? htmlToText(extra.effect) : null].filter(Boolean).join('\n');
  const artists = card.image?.artists ?? [];
  const kind = classifyPrinting(card);
  return {
    id: card.id,
    name: displayName(card, championNames),
    riftbound_id: card.id,
    public_code: card.public_code,
    collector_number: card.collector_number,
    attributes: {
      energy: card.attributes?.energy ?? null,
      might: card.attributes?.might ?? null,
      power: card.attributes?.power ?? null,
      might_bonus: extra.mightBonus ?? null,
    },
    classification: {
      type: card.type ?? null,
      supertype: card.supertype ?? null,
      rarity: card.rarity ?? null,
      domain: card.domains ?? [],
    },
    text: { rich, plain, flavour: null }, // Riot's gallery feed has no flavour text
    set: { set_id: card.set.id, label: card.set.name },
    media: {
      image_url: card.image?.url ?? null,
      width: card.image?.width ?? null,
      height: card.image?.height ?? null,
      artist: artists.join(', ') || null,
      artists,
      accessibility_text: card.image?.alt ?? null,
    },
    tags: card.tags ?? [],
    orientation: card.orientation ?? 'portrait',
    metadata: { ...kind, subtitle: card.subtitle ?? null },
  };
}

export function mapSets(rawSets = [], cards = []) {
  const counts = new Map();
  for (const c of cards) counts.set(c.set.set_id, (counts.get(c.set.set_id) ?? 0) + 1);
  const rank = (id) => (SET_ORDER.includes(id) ? SET_ORDER.indexOf(id) : SET_ORDER.length);
  return [...rawSets]
    .sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id))
    .map((s, order) => ({
      id: s.id,
      set_id: s.id,
      name: s.name,
      order,
      card_count: counts.get(s.id) ?? 0,
      collector_number_max: s.collector_number_max ?? null,
    }));
}

/** The scraper's whole catalog (+ extras) -> { cards, sets, indexes }. Duplicate IDs are dropped. */
export function mapCatalog(catalog, extras = {}) {
  const unique = new Map();
  for (const card of catalog.cards ?? []) if (!unique.has(card.id)) unique.set(card.id, card);
  const raw = [...unique.values()];
  const championNames = new Set(raw.filter((c) => c.supertype === 'Champion').map((c) => c.name));
  const cards = raw.map((c) => mapCard(c, { championNames, extras }));
  return { cards, sets: mapSets(catalog.sets, cards), indexes: buildIndexes(cards) };
}

// ---------------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------------

function git(args) {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd: ROOT, timeout: 60_000, windowsHide: true }, (err, stdout, stderr) =>
      err ? reject(new Error((stderr || err.message).trim())) : resolve(stdout.trim()),
    );
  });
}

async function updateSubmodule(log) {
  try {
    await git(['submodule', 'update', '--init', '--remote', SUBMODULE]);
    log(`  scraper at ${await git(['-C', SUBMODULE, 'log', '-1', '--format=%h %cs %s'])}`);
  } catch (err) {
    log(`  could not update the scraper submodule (${err.message.split('\n')[0]}); using the copy on disk`);
  }
}

/** Load the scraper's lib/gallery.js fresh (it may have just been updated). */
function loadGallery() {
  const require = createRequire(import.meta.url);
  const file = path.join(VENDOR_DIR, 'lib/gallery.js');
  delete require.cache[require.resolve(file)];
  return require(file);
}

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

async function writeJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify(value, null, 2), 'utf8');
  await rename(tmp, file);
}

/** Run the scraper's refresh(), capturing raw card rows to recover dropped fields. */
async function scrape(log) {
  const { refresh } = loadGallery();
  const rawRows = new Map();
  let pages = 0;
  const fetcher = async (url, options = {}) => {
    const res = await fetch(url, { ...options, headers: { ...options.headers, 'User-Agent': USER_AGENT } });
    if (!res.ok || !String(url).includes('riftbound_gallery_cards')) return res;
    const body = await res.json();
    for (const row of body.data ?? []) if (row?.id) rawRows.set(row.id, row);
    log(`  cards page ${++pages} (${rawRows.size} of ${body.metadata?.totalItems ?? '?'})`);
    return { ok: true, status: res.status, json: async () => body };
  };
  await mkdir(RAW_DIR, { recursive: true });
  const catalog = await refresh(RAW_CATALOG, { fetcher });
  const extras = {};
  for (const row of rawRows.values()) {
    const e = extractExtras(row);
    if (e.effect || e.mightBonus !== null) extras[toCardId(row.id)] = e;
  }
  await writeJson(RAW_EXTRAS, extras);
  return { catalog, extras };
}

export async function fetchCatalog({ log = console.log } = {}) {
  log('Fetching from Riot\'s card gallery via riftbound-card-data ...');
  await updateSubmodule(log);

  let catalog;
  let extras;
  let origin;
  try {
    ({ catalog, extras } = await scrape(log));
    origin = 'live';
  } catch (err) {
    log(`  scraper refresh failed: ${err.message}`);
    catalog = await readJson(RAW_CATALOG);
    extras = (await readJson(RAW_EXTRAS)) ?? {};
    origin = 'last good download';
    if (!catalog) {
      catalog = await readJson(path.join(VENDOR_DIR, 'data/cards.json'));
      extras = {};
      origin = 'snapshot committed in the scraper repo';
    }
    if (!catalog) throw new Error(`No card data available: ${err.message}`);
    log(`  using the ${origin} (${catalog.fetched_at})`);
  }

  const mapped = mapCatalog(catalog, extras);
  return {
    ...mapped,
    source: {
      name: 'Riot card gallery (riftbound-card-data)',
      url: catalog.source?.page ?? 'https://playriftbound.com/en-us/card-gallery/',
      fetchedAt: catalog.fetched_at,
      origin,
    },
  };
}
