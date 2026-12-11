// Promo and special-edition printings, from OpenRift's catalog (https://openrift.app/developers).
// Riot's card gallery has none: no promo-stamped cards, no Nexus Night or Regional prizes, no
// Judge cards, no product exclusives (Secret Garden, K/DA Couture, T1 and Worlds bundles), and
// only the standard runes. OpenRift lists them all, each with where it came from.
//
// syncPromos() reads the catalog (one request, ETag-cached) and adds each promo printing as an
// extra printing of the card it belongs to: the card's text, type, domain and tags (corrections
// applied), its own art, number, finish and source. They're kept in data/promos.json, so a
// sync that finds the catalog unchanged (or OpenRift unreachable) keeps the last ones. Images
// aren't copied: the browser loads each from OpenRift when it's shown, like the Chinese images.
// OpenRift's plain foil versions of standard printings aren't printings of their own here: foil
// is a finish on a copy you own.
//
// A printing counts as a promo when OpenRift gives it a marker (a promo stamp, Summoner Circle,
// Judge, Regional Qualifier circle, serial number...) or a distribution channel (Nexus Night,
// Regional prize walls, release events, product bundles), or it's from one of OpenRift's
// supplemental sets that Riot's gallery doesn't have.

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cardNameKey as printingKey } from '../catalog.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../../data');
export const PROMOS_FILE = path.join(DATA_DIR, 'promos.json');
const OPENRIFT = 'https://openrift.app';
const USER_AGENT = 'rbdb (personal project)';
const VERSION = 4; // bump when what's kept from the catalog changes: it's read again in full

export const promoImageUrl = (imageId, size = 'full') => `${OPENRIFT}/media/cards/${imageId}-${size}.webp`;

const list = (v) => (Array.isArray(v) ? v : Object.values(v ?? {}));
/** The catalog's printings with their OpenRift ids (the catalog keys them by id). */
const printingsOf = (catalog) => {
  const v = catalog?.printings;
  return Array.isArray(v) ? v : Object.entries(v ?? {}).map(([id, p]) => ({ ...p, id: p.id ?? id }));
};
const plainCode = (code) => String(code ?? '').replace(/-EN$/i, '').toUpperCase();
/** A group of OpenRift printings of one printing in different finishes -> { normal, foil } ids (metal counts as foil). */
const finishIds = (printings) => ({
  normal: printings.find((x) => (x.finish ?? 'normal') === 'normal')?.id ?? null,
  foil: (printings.find((x) => x.finish === 'foil') ?? printings.find((x) => /^metal/.test(x.finish ?? '')))?.id ?? null,
});
/** OpenRift's image of a printing: the normal finish's, else any (for landscapeImage). */
const imageOf = (printings) => (printings.find((x) => (x.finish ?? 'normal') === 'normal')?.images?.[0] ?? printings.find((x) => x.images?.length)?.images[0])?.imageId ?? null;

/**
 * A landscape card (a battlefield) whose image is portrait: Riot's gallery has served some
 * battlefields (all of Spiritforged's, from December 2026) as the landscape card turned on its
 * side. Gives the card's media with OpenRift's landscape image of the same printing instead, or
 * null when it needn't or can't (no OpenRift image: Riot's is kept).
 */
export function landscapeImage(card, openrift) {
  const m = card.media ?? {};
  if (card.orientation !== 'landscape' || !(m.width < m.height) || !openrift?.image) return null;
  return { ...m, image_url: promoImageUrl(openrift.image), width: m.height, height: m.width, riot_image_url: m.image_url };
}

/**
 * Our standard printings' OpenRift printing ids, for their prices: { cardId: { normal, foil } },
 * plus OpenRift's image id (`image`) for landscape cards (see landscapeImage).
 * Matched by public code ("OGN-007a/298"); OpenRift's promo-stamped, event and product
 * printings aren't standard ones (they're promo printings of their own).
 */
