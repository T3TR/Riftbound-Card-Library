// The Library: saved decks and groups, one JSON file each (git-ignored with the rest
// of data/):
//   data/decks/<id>.json   { "name", "tags": [], "legend", "champion", "battlefields": [], "runes": [], "main": [], "sideboard": [], "createdAt" }
//   data/groups/<id>.json  { "name", "type": "combo" | "synergy", "tags": [], "cards": [], "createdAt" }
// Only a name, a deck's own tags and card ids, plus when it was created (files saved
// before createdAt existed use the file's creation time). Copies repeat the id; ids are printing ids, so the chosen
// printing (alternate art, overnumbered, signature) is kept. A deck groups its ids by
// section because the same unit can be the chosen champion or a main-deck card, and
// any card can be in the sideboard. Card details come from the card data in the client.

import express from 'express';
import { cp, mkdir, readFile, readdir, rename, rmdir, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../data');
export const DECKS_DIR = path.join(DATA_DIR, 'decks');
export const GROUPS_DIR = path.join(DATA_DIR, 'groups');
const OLD_GROUPS_DIR = path.join(DATA_DIR, 'synergies'); // before groups had their name

// Storage limits, well above the deck sizes (3 battlefields, 12 runes, 39 main, 10
// sideboard): sections can be overfilled while building, then cut.
export const DECK_LIMITS = { battlefields: 30, runes: 60, main: 200, sideboard: 60 };
export const GROUP_LIMIT = 60;
const ID_RE = /^[a-z0-9][a-z0-9*-]{0,63}$/i; // card ids, e.g. "ogn-301*-298"
const FILE_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/; // file names: slugs only
const MAX_NAME = 100;
export const TAG_LIMITS = { count: 20, length: 30 };

export class LibraryError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

/** "Jinx: Loose Cannon!" -> "jinx-loose-cannon" */
export const slugify = (name) =>
  String(name ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'untitled';

// --- validation ---------------------------------------------------------------------------

function checkName(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new LibraryError('Expected an object');
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) throw new LibraryError('A name is required');
  if (name.length > MAX_NAME) throw new LibraryError(`The name is longer than ${MAX_NAME} characters`);
  return name;
}
function checkId(v, field) {
  if (v !== null && (typeof v !== 'string' || !ID_RE.test(v))) throw new LibraryError(`Bad card id in ${field}`);
  return v;
}
function checkList(v, field, limit) {
  const list = v ?? [];
  if (!Array.isArray(list)) throw new LibraryError(`${field} must be a list of card ids`);
  if (list.length > limit) throw new LibraryError(`${field} holds at most ${limit} cards`);
  for (const id of list) if (typeof id !== 'string' || !ID_RE.test(id)) throw new LibraryError(`Bad card id in ${field}`);
  return [...list];
}

/** A deck's, combo's or synergy's own labels ("Aggro", "Testing"): trimmed, no blanks, no repeats (ignoring case). */
function checkTags(v) {
  const list = v ?? [];
  if (!Array.isArray(list)) throw new LibraryError('tags must be a list');
  const seen = new Set();
  const tags = [];
  for (const t of list) {
    if (typeof t !== 'string') throw new LibraryError('Bad tag');
    const tag = t.trim();
    if (tag.length > TAG_LIMITS.length) throw new LibraryError(`A tag is at most ${TAG_LIMITS.length} characters`);
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    tags.push(tag);
  }
  if (tags.length > TAG_LIMITS.count) throw new LibraryError(`At most ${TAG_LIMITS.count} tags`);
  return tags;
}

/** A clean deck from untrusted input: only the known fields, checked. */
export function validateDeck(input) {
  const name = checkName(input);
  return {
    name,
    tags: checkTags(input.tags),
    legend: checkId(input.legend ?? null, 'legend'),
    champion: checkId(input.champion ?? null, 'champion'),
    battlefields: checkList(input.battlefields, 'battlefields', DECK_LIMITS.battlefields),
    runes: checkList(input.runes, 'runes', DECK_LIMITS.runes),
    main: checkList(input.main, 'main', DECK_LIMITS.main),
    sideboard: checkList(input.sideboard, 'sideboard', DECK_LIMITS.sideboard),
    // where the champion's own row sits in the mainboard list when it has no other copies (0, the top, is left out)
    ...(Number.isInteger(input.championAt) && input.championAt > 0 && input.championAt <= DECK_LIMITS.main ? { championAt: input.championAt } : {}),
  };
}

export const GROUP_TYPES = ['combo', 'synergy'];
export const MAX_COMBO_COPIES = 3;

/** A group's type, reading older files: "mechanical" (the old name) or no type is a synergy. */
export const groupType = (type) => (type === 'combo' ? 'combo' : 'synergy');

/**
 * A clean group. A combo holds up to 3 copies of a card, a synergy one. (The client
 * also counts other printings of the same card; ids are all we have here.)
 */
export function validateGroup(input) {
  const name = checkName(input);
  if (input.type !== undefined && !GROUP_TYPES.includes(input.type) && input.type !== 'mechanical') {
    throw new LibraryError('type must be "combo" or "synergy"');
  }
  const type = groupType(input.type);
  const cards = checkList(input.cards, 'cards', GROUP_LIMIT);
  const counts = new Map();
  for (const id of cards) counts.set(id, (counts.get(id) ?? 0) + 1);
  const most = Math.max(0, ...counts.values());
  if (type === 'synergy' && most > 1) throw new LibraryError('A synergy holds each card once');
  if (type === 'combo' && most > MAX_COMBO_COPIES) throw new LibraryError(`A combo holds at most ${MAX_COMBO_COPIES} copies of a card`);
  return { name, type, tags: checkTags(input.tags), cards };
}

// The lists carry each item's distinct card ids, so the Deck Builder's lists can show domains
// and find the decks, combos and synergies that hold a card without opening each one.
const deckIds = (d) => [d.legend, d.champion, ...(d.battlefields ?? []), ...(d.runes ?? []), ...(d.main ?? []), ...(d.sideboard ?? [])].filter(Boolean);
const deckSummary = (d) => ({ legend: d.legend, tags: d.tags ?? [], cards: [...new Set(deckIds(d))], cardCount: (d.main?.length ?? 0) + (d.champion ? 1 : 0) });
const groupSummary = (g) => ({ type: groupType(g.type), tags: g.tags ?? [], cards: [...new Set(g.cards)], cardCount: g.cards.length });
const isDate = (v) => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));

