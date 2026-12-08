// Tags for decks, synergies and combos, each with its colour, in data/tags.json:
//   { "DECK_TAGS":     { "Default": [{ "name", "color" }], "Custom": [{ "name", "color" }] },
//     "SYNERGY_TAGS":  { "Default": [...], "Custom": [...] },
//     "COMBO_TAGS":    { "Default": [...], "Custom": [...] } }
// Default is always the built-in list (shared/default-tags.json); Custom holds the tags made
// with "+ New Tag" in the Deck Builder. A colour is a hex code ("#c0392b"): the app draws each
// tag from it (border, tinted background and lighter text), so a new tag needs no CSS.
import express from 'express';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LibraryError, TAG_LIMITS } from './library.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const TAGS_FILE = path.resolve(__dirname, '../../data/tags.json');
export const DEFAULT_TAGS = JSON.parse(readFileSync(path.resolve(__dirname, '../../shared/default-tags.json'), 'utf8'));
export const TAG_KINDS = Object.keys(DEFAULT_TAGS); // DECK_TAGS, SYNERGY_TAGS, COMBO_TAGS
const HEX_RE = /^#[0-9a-f]{6}$/i;
const MAX_CUSTOM = 100;

/** A clean { name, color } from untrusted input. */
export function validateTag(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new LibraryError('Expected an object');
  const name = typeof input.name === 'string' ? input.name.trim().replace(/\s+/g, ' ') : '';
  if (!name) throw new LibraryError('A tag needs a name');
  if (name.length > TAG_LIMITS.length) throw new LibraryError(`A tag is at most ${TAG_LIMITS.length} characters`);
  if (typeof input.color !== 'string' || !HEX_RE.test(input.color)) throw new LibraryError('The colour must be a hex code like #c0392b');
  return { name, color: input.color.toLowerCase() };
}

/** The tags: each kind's Default list and the custom tags read from `file` (bad entries skipped). */
export async function readTags(file = TAGS_FILE, defaults = DEFAULT_TAGS) {
  let saved = {};
  try {
    saved = JSON.parse(await readFile(file, 'utf8'));
  } catch {
    // no file yet (or unreadable): the defaults only
  }
  const out = {};
  for (const kind of Object.keys(defaults)) {
    const custom = [];
    for (const t of Array.isArray(saved?.[kind]?.Custom) ? saved[kind].Custom : []) {
      try {
        custom.push(validateTag(t));
      } catch {
        // skip it
      }
    }
    out[kind] = { Default: defaults[kind].map((t) => ({ ...t })), Custom: custom };
  }
  return out;
}

/** Add a custom tag to a kind; its name must be new to that kind (ignoring case). */
export async function addTag(kind, input, file = TAGS_FILE, defaults = DEFAULT_TAGS) {
  if (!Object.hasOwn(defaults, kind)) throw new LibraryError(`Unknown tag list: ${kind}`, 404);
  const tag = validateTag(input);
  const tags = await readTags(file, defaults);
  const list = tags[kind];
  if ([...list.Default, ...list.Custom].some((t) => t.name.toLowerCase() === tag.name.toLowerCase())) throw new LibraryError(`There's already a tag called ${tag.name}`, 409);
  if (list.Custom.length >= MAX_CUSTOM) throw new LibraryError(`At most ${MAX_CUSTOM} custom tags`);
  list.Custom.push(tag);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, `${JSON.stringify(tags, null, 2)}\n`, 'utf8');
  await rename(`${file}.tmp`, file);
  return tags;
}

/** GET / (every kind's Default and Custom), POST /:kind { name, color } (a new custom tag). */
export function tagsRouter(file = TAGS_FILE, defaults = DEFAULT_TAGS) {
  const router = express.Router();
  router.use(express.json({ limit: '4kb' }));
  const handle = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof LibraryError) return res.status(err.status).json({ error: err.message });
      console.error('Tags request failed:', err);
      res.status(500).json({ error: 'Tag storage failed' });
    }
  };
  router.get('/', handle(async (req, res) => res.json(await readTags(file, defaults))));
  router.post('/:kind', handle(async (req, res) => res.status(201).json(await addTag(req.params.kind, req.body, file, defaults))));
  router.use((err, req, res, next) => {
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    next(err);
  });
  return router;
}
