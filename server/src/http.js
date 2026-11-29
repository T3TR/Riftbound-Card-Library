// HTTP helpers: API responses and client assets built once, compressed (Brotli and
// gzip) and served with ETags, so each request is a buffer copy (or a 304), not a
// JSON.stringify of the whole card list.

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const COMPRESSIBLE = /\.(js|css|html|svg|json|txt|map)$/;
const TYPES = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

/** A ready-to-send body: raw bytes plus Brotli/gzip versions and an ETag. */
export function prepareBody(raw, type) {
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
  const compress = buf.length > 1024;
  return {
    type,
    etag: `"${createHash('sha1').update(buf).digest('base64url').slice(0, 27)}"`,
    raw: buf,
    br: compress ? brotliCompressSync(buf, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }) : null,
    gzip: compress ? gzipSync(buf, { level: 9 }) : null,
  };
}

export const prepareJson = (value) => prepareBody(JSON.stringify(value), 'application/json; charset=utf-8');

/** Send a prepared body: 304 when the ETag matches, else the best encoding the client accepts. */
export function sendPrepared(req, res, body, cacheControl = 'no-cache') {
  res.setHeader('Content-Type', body.type);
  res.setHeader('ETag', body.etag);
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('Vary', 'Accept-Encoding');
  if (req.headers['if-none-match'] === body.etag) {
    res.status(304).end();
    return;
  }
  const accept = String(req.headers['accept-encoding'] ?? '');
  let data = body.raw;
  if (body.br && /\bbr\b/.test(accept)) {
    res.setHeader('Content-Encoding', 'br');
    data = body.br;
  } else if (body.gzip && /\bgzip\b/.test(accept)) {
    res.setHeader('Content-Encoding', 'gzip');
    data = body.gzip;
  }
  res.setHeader('Content-Length', data.length);
  res.end(data);
}

/**
 * The built client (client/dist), loaded and compressed once. Hashed files under
 * /assets/ are cached for a year; everything else (index.html) is revalidated.
 * Returns an Express middleware, or null if the client hasn't been built.
 */
export function serveClientDist(dir) {
  const files = new Map();
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const full = path.join(d, name);
      if (statSync(full).isDirectory()) walk(full);
      else {
        const url = '/' + path.relative(dir, full).split(path.sep).join('/');
        const ext = path.extname(name);
        if (!COMPRESSIBLE.test(name)) continue; // images etc. fall through to express.static
        files.set(url, prepareBody(readFileSync(full), TYPES[ext] ?? 'application/octet-stream'));
      }
    }
  };
  try {
    walk(dir);
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
  const index = files.get('/index.html');
  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const body = files.get(req.path);
    if (body) return sendPrepared(req, res, body, req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    // Single-page app: unknown non-file paths get index.html
    if (index && !path.extname(req.path)) return sendPrepared(req, res, index);
    next();
  };
}

/**
 * The card list as the client uses it: drops fields nothing in the client reads
 * (image dimensions and alt text, the artists array, subtitles, and riftbound_id
 * when it just repeats id). Keeps the stored cache complete.
 */
export function slimCard(card) {
  const { media = {}, metadata = {}, riftbound_id, ...rest } = card;
  const slim = {
    ...rest,
    media: { image_url: media.image_url ?? null, artist: media.artist ?? null },
    metadata: {
      alternate_art: metadata.alternate_art,
      overnumbered: metadata.overnumbered,
      signature: metadata.signature,
      ...(metadata.special ? { special: true } : {}),
      // promo printings (OpenRift): what they are, where they came from, whether only made in foil
      ...(metadata.promo ? { promo: true, promo_label: metadata.promo_label ?? null, foil_only: Boolean(metadata.foil_only), ...(metadata.finish ? { finish: metadata.finish } : {}) } : {}),
    },
  };
  if (riftbound_id && riftbound_id !== card.id) slim.riftbound_id = riftbound_id;
  return slim;
}