// --- storage ----------------------------------------------------------------------------------

/** File storage for one kind of item in one folder (a temp folder in tests). */
/**
 * Items saved as <dir>/<id>.json, the id a slug of the name. With `renames`, a new name moves the
 * item to a file named after it (the id changes; the response carries the new one).
 */
export function libraryStore({ dir, validate, summary = () => ({}), normalize = (x) => x, renames = false }) {
  const file = (id) => {
    if (!FILE_ID_RE.test(id)) throw new LibraryError('Not found', 404);
    return path.join(dir, `${id}.json`);
  };
  const read = async (id) => {
    try {
      const f = file(id);
      const [text, info] = await Promise.all([readFile(f, 'utf8'), stat(f)]);
      const { createdAt, ...item } = JSON.parse(text);
      // Older files have no createdAt: the file's own creation time (each save replaces the
      // file, so that is the last save before createdAt was kept)
      const born = info.birthtimeMs > 0 && info.birthtimeMs < info.mtimeMs ? info.birthtime : info.mtime;
      return { id, ...normalize(item), createdAt: isDate(createdAt) ? createdAt : born.toISOString(), updatedAt: info.mtime.toISOString() };
    } catch (err) {
      if (err.code === 'ENOENT') throw new LibraryError('Not found', 404);
      throw err;
    }
  };
  const write = async (id, item, createdAt) => {
    await mkdir(dir, { recursive: true });
    const f = file(id);
    await writeFile(`${f}.tmp`, JSON.stringify({ ...item, createdAt }, null, 2), 'utf8');
    await rename(`${f}.tmp`, f); // swap in only once fully written
    return read(id);
  };
  return {
    async list() {
      let names = [];
      try {
        names = (await readdir(dir)).filter((n) => n.endsWith('.json'));
      } catch (err) {
        if (err.code !== 'ENOENT') throw err;
      }
      const items = await Promise.all(names.map((n) => read(n.slice(0, -5)).catch(() => null)));
      return items
        .filter(Boolean)
        .map((x) => ({ id: x.id, name: x.name, createdAt: x.createdAt, updatedAt: x.updatedAt, ...summary(x) }))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    get: read,
    async create(input) {
      const item = validate(input);
      return write(await this.freeId(item.name), item, new Date().toISOString());
    },
    /** A file name for `name` that no other item has ("jinx", then "jinx-2", ...). */
    async freeId(name, own = null) {
      const base = slugify(name);
      const taken = new Set((await this.list()).map((x) => x.id).filter((x) => x !== own));
      let id = base;
      for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
      return id;
    },
    async update(id, input) {
      const old = await read(id); // must exist
      const item = validate(input);
      // A new name: a file named after it (unless the file already is: "jinx" or "jinx-2")
      const base = slugify(item.name);
      const named = id === base || new RegExp(`^${base}-\\d+$`).test(id);
      const next = renames && item.name !== old.name && !named ? await this.freeId(item.name, id) : id;
      const saved = await write(next, item, old.createdAt);
      if (next !== id) await unlink(file(id)).catch(() => {});
      return saved;
    },
    async remove(id) {
      try {
        await unlink(file(id));
      } catch (err) {
        if (err.code === 'ENOENT') throw new LibraryError('Not found', 404);
        throw err;
      }
    },
  };
}

export const deckStore = (dir = DECKS_DIR) =>
  libraryStore({ dir, validate: validateDeck, summary: deckSummary, normalize: (d) => ({ ...d, runes: d.runes ?? [] }), renames: true });
export const groupStore = (dir = GROUPS_DIR) =>
  libraryStore({ dir, validate: validateGroup, summary: groupSummary, normalize: (g) => ({ ...g, type: groupType(g.type) }) });

/**
 * One-off move to the current layout, run at startup: groups saved in data/synergies/
 * move to data/groups/, and the old type "mechanical" (or no type) becomes "synergy".
 * Names, ids (file names) and card order are kept. Before changing anything, the
 * affected folders are copied to data/backup-<date>/. Safe to run every time: once
 * migrated, it does nothing.
 * @returns {Promise<{ backup: string|null, moved: string[], converted: string[] }>}
 */
export async function migrateGroups({ dataDir = DATA_DIR, now = new Date() } = {}) {
  const oldDir = path.join(dataDir, 'synergies');
  const newDir = path.join(dataDir, 'groups');
  const jsonIn = async (dir) => {
    try {
      return (await readdir(dir)).filter((n) => n.endsWith('.json'));
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw err;
    }
  };
  const read = async (file) => JSON.parse(await readFile(file, 'utf8'));
  const oldFiles = await jsonIn(oldDir);
  const stale = [];
  for (const name of await jsonIn(newDir)) {
    const g = await read(path.join(newDir, name)).catch(() => null);
    if (g && g.type !== 'combo' && g.type !== 'synergy') stale.push(name);
  }
  if (!oldFiles.length && !stale.length) return { backup: null, moved: [], converted: [] };

  // Back up first
  const stamp = now.toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const backup = path.join(dataDir, `backup-${stamp}`);
  if (oldFiles.length) await cp(oldDir, path.join(backup, 'synergies'), { recursive: true });
  if (stale.length) await cp(newDir, path.join(backup, 'groups'), { recursive: true });

  await mkdir(newDir, { recursive: true });
  const moved = [];
  const converted = [];
  const save = async (file, g) => {
    await writeFile(`${file}.tmp`, JSON.stringify(g, null, 2), 'utf8');
    await rename(`${file}.tmp`, file);
  };
  for (const name of oldFiles) {
    const g = await read(path.join(oldDir, name));
    let target = path.join(newDir, name);
    for (let i = 2; await stat(target).then(() => true, () => false); i++) target = path.join(newDir, name.replace(/\.json$/, `-${i}.json`));
    if (groupType(g.type) !== g.type) converted.push(name);
    await save(target, { ...g, type: groupType(g.type) });
    await unlink(path.join(oldDir, name));
    moved.push(path.basename(target));
  }
  for (const name of stale) {
    const file = path.join(newDir, name);
    const g = await read(file);
    await save(file, { ...g, type: groupType(g.type) });
    converted.push(name);
  }
  if (oldFiles.length) await rmdir(oldDir).catch(() => {}); // only if now empty
  return { backup, moved, converted };
}

/** REST routes for a store: GET list, POST create, GET/PUT/DELETE /:id. */
export function libraryRouter(store) {
  const router = express.Router();
  router.use(express.json({ limit: '64kb' }));
  const handle = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof LibraryError) return res.status(err.status).json({ error: err.message });
      console.error('Library request failed:', err);
      res.status(500).json({ error: 'Library storage failed' });
    }
  };
  router.get('/', handle(async (req, res) => res.json(await store.list())));
  router.post('/', handle(async (req, res) => res.status(201).json(await store.create(req.body))));
  router.get('/:id', handle(async (req, res) => res.json(await store.get(req.params.id))));
  router.put('/:id', handle(async (req, res) => res.json(await store.update(req.params.id, req.body))));
  router.delete(
    '/:id',
    handle(async (req, res) => {
      await store.remove(req.params.id);
      res.status(204).end();
    }),
  );
  router.use((err, req, res, next) => {
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Too large' });
    next(err);
  });
  return router;
}