export function openriftIds(catalog, cards) {
  const byCode = new Map();
  for (const p of printingsOf(catalog)) {
    if ((p.language && p.language !== 'EN') || p.markers?.length || p.distributionChannels?.length) continue;
    const code = plainCode(p.publicCode);
    if (!byCode.has(code)) byCode.set(code, []);
    byCode.get(code).push(p);
  }
  const out = {};
  for (const c of cards) {
    if (c.metadata?.promo) continue;
    const found = byCode.get(plainCode(c.public_code));
    if (!found) continue;
    const image = c.orientation === 'landscape' ? imageOf(found) : null; // only landscape cards may need it
    out[c.id] = { ...finishIds(found), ...(image ? { image } : {}) };
  }
  return out;
}
const title = (s) => String(s ?? '').replace(/(^|[\s-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
const slug = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const codeOf = (p) => String(p.shortCode ?? p.publicCode ?? '').split('/')[0].toUpperCase();

/**
 * Where a printing came from, in words: its channels ("Nexus Night · Spiritforged", "Regional
 * Qualifier · Unleashed Season · Prize Wall", "Secret Garden") and stamps ("Promo", "Judge",
 * "Summoner Circle"), or the set for a supplemental set's printing.
 */
export function sourceLabel(p, { channels, markers, set }) {
  const parts = [];
  for (const ref of p.distributionChannels ?? []) {
    const c = channels.get(ref.channel ?? ref.slug ?? ref);
    if (!c) continue;
    const path = [];
    for (let x = c, i = 0; x && i < 5; x = x.parentId ? channels.get(x.parentId) : null, i++) path.unshift(x.label);
    parts.push(path.filter((l, i) => l && !(i === 0 && path.length > 1 && /^tournaments?$/i.test(l))).join(' · '));
  }
  const stamps = (p.markers ?? []).map((m) => markers.get(m)?.label ?? title(m)).filter((l) => l && !(parts.length && /^promo$/i.test(l)));
  const label = [...new Set(parts)].join(', ');
  if (label && stamps.length) return `${label} (${stamps.join(', ')})`;
  return label || stamps.join(', ') || set?.name || 'Promo';
}

/** What makes a printing a promo (kept as metadata.promo_kinds): stamps, channels, supplemental. */
const kindsOf = (p, supplemental) => [...(p.markers ?? []), ...(p.distributionChannels ?? []).map((r) => r.channel ?? r.slug ?? r), ...(supplemental ? ['product'] : [])];

/**
 * The promo printings for our cards, in the app's card shape: { printings, sets, stats }.
 * `cards` are ours (Riot's, corrections applied); a promo takes its card's text and
 * classification from our base printing of that card (matched by name, preferring the same
 * set). `sets`: OpenRift's supplemental sets the promos belong to and we don't have.
 * `stats`: counts by type and channel kind, foil-only, what didn't match a card, and what was left
 * out for having no image on OpenRift (noImage).
 */
export function buildPromoPrintings(catalog, cards) {
  const sets = new Map(list(catalog?.sets).map((s) => [s.id, s]));
  const channels = new Map();
  for (const c of list(catalog?.distributionChannels)) {
    channels.set(c.slug, c);
    channels.set(c.id, c);
  }
  const markers = new Map(list(catalog?.markers).map((m) => [m.slug, m]));
  const oCards = catalog?.cards ?? {};
  const cardById = new Map(Array.isArray(oCards) ? oCards.map((c) => [c.id, c]) : Object.entries(oCards));
  const ourSets = new Set(cards.map((c) => c.set?.set_id));
  const setLabels = new Map(cards.map((c) => [c.set?.set_id, c.set?.label]));
  const ourCodes = new Set(cards.map((c) => String(c.public_code ?? '').split('/')[0].toUpperCase()));
  // Our base printing of each card, by name key (the standard art; the earliest set)
  const bases = new Map();
  for (const c of cards) {
    if (c.metadata?.promo) continue;
    const m = c.metadata ?? {};
    const variant = m.alternate_art || m.overnumbered || m.signature || m.special;
    const k = printingKey(c.name);
    const list = bases.get(k) ?? [];
    list.push({ c, variant });
    bases.set(k, list);
  }
  const byCode = new Map();
  for (const c of cards) {
    const code = String(c.public_code ?? '').split('/')[0].toUpperCase();
    if (!c.metadata?.promo && !byCode.has(code)) byCode.set(code, c);
  }
  // Our printing of the same number, else the card by name. OpenRift names legends and
  // signature cards by their title alone ("Daughter of the Void", "Tibbers"), with the champion
  // as a tag: we call them "Kai'Sa - Daughter of the Void", "Tibbers - Annie", "Highlander - Yi".
  const baseFor = (card, code, setSlug) => {
    const name = String(card?.name ?? '').replace(/,s*Starter$/i, '');
    const tag = String(card?.tags?.[0] ?? '').replace(/[’‘]/g, "'");
    const keys = [name, tag && `${tag} ${name}`, tag && `${name} ${tag}`, tag && `${name} ${tag.split(' ').pop()}`].filter(Boolean);
    for (const k of keys) {
      const all = bases.get(printingKey(k)) ?? [];
      const plain = all.filter((x) => !x.variant);
      const pool = plain.length ? plain : all;
      const hit = pool.find((x) => x.c.set?.set_id === setSlug) ?? pool[0];
      if (hit) return hit.c;
    }
    const same = byCode.get(code);
    return same && !same.metadata?.alternate_art && !same.metadata?.overnumbered && !same.metadata?.signature ? same : same ?? null;
  };

  // Promo printings, finishes merged: one printing per card, art, stamps, channels and set
  const groups = new Map();
  const stats = { printings: 0, foilOnly: 0, withImage: 0, byType: {}, byKind: {}, noCard: [], noImage: [], skippedFoilTwins: 0 };
  for (const p of printingsOf(catalog)) {
    if (p.language && p.language !== 'EN') continue;
    const set = sets.get(p.setId);
    const setSlug = set?.slug ?? '';
    const supplemental = set?.setType === 'supplemental' && !ourSets.has(setSlug);
    const promo = (p.markers?.length ?? 0) > 0 || (p.distributionChannels?.length ?? 0) > 0 || supplemental;
    if (!promo) {
      if (ourCodes.has(codeOf(p))) stats.skippedFoilTwins++; // a standard printing (normal or foil) Riot has
      continue;
    }
    const metal = /^metal/.test(p.finish ?? '') ? p.finish : 'std';
    const key = [p.cardId, setSlug, codeOf(p), p.artVariant, p.isSigned, p.isOvernumbered, [...(p.markers ?? [])].sort(), kindsOf(p, false).sort(), metal].join('|');
    const g = groups.get(key) ?? { printings: [], set, setSlug, supplemental };
    g.printings.push(p);
    groups.set(key, g);
  }

  const printings = [];
  const ids = new Set();
  const extraSets = new Map();
  for (const g of groups.values()) {
    // The foil (or metal) printing's details, the normal one's if that's all there is
    const finishes = new Set(g.printings.map((p) => p.finish ?? 'normal'));
    const p = g.printings.find((x) => x.finish !== 'normal') ?? g.printings[0];
    const card = cardById.get(p.cardId);
    const base = card ? baseFor(card, codeOf(p), g.setSlug) : null;
    if (!base) {
      stats.noCard.push(`${codeOf(p)} ${card?.name ?? p.printedName ?? '?'}`);
      continue;
    }
    // No image on OpenRift (e.g. the Metal editions): left out, so no promo shows another
    // printing's art. It comes in on a later sync once OpenRift has one.
    const imageId = (p.images?.[0] ?? g.printings.find((x) => x.images?.length)?.images[0])?.imageId ?? null;
    if (!imageId) {
      stats.noImage.push(`${codeOf(p)} ${base.name}`);
      continue;
    }
    const label = sourceLabel(p, { channels, markers, set: g.set });
    const metal = /^metal/.test(p.finish ?? '');
    const kinds = kindsOf(p, g.supplemental);
    // A stable id: the base card, then what the printing is (stamps, channels, art, finish, set)
    let id = `${base.id}-${slug([g.supplemental ? g.setSlug : '', ...kinds.filter((k) => k !== 'product'), p.artVariant !== 'normal' ? p.artVariant : '', p.isSigned ? 'signed' : '', metal ? p.finish : ''].filter(Boolean).join('-')) || 'promo'}`;
    for (let i = 2; ids.has(id); i++) id = `${id.replace(/-\d+$/, '')}-${i}`;
    ids.add(id);
    const foilOnly = !finishes.has('normal');
    const type = base.classification?.type ?? null;
    if (g.supplemental && !extraSets.has(g.setSlug)) extraSets.set(g.setSlug, { set_id: g.setSlug, label: g.set?.name ?? g.setSlug, promo: true });
    printings.push({
      ...base,
      id,
      riftbound_id: id,
      name: `${base.name.replace(/\s*\([^)]*\)\s*$/, '')} (${metal ? 'Metal' : 'Promo'})`,
      public_code: String(p.publicCode ?? base.public_code ?? '').replace(/-EN$/i, ''),
      collector_number: base.collector_number,
      set: g.supplemental ? { set_id: g.setSlug, label: g.set?.name ?? g.setSlug } : (setLabels.has(g.setSlug) ? { set_id: g.setSlug, label: setLabels.get(g.setSlug) } : base.set),
      media: {
        ...(base.media ?? {}),
        image_url: promoImageUrl(imageId),
        artist: p.artist ?? base.media?.artist ?? null,
        artists: p.artist ? [p.artist] : base.media?.artists ?? [],
      },
      metadata: {
        ...(base.metadata ?? {}),
        alternate_art: p.artVariant === 'altart' || Boolean(base.metadata?.alternate_art && p.artVariant !== 'normal'),
        special: p.artVariant === 'ultimate',
        signature: Boolean(p.isSigned),
        overnumbered: Boolean(p.isOvernumbered),
        promo: true,
        promo_label: label,
        promo_kinds: kinds,
        foil_only: foilOnly,
        finish: metal ? p.finish : foilOnly ? 'foil' : 'normal',
        source: { name: 'OpenRift', url: `${OPENRIFT}/cards/${card?.slug ?? ''}`, printing: p.publicCode ?? null },
        openrift: finishIds(g.printings), // its OpenRift printings, for prices
      },
      bans: base.bans ?? [],
    });
    stats.printings++;
    if (foilOnly) stats.foilOnly++;
    if (imageId) stats.withImage++;
    stats.byType[type] = (stats.byType[type] ?? 0) + 1;
    for (const k of kinds) {
      const c = channels.get(k);
      const kind = c ? (c.kind ?? 'channel') : markers.has(k) ? 'stamp' : k;
      stats.byKind[kind] = (stats.byKind[kind] ?? 0) + 1;
    }
  }
  printings.sort((a, b) => a.id.localeCompare(b.id));
  return { printings, sets: [...extraSets.values()], stats };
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
 * The promo printings for this sync: from OpenRift's catalog when it has changed (or our cards
 * have), else the last ones from data/promos.json. Never throws for network problems.
 * Returns { printings, sets, ids, status, stats }: `ids` are our standard printings' OpenRift printing
 * ids (openriftIds), for prices.
 */
export async function syncPromos({ cards, log = console.log, fetchImpl = fetch, file = PROMOS_FILE, now = () => new Date() } = {}) {
  const prev = await readJson(file);
  const cardsKey = `${cards.length}`;
  const kept = (status) => ({ printings: prev?.printings ?? [], sets: prev?.sets ?? [], ids: prev?.ids ?? {}, status, stats: prev?.stats ?? null });
  let res;
  try {
    res = await fetchImpl(`${OPENRIFT}/api/v1/catalog?langs=EN`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...(prev?.etag && prev?.cardsKey === cardsKey && prev?.version === VERSION ? { 'If-None-Match': prev.etag } : {}) },
      signal: AbortSignal.timeout(90_000),
    });
  } catch (err) {
    log(`Promos: OpenRift unreachable (${err.message}); keeping the last ${prev?.printings?.length ?? 0}`);
    return kept('offline');
  }
  if (res.status === 304) {
    log(`Promos: OpenRift unchanged, ${prev?.printings?.length ?? 0} promo printings`);
    return kept('unchanged');
  }
  if (!res.ok) {
    log(`Promos: OpenRift HTTP ${res.status}; keeping the last ${prev?.printings?.length ?? 0}`);
    return kept('error');
  }
  const catalog = await res.json();
  const { printings, sets, stats } = buildPromoPrintings(catalog, cards);
  const ids = openriftIds(catalog, cards);
  const body = { version: VERSION, source: `${OPENRIFT}/developers`, fetchedAt: now().toISOString(), etag: res.headers?.get?.('etag') ?? null, cardsKey, stats, sets, ids, printings };
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, JSON.stringify(body, null, 2), 'utf8');
  await rename(`${file}.tmp`, file);
  log(`Promos: ${printings.length} promo printings from OpenRift (${stats.foilOnly} foil only; ${stats.noImage.length} left out until OpenRift has their image${stats.noCard.length ? `, ${stats.noCard.length} match no card` : ''})`);
  return { printings, sets, ids, status: 'updated', stats };
}
