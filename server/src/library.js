// The Library: saved decks and synergies, one JSON file each (git-ignored with the
// rest of data/):
//   data/decks/<id>.json      { "name", "legend", "champion", "battlefields": [], "runes": [], "main": [], "sideboard": [] }
//   data/synergies/<id>.json  { "name", "type": "combo" | "mechanical", "cards": [] }
// Only a name and card ids. Copies repeat the id; ids are printing ids, so the chosen
// printing (alternate art, overnumbered, signature) is kept. A deck groups its ids by
// section because the same unit can be the chosen champion or a main-deck card, and
// any card can be in the sideboard. Card details come from the card data in the client.

import express from 'express';
import { mkdir, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../data');
export const DECKS_DIR = path.join(DATA_DIR, 'decks');
export const SYNERGIES_DIR = path.join(DATA_DIR, 'synergies');

// Storage limits, well above the deck sizes (3 battlefields, 12 runes, 39 main, 10
// sideboard): sections can be overfilled while building, then cut.
export const DECK_LIMITS = { battlefields: 30, runes: 60, main: 200, sideboard: 60 };
export const SYNERGY_LIMIT = 60;
const ID_RE = /^[a-z0-9][a-z0-9*-]{0,63}$/i; // card ids, e.g. "ogn-301*-298"
const FILE_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/; // file names: slugs only
const MAX_NAME = 100;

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

/** A clean deck from untrusted input: only the known fields, checked. */
export function validateDeck(input) {
  const name = checkName(input);
  return {
    name,
    legend: checkId(input.legend ?? null, 'legend'),
    champion: checkId(input.champion ?? null, 'champion'),
    battlefields: checkList(input.battlefields, 'battlefields', DECK_LIMITS.battlefields),
    runes: checkList(input.runes, 'runes', DECK_LIMITS.runes),
    main: checkList(input.main, 'main', DECK_LIMITS.main),
    sideboard: checkList(input.sideboard, 'sideboard', DECK_LIMITS.sideboard),
  };
}

export const SYNERGY_TYPES = ['combo', 'mechanical'];
export const MAX_COMBO_COPIES = 3;

/**
 * A clean synergy. A combo holds up to 3 copies of a card, a mechanical synergy one.
 * (The client also counts other printings of the same card; ids are all we have here.)
 * Synergies saved before types existed are mechanical.
 */
export function validateSynergy(input) {
  const name = checkName(input);
  const type = input.type ?? 'mechanical';
  if (!SYNERGY_TYPES.includes(type)) throw new LibraryError('type must be "combo" or "mechanical"');
  const cards = checkList(input.cards, 'cards', SYNERGY_LIMIT);
  const counts = new Map();
  for (const id of cards) counts.set(id, (counts.get(id) ?? 0) + 1);
  const most = Math.max(0, ...counts.values());
  if (type === 'mechanical' && most > 1) throw new LibraryError('A mechanical synergy holds each card once');
  if (type === 'combo' && most > MAX_COMBO_COPIES) throw new LibraryError(`A combo holds at most ${MAX_COMBO_COPIES} copies of a card`);
  return { name, type, cards };
}

const deckSummary = (d) => ({ legend: d.legend, cardCount: (d.main?.length ?? 0) + (d.champion ? 1 : 0) });
const synergySummary = (s) => ({ type: s.type ?? 'mechanical', cardCount: s.cards.length });

// --- storage ----------------------------------------------------------------------------------

/** File storage for one kind of item in one folder (a temp folder in tests). */
export function libraryStore({ dir, validate, summary = () => ({}), normalize = (x) => x }) {
  const file = (id) => {
    if (!FILE_ID_RE.test(id)) throw new LibraryError('Not found', 404);
    return path.join(dir, `${id}.json`);
  };
  const read = async (id) => {
    try {
      const f = file(id);
      const [text, info] = await Promise.all([readFile(f, 'utf8'), stat(f)]);
      return { id, ...normalize(JSON.parse(text)), updatedAt: info.mtime.toISOString() };
    } catch (err) {
      if (err.code === 'ENOENT') throw new LibraryError('Not found', 404);
      throw err;
    }
  };
  const write = async (id, item) => {
    await mkdir(dir, { recursive: true });
    const f = file(id);
    await writeFile(`${f}.tmp`, JSON.stringify(item, null, 2), 'utf8');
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
        .map((x) => ({ id: x.id, name: x.name, updatedAt: x.updatedAt, ...summary(x) }))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    get: read,
    async create(input) {
      const item = validate(input);
      const base = slugify(item.name);
      const taken = new Set((await this.list()).map((x) => x.id));
      let id = base;
      for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
      return write(id, item);
    },
    async update(id, input) {
      await read(id); // must exist
      return write(id, validate(input)); // renaming keeps the id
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
  libraryStore({ dir, validate: validateDeck, summary: deckSummary, normalize: (d) => ({ ...d, runes: d.runes ?? [] }) });
export const synergyStore = (dir = SYNERGIES_DIR) =>
  libraryStore({ dir, validate: validateSynergy, summary: synergySummary, normalize: (s) => ({ ...s, type: s.type ?? 'mechanical' }) });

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