// --- The collection: one file, data/collection.json -------------------------------------------
//   { "entries": [{ "id", "qty", "addedAt", "foil"?, "lang"? }], "pets": [ids], "prefs": { ... } }
// Entries keep the order they were first added. Any number of cards and any quantity.

export const COLLECTION_FILE = path.join(DATA_DIR, 'collection.json');
export const COLLECTION_LIMITS = { entries: 50000, qty: 99999, pets: 100, showcase: 50 };
const DOMAINS = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order', 'Colorless'];

/** A clean collection from untrusted input (pets not in the collection are dropped). */
export function validateCollection(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new LibraryError('Expected an object');
  const list = input.entries ?? [];
  if (!Array.isArray(list)) throw new LibraryError('entries must be a list');
  if (list.length > COLLECTION_LIMITS.entries) throw new LibraryError(`At most ${COLLECTION_LIMITS.entries} different printings`);
  const seen = new Set(); // entry keys: the id, plus "#foil" for foil copies
  const owned = new Set(); // printing ids (for the pets)
  const entries = list.map((e) => {
    if (!e || typeof e !== 'object') throw new LibraryError('Bad entry');
    if (typeof e.id !== 'string' || !ID_RE.test(e.id)) throw new LibraryError('Bad card id in entries');
    // A printing can be listed once per finish and language: normal or foil (entries without
    // `foil` are normal), English (no `lang`) or another language ("zh-CN")
    const foil = e.foil === true;
    if (e.lang !== undefined && e.lang !== 'en' && (typeof e.lang !== 'string' || !/^[a-z]{2}(-[A-Z]{2})?$/.test(e.lang))) throw new LibraryError(`Bad language for ${e.id}`);
    const lang = e.lang && e.lang !== 'en' ? e.lang : null;
    const key = `${e.id}${foil ? '#foil' : ''}${lang ? `@${lang}` : ''}`;
    if (seen.has(key)) throw new LibraryError(`${e.id}${foil ? ' (foil)' : ''}${lang ? ` (${lang})` : ''} is listed twice`);
    seen.add(key);
    owned.add(e.id);
    if (!Number.isInteger(e.qty) || e.qty < 1 || e.qty > COLLECTION_LIMITS.qty) throw new LibraryError(`Bad quantity for ${e.id}`);
    if (typeof e.addedAt !== 'string' || e.addedAt.length > 40 || Number.isNaN(Date.parse(e.addedAt))) throw new LibraryError(`Bad date for ${e.id}`);
    return { id: e.id, qty: e.qty, addedAt: e.addedAt, ...(foil ? { foil: true } : {}), ...(lang ? { lang } : {}) };
  });
  const petList = input.pets ?? [];
  if (!Array.isArray(petList) || petList.length > COLLECTION_LIMITS.pets) throw new LibraryError(`pets: at most ${COLLECTION_LIMITS.pets}`);
  const pets = [...new Set(petList.filter((id) => typeof id === 'string' && owned.has(id)))];
  const p = input.prefs && typeof input.prefs === 'object' ? input.prefs : {};
  const count = Number.isInteger(p.showcaseCount) ? Math.max(1, Math.min(COLLECTION_LIMITS.showcase, p.showcaseCount)) : 10;
  const d = p.showcaseDomains && typeof p.showcaseDomains === 'object' ? p.showcaseDomains : {};
  const prefs = {
    showcaseCount: count,
    showcaseMarket: p.showcaseMarket === 'eur' ? 'eur' : 'usd',
    priceMarket: p.priceMarket === 'eur' ? 'eur' : 'usd', // the collection's Min price filter and price sort
    showcaseDomains: {
      values: Array.isArray(d.values) ? [...new Set(d.values.filter((v) => DOMAINS.includes(v)))] : [],
      mode: d.mode === 'exact' ? 'exact' : 'includes',
    },
  };
  return { entries, pets, prefs };
}

