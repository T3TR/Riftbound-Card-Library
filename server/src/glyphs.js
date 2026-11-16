// Local Riftbound glyph (icon) store.
//
// shared/glyphs.json maps each card-text code (without colons, e.g. "rb_might")
// to a local SVG in client/public/glyphs/ plus a label for screen readers.
// The SVGs are Riot's official glyphs, copied from their CDN.
//
//   npm run glyphs:refresh   re-download every glyph and rewrite the map
//
// The server also runs checkGlyphs() in the background at startup.

import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
export const GLYPH_MAP_PATH = path.join(ROOT, 'shared/glyphs.json');
export const GLYPH_DIR = path.join(ROOT, 'client/public/glyphs');

const USER_AGENT = 'riftbound-card-library (personal project)';
const TIMEOUT_MS = 5000;
const CODE_PATTERN = /:(rb_[a-z0-9_]+):/g;

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

export async function loadGlyphMap() {
  return JSON.parse(await readFile(GLYPH_MAP_PATH, 'utf8'));
}

async function saveGlyphMap(map) {
  const tmp = `${GLYPH_MAP_PATH}.tmp`;
  await writeFile(tmp, JSON.stringify(map, null, 2) + '\n', 'utf8');
  await rename(tmp, GLYPH_MAP_PATH);
}

