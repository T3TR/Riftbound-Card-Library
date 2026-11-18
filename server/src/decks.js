// Saved decks: one JSON file per deck in data/decks/ (git-ignored with the rest of data/).
//
// A deck is only its name and card ids, grouped by section:
//   { "name": "Jinx aggro", "legend": "ogn-251-298", "champion": "ogn-030a-298",
//     "battlefields": [...], "main": [...], "sideboard": [...] }
// Copies repeat the id. Ids are printing ids, so the chosen printing (alternate
// art, overnumbered, signature) is kept. Sections are needed because the same
// unit can be the chosen champion or a main-deck card, and any card can be in the
// sideboard. Card details come from the card data in the client.

import express from 'express';
import { mkdir, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DECKS_DIR = path.resolve(__dirname, '../../data/decks');

export const LIMITS = { battlefields: 3, main: 39, sideboard: 10 };
const ID_RE = /^[a-z0-9][a-z0-9*-]{0,63}$/i; // card ids, e.g. "ogn-301*-298"
const DECK_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/; // file names: slugs only
const MAX_NAME = 100;

export class DeckError extends Error {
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
    .slice(0, 48) || 'deck';

/** A clean deck from untrusted input: only the known fields, checked. Throws DeckError. */
export function validateDeck(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new DeckError('A deck must be an object');
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) throw new DeckError('The deck needs a name');
  if (name.length > MAX_NAME) throw new DeckError(`The deck name is longer than ${MAX_NAME} characters`);
  const one = (field) => {
    const v = input[field] ?? null;
    if (v !== null && (typeof v !== 'string' || !ID_RE.test(v))) throw new DeckError(`Bad card id in ${field}`);
    return v;
  };
  const list = (field) => {
    const v = input[field] ?? [];
    if (!Array.isArray(v)) throw new DeckError(`${field} must be a list of card ids`);
    if (v.length > LIMITS[field]) throw new DeckError(`${field} holds at most ${LIMITS[field]} cards`);
    for (const id of v) if (typeof id !== 'string' || !ID_RE.test(id)) throw new DeckError(`Bad card id in ${field}`);
    return [...v];
  };
  return {
    name,
    legend: one('legend'),
    champion: one('champion'),
    battlefields: list('battlefields'),
    main: list('main'),
    sideboard: list('sideboard'),
  };
}

/** Storage in one folder (a temp folder in tests). */
export function deckStore(dir = DECKS_DIR) {
  const file = (id) => {
    if (!DECK_ID_RE.test(id)) throw new DeckError('Deck not found', 404);
    return path.join(dir, `${id}.json`);
  };
  const read = async (id) => {
    try {
      const f = file(id);
      const [text, info] = await Promise.all([readFile(f, 'utf8'), stat(f)]);
      return { id, ...JSON.parse(text), updatedAt: info.mtime.toISOString() };
    } catch (err) {
      if (err.code === 'ENOENT') throw new DeckError('Deck not found', 404);
      throw err;
    }
  };
  const write = async (id, deck) => {
    await mkdir(dir, { recursive: true });
    const f = file(id);
    await writeFile(`${f}.tmp`, JSON.stringify(deck, null, 2), 'utf8');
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
      const decks = await Promise.all(names.map((n) => read(n.slice(0, -5)).catch(() => null)));
      return decks
        .filter(Boolean)
        .map((d) => ({ id: d.id, name: d.name, legend: d.legend, updatedAt: d.updatedAt, cardCount: d.main.length + (d.champion ? 1 : 0) }))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    get: read,
    async create(input) {
      const deck = validateDeck(input);
      const base = slugify(deck.name);
      const taken = new Set((await this.list()).map((d) => d.id));
      let id = base;
      for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
      return write(id, deck);
    },
    async update(id, input) {
      await read(id); // must exist
      return write(id, validateDeck(input)); // renaming keeps the id
    },
    async remove(id) {
      try {
        await unlink(file(id));
      } catch (err) {
        if (err.code === 'ENOENT') throw new DeckError('Deck not found', 404);
        throw err;
      }
    },
  };
}

/** /api/decks: GET list, POST create, GET/PUT/DELETE /:id. */
export function decksRouter(store = deckStore()) {
  const router = express.Router();
  router.use(express.json({ limit: '64kb' }));
  const handle = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof DeckError) return res.status(err.status).json({ error: err.message });
      if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
      console.error('Deck request failed:', err);
      res.status(500).json({ error: 'Deck storage failed' });
    }
  };
  router.get('/', handle(async (req, res) => res.json(await store.list())));
  router.post('/', handle(async (req, res) => res.status(201).json(await store.create(req.body))));
  router.get('/:id', handle(async (req, res) => res.json(await store.get(req.params.id))));
  router.put('/:id', handle(async (req, res) => res.json(await store.update(req.params.id, req.body))));
  router.delete('/:id', handle(async (req, res) => {
    await store.remove(req.params.id);
    res.status(204).end();
  }));
  // Body parse errors arrive here
  router.use((err, req, res, next) => {
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Deck too large' });
    next(err);
  });
  return router;
}