export function collectionStore(file = COLLECTION_FILE) {
  return {
    async get() {
      try {
        const [text, info] = await Promise.all([readFile(file, 'utf8'), stat(file)]);
        return { ...validateCollection(JSON.parse(text)), updatedAt: info.mtime.toISOString() };
      } catch (err) {
        if (err.code === 'ENOENT') return { ...validateCollection({}), updatedAt: null };
        throw err;
      }
    },
    async put(input) {
      const clean = validateCollection(input);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(`${file}.tmp`, JSON.stringify(clean), 'utf8');
      await rename(`${file}.tmp`, file); // swap in only once fully written
      return this.get();
    },
  };
}

/** /api/collection: GET the collection, PUT a whole new version. */
export function collectionRouter(store = collectionStore()) {
  const router = express.Router();
  router.use(express.json({ limit: '8mb' }));
  const handle = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof LibraryError) return res.status(err.status).json({ error: err.message });
      console.error('Collection request failed:', err);
      res.status(500).json({ error: 'Collection storage failed' });
    }
  };
  router.get('/', handle(async (req, res) => res.json(await store.get())));
  router.put('/', handle(async (req, res) => res.json(await store.put(req.body))));
  router.use((err, req, res, next) => {
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Too large' });
    next(err);
  });
  return router;
}
