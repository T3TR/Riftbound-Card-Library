// Helpers shared by the card sources: build the index lists (domains, types, ...)
// from the cards themselves, and apply the ban list, in the app's internal card shape.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LEGALITY_PATH = path.resolve(__dirname, '../../shared/legality.json');
const CORRECTIONS_PATH = path.resolve(__dirname, '../../shared/card-corrections.json');

export const DOMAIN_ORDER = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order', 'Colorless'];
export const TYPE_ORDER = ['Unit', 'Spell', 'Gear', 'Legend', 'Battlefield', 'Rune'];
const SUPERTYPE_ORDER = ['Champion', 'Signature', 'Basic', 'Token'];
export const RARITY_ORDER = ['Common', 'Uncommon', 'Rare', 'Epic', 'Showcase', 'Promo'];

function distinct(cards, getValues, order) {
  const seen = new Set();
  for (const card of cards) {
    for (const v of [].concat(getValues(card) ?? [])) {
      if (v !== null && v !== undefined && v !== '') seen.add(v);
    }
  }
  const values = [...seen];
  if (!order) return values.sort((a, b) => String(a).localeCompare(String(b)));
  const rank = (v) => (order.indexOf(v) === -1 ? order.length : order.indexOf(v));
  return values.sort((a, b) => rank(a) - rank(b) || String(a).localeCompare(String(b)));
}

/** Same keys as the Riftcodex /index endpoints, so the client can use either. */
export function buildIndexes(cards) {
  return {
    domains: distinct(cards, (c) => c.classification?.domain, DOMAIN_ORDER),
    'card-types': distinct(cards, (c) => c.classification?.type, TYPE_ORDER),
    'card-supertypes': distinct(cards, (c) => c.classification?.supertype, SUPERTYPE_ORDER),
    rarities: distinct(cards, (c) => c.classification?.rarity, RARITY_ORDER),
    tags: distinct(cards, (c) => c.tags),
    artists: distinct(cards, (c) => c.media?.artists ?? c.media?.artist),
  };
}

/** Card name -> matching key: "Draven, Vanquisher" and "Draven - Vanquisher (Alternate Art)" -> "draven vanquisher". */
export function cardNameKey(name = '') {
  return String(name)
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/[‘’]/g, "'")
    .toLowerCase()
    .replace(/[,\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function loadLegality(file = LEGALITY_PATH) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

/**
 * Attach `card.bans` to every printing of each banned card (matched by name, so
 * alternate arts and other printings are covered too):
 *   [{ format: 'standard', formatLabel: 'Standard Constructed', effective: '2026-03-31', source: url }]
 * Cards that aren't banned get an empty list. Whether a ban is in force is decided
 * when the card is shown, from `effective`, so announced bans switch on by themselves.
 * Returns the ban entries that matched no card, so they can be reported.
 */
export function applyLegality(cards, legality = loadLegality()) {
  const byKey = new Map();
  for (const ban of legality?.bans ?? []) {
    const key = cardNameKey(ban.match ?? ban.name);
    const source = legality.sources?.[ban.source] ?? ban.source ?? null;
    const list = byKey.get(key) ?? [];
    for (const format of ban.formats ?? ['standard']) {
      list.push({ format, formatLabel: legality.formats?.[format] ?? format, effective: ban.effective ?? null, source });
    }
    byKey.set(key, list);
  }
  const used = new Set();
  for (const card of cards) {
    const key = cardNameKey(card.name);
    const bans = byKey.get(key) ?? [];
    if (bans.length) used.add(key);
    card.bans = bans.map((b) => ({ ...b }));
  }
  return (legality?.bans ?? []).filter((b) => !used.has(cardNameKey(b.match ?? b.name))).map((b) => b.name);
}

// --- Corrections to Riot's data (shared/card-corrections.json) ---------------------------------

export function loadCorrections(file = CORRECTIONS_PATH) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

const sameList = (a = [], b = []) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Fix the fields Riot's feed gets wrong, on every printing of each listed card (matched
 * by name, and by set when the entry names one): `domain`, and `type`, `supertype` and
 * `tags` where given (tags fill in a card without any, or replace Riot's when they're still what
 * `riot.tags` recorded). Returns { printings, unmatched: [names], riotFixed: [names] }:
 * how many printings changed, entries that matched no card, and entries where Riot's
 * own data already says the same (so the entry can be removed).
 */
export function applyCorrections(cards, corrections = loadCorrections()) {
  const byKey = new Map((corrections?.cards ?? []).map((e) => [cardNameKey(e.name), e]));
  const matched = new Set();
  const differs = new Set();
  let printings = 0;
  for (const card of cards) {
    const e = byKey.get(cardNameKey(card.name));
    if (!e || (e.set && card.set?.set_id !== e.set)) continue;
    matched.add(e);
    const cls = (card.classification ??= {});
    let changed = false;
    if (e.domain && !sameList(cls.domain, e.domain)) {
      cls.domain = [...e.domain];
      changed = true;
    }
    for (const field of ['type', 'supertype']) {
      if (e[field] !== undefined && cls[field] !== e[field]) {
        cls[field] = e[field];
        changed = true;
      }
    }
    // Tags: fills in missing ones, or replaces what Riot gave when the entry was written (riot.tags);
    // if Riot's tags have changed since, Riot's are kept
    const sorted = (t = []) => [...t].sort();
    if (e.tags && !sameList(card.tags, e.tags) && (!card.tags?.length || (e.riot?.tags?.length && sameList(sorted(card.tags), sorted(e.riot.tags))))) {
      card.tags = [...e.tags];
      changed = true;
    }
    if (changed) {
      printings++;
      differs.add(e);
    }
  }
  const entries = corrections?.cards ?? [];
  return {
    printings,
    unmatched: entries.filter((e) => !matched.has(e)).map((e) => e.name),
    riotFixed: entries.filter((e) => matched.has(e) && !differs.has(e)).map((e) => e.name),
  };
}