async function readLocal(file) {
  try {
    return await readFile(path.join(GLYPH_DIR, file));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

async function writeLocal(file, buf) {
  await mkdir(GLYPH_DIR, { recursive: true });
  await writeFile(path.join(GLYPH_DIR, file), buf);
}

/** Returns the SVG bytes, or null if the CDN has no such glyph (404). Throws on network errors. */
async function fetchRemote(sourceBase, file) {
  const res = await fetch(new URL(file, sourceBase), {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  const type = res.headers.get('content-type') ?? '';
  if (!type.includes('svg')) throw new Error(`unexpected content-type ${type}`);
  return Buffer.from(await res.arrayBuffer());
}

/** Best-guess label for a code that is not in the map yet, e.g. rb_energy_13 -> "13 energy". */
function guessEntry(code) {
  const name = code.replace(/^rb_/, '');
  let m;
  if ((m = name.match(/^energy_(\d+)$/))) return { label: `${m[1]} energy`, kind: 'energy' };
  if ((m = name.match(/^rune_(\w+)$/))) return { label: `${cap(m[1])} rune`, kind: 'rune' };
  if ((m = name.match(/^card_type_(\w+)$/))) return { label: cap(m[1]), kind: 'card_type' };
  return { label: cap(name.replace(/_/g, ' ')), kind: 'misc' };
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Distinct :rb_*: codes used in card text. */
export function codesInCards(cards = []) {
  const codes = new Set();
  for (const card of cards) {
    const text = `${card.text?.rich ?? ''} ${card.text?.plain ?? ''}`;
    for (const [, code] of text.matchAll(CODE_PATTERN)) codes.add(code);
  }
  return codes;
}

let lastStatus = { state: 'not-run' };
export const getGlyphStatus = () => lastStatus;

/**
 * Make sure every glyph is present locally and compare it with Riot's CDN.
 *
 * - missing local files are downloaded
 * - files that differ upstream are reported, and replaced only if `update` is true
 * - card codes that are not in the map are looked up on the CDN and added if found
 *
 * Network failures are recorded in the result, never thrown.
 */
let inFlight = null;
export function checkGlyphs(options) {
  // One check at a time, so two runs never write the map concurrently.
  inFlight ??= runCheck(options).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function runCheck({ cards = [], update = false, log = console.log } = {}) {
  const startedAt = new Date().toISOString();
  lastStatus = { state: 'running', startedAt };

  const map = await loadGlyphMap();
  const result = {
    present: [],
    downloaded: [],
    changedUpstream: [],
    updated: [],
    added: [],
    noIcon: [], // used in card text, but the CDN has no glyph
    missingUpstream: [], // in the map, but gone from the CDN
    errors: [],
  };
  let mapChanged = false;
  let online = false;

  // Codes used by cards but not yet in the map: try the CDN using the naming convention.
  for (const code of codesInCards(cards)) {
    if (!map.glyphs[code]) {
      map.glyphs[code] = { file: `${code.replace(/^rb_/, '')}.svg`, ...guessEntry(code), color: null, sha256: null, _new: true };
    }
  }

  await Promise.all(
    Object.entries(map.glyphs).map(async ([code, entry]) => {
      const local = await readLocal(entry.file);
      let remote;
      try {
        remote = await fetchRemote(map.sourceBase, entry.file);
        online = true;
      } catch (err) {
        result.errors.push({ code, error: err.message });
        if (entry._new) delete map.glyphs[code];
        else if (local) result.present.push(code);
        return;
      }

      if (entry._new) {
        delete entry._new;
        if (!remote) {
          delete map.glyphs[code];
          result.noIcon.push(code);
          return;
        }
        await writeLocal(entry.file, remote);
        entry.sha256 = sha256(remote);
        result.added.push(code);
        mapChanged = true;
        return;
      }

      if (!remote) {
        result.missingUpstream.push(code);
        if (local) result.present.push(code);
        return;
      }

      const remoteHash = sha256(remote);
      if (!local) {
        await writeLocal(entry.file, remote);
        entry.sha256 = remoteHash;
        result.downloaded.push(code);
        mapChanged = true;
        return;
      }

      result.present.push(code);
      const localHash = sha256(local);
      if (entry.sha256 !== localHash) {
        entry.sha256 = localHash;
        mapChanged = true;
      }
      if (remoteHash !== localHash) {
        if (update) {
          await writeLocal(entry.file, remote);
          entry.sha256 = remoteHash;
          result.updated.push(code);
          mapChanged = true;
        } else {
          result.changedUpstream.push(code);
        }
      }
    }),
  );

  // Only rewrite the committed map when something changed (or on an explicit
  // refresh), so a routine startup check doesn't leave the repo dirty.
  const checkedAt = online ? new Date().toISOString() : null;
  if (online && (mapChanged || update)) {
    map.checkedAt = checkedAt;
    mapChanged = true;
  }
  if (mapChanged) {
    map.glyphs = Object.fromEntries(Object.entries(map.glyphs).sort(([a], [b]) => a.localeCompare(b)));
    await saveGlyphMap(map);
  }

  for (const list of Object.values(result)) list.sort?.();
  const total = Object.keys(map.glyphs).length;
  lastStatus = {
    state: online ? 'ok' : 'offline',
    startedAt,
    checkedAt,
    finishedAt: new Date().toISOString(),
    total,
    allPresent: result.present.length + result.downloaded.length + result.added.length >= total,
    ...result,
  };

  log(
    `Glyphs: ${total} in map, ${result.downloaded.length} downloaded, ${result.added.length} added, ` +
      `${result.changedUpstream.length} changed upstream${update ? '' : ' (not updated)'}, ` +
      `${result.updated.length} updated, ${result.noIcon.length} codes with no icon` +
      (online ? '' : ', CDN unreachable'),
  );
  if (result.changedUpstream.length) {
    log(`  Changed upstream: ${result.changedUpstream.join(', ')}. Run "npm run glyphs:refresh" or set GLYPHS_AUTO_UPDATE=true to take them.`);
  }
  if (result.noIcon.length) log(`  No icon on the CDN for: ${result.noIcon.join(', ')}`);
  if (result.missingUpstream.length) log(`  Gone from the CDN (kept local copy): ${result.missingUpstream.join(', ')}`);
  return lastStatus;
}

// `node src/glyphs.js` = refresh: download everything and take upstream changes.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { loadCache } = await import('./sync.js');
  const cache = await loadCache();
  const status = await checkGlyphs({ cards: cache?.cards ?? [], update: true });
  if (status.state !== 'ok' || status.errors.length) {
    console.error('Glyph refresh incomplete:', status.errors);
    process.exit(1);
  }
}
