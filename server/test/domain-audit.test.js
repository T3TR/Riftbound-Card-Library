import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { auditable, bannerDomain, decodePng, domainOfColour, imageDisagrees } from '../src/domainAudit.js';

// A tiny RGB PNG: `paint(x, y)` -> [r, g, b], with a different filter on each row
function png(width, height, paint) {
  const crc = (buf) => {
    let c = ~0;
    for (const b of buf) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rows = [];
  const prev = Buffer.alloc(width * 3);
  for (let y = 0; y < height; y++) {
    const line = Buffer.alloc(width * 3);
    for (let x = 0; x < width; x++) line.set(paint(x, y), x * 3);
    const filter = y % 3 === 0 ? 0 : y % 3 === 1 ? 2 : 1; // none, up, sub
    const out = Buffer.alloc(width * 3);
    for (let i = 0; i < out.length; i++) {
      const left = i >= 3 ? line[i - 3] : 0;
      out[i] = (line[i] - (filter === 2 ? prev[i] : filter === 1 ? left : 0)) & 0xff;
    }
    rows.push(Buffer.from([filter]), out);
    line.copy(prev);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

test('decodes PNG rows with their filters', () => {
  const img = decodePng(png(5, 4, (x, y) => [x * 40, y * 50, 7]));
  assert.equal(img.width, 5);
  assert.equal(img.height, 4);
  assert.deepEqual(img.pixel(3, 2), [120, 100, 7]);
  assert.deepEqual(img.pixel(4, 3), [160, 150, 7]);
  assert.throws(() => decodePng(Buffer.from('not a png')), /Not a PNG/);
});

test('banner colours from real cards map to their domains', () => {
  // sampled from card images whose domain is known
  const samples = [
    [[178, 13, 18], 'Fury'], // Amateur Demolitionist (RAD 1): Riot's feed says Chaos
    [[128, 34, 20], 'Fury'], // Blazing Scorcher
    [[220, 30, 33], 'Fury'],
    [[49, 92, 39], 'Calm'], // Adaptatron
    [[67, 123, 47], 'Calm'],
    [[44, 113, 160], 'Mind'],
    [[176, 57, 22], 'Body'], // Bilgewater Bully
    [[229, 111, 12], 'Body'], // Anivia
    [[70, 46, 109], 'Chaos'], // Acceptable Losses
    [[82, 46, 129], 'Chaos'], // Disposal Expert
    [[205, 174, 14], 'Order'], // Albus Ferros
    [[150, 108, 31], 'Order'], // Back to Back
    [[140, 140, 140], 'Colorless'],
    [[10, 10, 12], null], // too dark to tell
  ];
  for (const [rgb, want] of samples) assert.equal(domainOfColour(rgb), want, rgb.join(','));
});

test('reads the banner\'s left end and flags a card whose data disagrees', () => {
  // a 120 x 168 "card": dark art, a red Fury banner from 54% to 60% down
  const card = decodePng(png(120, 168, (x, y) => (y / 168 > 0.54 && y / 168 < 0.6 ? [178, 13, 18] : [20, 20, 24])));
  assert.equal(bannerDomain(card), 'Fury');
  const demolitionist = { name: 'Amateur Demolitionist', classification: { domain: ['Chaos'], type: 'Unit' }, media: { image_url: 'x' } };
  assert.equal(imageDisagrees(demolitionist, 'Fury'), 'Fury');
  assert.equal(imageDisagrees({ ...demolitionist, classification: { domain: ['Fury'] } }, 'Fury'), null);
  assert.equal(imageDisagrees({ classification: { domain: ['Fury', 'Chaos'] } }, 'Fury'), null); // two domains: the banner starts with one
  assert.equal(imageDisagrees(demolitionist, null), null); // unclear: no verdict
  assert.equal(bannerDomain(decodePng(png(120, 168, () => [15, 15, 15]))), null);
});

test('only cards with the usual frame are checked', () => {
  const base = { orientation: 'portrait', classification: { type: 'Unit' }, metadata: {}, media: { image_url: 'x' } };
  assert.equal(auditable(base), true);
  assert.equal(auditable({ ...base, classification: { type: 'Legend' } }), false);
  assert.equal(auditable({ ...base, classification: { type: 'Unit', supertype: 'Token' } }), false);
  assert.equal(auditable({ ...base, orientation: 'landscape' }), false);
  assert.equal(auditable({ ...base, metadata: { overnumbered: true } }), false);
});
