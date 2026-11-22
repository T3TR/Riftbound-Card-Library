// Card images in other languages, from OpenRift (https://openrift.app/developers): a free card
// database with no API key. Riot's own gallery only has English (and some Chinese and Korean)
// images; OpenRift has Simplified Chinese for nearly every card up to Radiance.
//
// syncLanguageImages() downloads OpenRift's catalog (only the languages we use, with ETag
// caching, so an unchanged catalog costs one small request) and keeps a small map in
// data/images-<lang>.json: our card id -> OpenRift image id. The images themselves are not
// downloaded or mirrored (OpenRift asks for that): the browser loads each one from OpenRift
// when it's shown, at /media/cards/<imageId>-<size>.webp (120w, 240w, 400w or full).
// English stays the only source of card text and data.

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../../data');
export const OPENRIFT = 'https://openrift.app';
const USER_AGENT = 'riftbound-card-library/1.0 (personal collection app)';

/**
 * The languages a collection copy can be in, besides English (the default). `openrift` is
 * OpenRift's language code; `tag` the badge on a copy in that language. Adding a language is
 * one entry here (and its images sync with the rest).
 */
export const LANGUAGES = {
  'zh-CN': { label: 'Simplified Chinese', openrift: 'SC', tag: 'ZH' },
};

export const imagesFile = (lang, dir = DATA_DIR) => path.join(dir, `images-${lang.toLowerCase()}.json`);

/** An OpenRift image URL at a size (120w, 240w, 400w or full). */
export const imageUrl = (imageId, size = '400w') => `${OPENRIFT}/media/cards/${imageId}-${size}.webp`;

/** A printing's public code without OpenRift's language suffix: "VEN-001/166-SC" -> "VEN-001/166". */
export const baseCode = (publicCode, code) => String(publicCode ?? '').replace(new RegExp(`-${code}$`), '');

/**
 * Our card id -> OpenRift image id for one language: { images, stats }. A printing matches the
 * card with the same public code (set, collector number and variant suffix, e.g. OGN-007a/298
 * for an alt art or OGN-299* for a signature). When a card has several printings in that
 * language (normal and foil, promo stamps) the plainest one wins: no markers, normal finish,
 * then OpenRift's own order. `stats`: per set, our cards and how many matched, plus the
 * language's printings with an image that match none of our cards.
 */
export function mapLanguageImages(catalog, cards, code) {
  const printings = Array.isArray(catalog?.printings) ? catalog.printings : Object.values(catalog?.printings ?? {});
  const setSlug = new Map((catalog?.sets ?? []).map((s) => [s.id, s.slug]));
  const byCode = new Map(cards.map((c) => [c.public_code, c.id]));
  const rank = (p) => [p.markers?.length ? 1 : 0, p.finish === 'normal' ? 0 : 1, p.canonicalRank ?? 0];
  const better = (a, b) => {
    const x = rank(a);
    const y = rank(b);
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  };
  const best = new Map(); // our id -> printing
  const unmatched = new Set();
  for (const p of printings) {
    if (p.language !== code || !p.images?.length) continue;
    const id = byCode.get(baseCode(p.publicCode, code));
    if (!id) {
      unmatched.add(`${setSlug.get(p.setId) ?? '?'} ${p.publicCode}`);
      continue;
    }
    const prev = best.get(id);
    if (!prev || better(p, prev) < 0) best.set(id, p);
  }
  const images = Object.fromEntries([...best].map(([id, p]) => [id, p.images[0].imageId]));
  const perSet = {};
  for (const c of cards) {
    const s = c.set?.set_id ?? c.id.split('-')[0].toUpperCase();
    perSet[s] ??= { cards: 0, matched: 0 };
    perSet[s].cards++;
    if (images[c.id]) perSet[s].matched++;
  }
  return { images, stats: { matched: best.size, cards: cards.length, perSet, unmatched: [...unmatched].sort() } };
}

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

/**
 * Refresh data/images-<lang>.json for every language in LANGUAGES from OpenRift's catalog.
 * Never throws for network problems (the English images still work): returns what happened.
 */
export async function syncLanguageImages({ cards, log = console.log, fetchImpl = fetch, dir = DATA_DIR, now = () => new Date() } = {}) {
  const langs = Object.entries(LANGUAGES);
  const codes = langs.map(([, l]) => l.openrift).join(',');
  const prev = await readJson(imagesFile(langs[0][0], dir));
  const sameCards = prev?.cardCount === cards.length; // new cards: map again even if the catalog didn't change
  let res;
  try {
    res = await fetchImpl(`${OPENRIFT}/api/v1/catalog?langs=${codes}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...(prev?.etag && sameCards ? { 'If-None-Match': prev.etag } : {}) },
      signal: AbortSignal.timeout(60_000),
    });
  } catch (err) {
    log(`Language images: OpenRift unreachable (${err.message}); keeping the last copy`);
    return { status: 'offline' };
  }
  if (res.status === 304) {
    log('Language images: OpenRift unchanged');
    return { status: 'unchanged' };
  }
  if (!res.ok) {
    log(`Language images: OpenRift HTTP ${res.status}; keeping the last copy`);
    return { status: 'error', message: `HTTP ${res.status}` };
  }
  const catalog = await res.json();
  const etag = res.headers?.get?.('etag') ?? null;
  await mkdir(dir, { recursive: true });
  const summary = {};
  for (const [lang, info] of langs) {
    const { images, stats } = mapLanguageImages(catalog, cards, info.openrift);
    const file = imagesFile(lang, dir);
    const body = { lang, label: info.label, source: `${OPENRIFT}/developers`, fetchedAt: now().toISOString(), etag, cardCount: cards.length, stats, images };
    await writeFile(`${file}.tmp`, JSON.stringify(body), 'utf8');
    await rename(`${file}.tmp`, file);
    summary[lang] = stats.matched;
    log(`Language images: ${info.label}, ${stats.matched} of ${cards.length} cards (${stats.unmatched.length} OpenRift printings match none of ours)`);
  }
  return { status: 'updated', matched: summary };
}

/** What the page gets: { languages: [{ code, label, tag, count }], images: { lang: { id: imageId } } }. */
export async function languagePayload(dir = DATA_DIR) {
  const languages = [{ code: 'en', label: 'English', tag: null, count: null }];
  const images = {};
  for (const [lang, info] of Object.entries(LANGUAGES)) {
    const data = await readJson(imagesFile(lang, dir));
    languages.push({ code: lang, label: info.label, tag: info.tag, count: data ? Object.keys(data.images).length : 0 });
    images[lang] = data?.images ?? {};
  }
  return { base: `${OPENRIFT}/media/cards/`, credit: { name: 'OpenRift', url: `${OPENRIFT}` }, languages, images };
}

// `npm run sync:languages`: just the language images, from the cards already synced
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cards = JSON.parse(await readFile(path.join(DATA_DIR, 'cards.json'), 'utf8'));
  const r = await syncLanguageImages({ cards });
  console.log(`Language images: ${r.status}${r.matched ? ` ${JSON.stringify(r.matched)}` : ''}`);
}
