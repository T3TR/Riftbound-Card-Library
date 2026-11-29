// Tests for the precomputed / compressed HTTP responses.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { prepareBody, prepareJson, sendPrepared, serveClientDist, slimCard } from '../src/http.js';

/** Minimal stand-ins for Express's req/res. */
function fakeRes() {
  const res = { headers: {}, statusCode: 200, body: null };
  res.setHeader = (k, v) => (res.headers[k.toLowerCase()] = v);
  res.status = (code) => ((res.statusCode = code), res);
  res.end = (data) => (res.body = data ?? null);
  return res;
}
const fakeReq = (headers = {}, p = '/') => ({ headers, method: 'GET', path: p });

test('prepared JSON is served compressed by preference, with an ETag and 304s', () => {
  const value = { cards: Array.from({ length: 200 }, (_, i) => ({ id: i, name: `Card ${i}` })) };
  const body = prepareJson(value);
  let res = fakeRes();
  sendPrepared(fakeReq({ 'accept-encoding': 'gzip, deflate, br' }), res, body);
  assert.equal(res.headers['content-encoding'], 'br');
  assert.deepEqual(JSON.parse(brotliDecompressSync(res.body)), value);
  assert.equal(res.headers['vary'], 'Accept-Encoding');

  res = fakeRes();
  sendPrepared(fakeReq({ 'accept-encoding': 'gzip' }), res, body);
  assert.equal(res.headers['content-encoding'], 'gzip');
  assert.deepEqual(JSON.parse(gunzipSync(res.body)), value);

  res = fakeRes();
  sendPrepared(fakeReq({}), res, body);
  assert.equal(res.headers['content-encoding'], undefined);
  assert.deepEqual(JSON.parse(res.body), value);

  res = fakeRes();
  sendPrepared(fakeReq({ 'if-none-match': body.etag }), res, body);
  assert.equal(res.statusCode, 304);
  assert.equal(res.body, null);

  assert.equal(prepareBody('tiny', 'text/plain').br, null); // small bodies aren't compressed
});

test('the slim card keeps what the client uses and drops the rest', () => {
  const card = {
    id: 'ogn-030-298',
    riftbound_id: 'ogn-030-298',
    name: 'Jinx - Demolitionist',
    public_code: 'OGN-030/298',
    media: { image_url: 'https://x/y.png', width: 744, height: 1039, artist: 'Kudos', artists: ['Kudos'], accessibility_text: 'long' },
    metadata: { alternate_art: false, overnumbered: false, signature: false, special: false, subtitle: 'Demolitionist' },
    bans: [],
  };
  const slim = slimCard(card);
  assert.deepEqual(slim.media, { image_url: 'https://x/y.png', artist: 'Kudos' });
  assert.deepEqual(slim.metadata, { alternate_art: false, overnumbered: false, signature: false });
  assert.equal('riftbound_id' in slim, false); // same as id
  assert.equal(slimCard({ ...card, riftbound_id: 'other' }).riftbound_id, 'other');
  assert.equal(slimCard({ ...card, metadata: { ...card.metadata, special: true } }).metadata.special, true);
  // a promo printing keeps what the page needs: that it's a promo, where it came from, foil only
  const promo = slimCard({ ...card, metadata: { ...card.metadata, promo: true, promo_label: 'Nexus Night · Spiritforged', promo_kinds: ['promo', 'nexus-sfd'], foil_only: true, finish: 'foil', source: { name: 'OpenRift' } } }).metadata;
  assert.deepEqual(promo, { alternate_art: false, overnumbered: false, signature: false, promo: true, promo_label: 'Nexus Night · Spiritforged', foil_only: true, finish: 'foil' });
  assert.equal(slim.name, card.name);
  assert.deepEqual(slim.bans, []);
});

test('serves the built client: hashed assets cached for a year, SPA fallback to index.html', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rcl-dist-'));
  try {
    mkdirSync(path.join(dir, 'assets'));
    writeFileSync(path.join(dir, 'index.html'), '<!doctype html><div id="app"></div>'.repeat(60));
    writeFileSync(path.join(dir, 'assets', 'index-abc.js'), 'console.log(1);'.repeat(200));
    const mw = serveClientDist(dir);
    let res = fakeRes();
    mw(fakeReq({ 'accept-encoding': 'br' }, '/assets/index-abc.js'), res, () => assert.fail('should serve'));
    assert.equal(res.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.equal(res.headers['content-encoding'], 'br');
    res = fakeRes();
    mw(fakeReq({}, '/some/route'), res, () => assert.fail('should fall back'));
    assert.match(res.headers['content-type'], /text\/html/);
    assert.equal(res.headers['cache-control'], 'no-cache');
    let passed = false;
    mw(fakeReq({}, '/missing.png'), fakeRes(), () => (passed = true));
    assert.equal(passed, true); // files with an extension that aren't preloaded go to express.static
    assert.equal(serveClientDist(path.join(dir, 'nope')), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
