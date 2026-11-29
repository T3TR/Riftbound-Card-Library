// Tests for promo printings from OpenRift's catalog (sources/promos.js) and their prices from
// PokéWallet (prices.js matchPromoPrice). No network: a small catalog in OpenRift's shape.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { buildPromoPrintings, promoImageUrl, sourceLabel, syncPromos } from '../src/sources/promos.js';
import { buildPriceIndex, matchPromoPrice, nameQueries, priceFields, promoLines } from '../src/sources/prices.js';

// Ours (Riot's, corrections applied), in the app's card shape
const ours = (id, name, type, set, code, extra = {}) => ({
  id,
  name,
  public_code: code,
  collector_number: Number(code.split('-')[1].replace(/\D.*$/, '')) || 0,
  set: { set_id: set, label: { OGN: 'Origins', SFD: 'Spiritforged', OGS: 'Proving Grounds' }[set] ?? set },
  classification: { type, supertype: null, rarity: 'Common', domain: ['Fury'] },
  tags: ['Noxus'],
  text: { plain: 'Rules text' },
  media: { image_url: `https://cmsassets.rgpub.io/sanity/images/x/${id}.png`, artist: 'Riot artist' },
  metadata: {},
  bans: [],
  ...extra,
});
const CARDS = [
  ours('ogn-001-298', 'Blazing Scorcher', 'Unit', 'OGN', 'OGN-001/298'),
  ours('ogn-007-298', 'Fury Rune', 'Rune', 'OGN', 'OGN-007/298'),
  ours('ogn-247-298', "Kai'Sa - Daughter of the Void", 'Legend', 'OGN', 'OGN-247/298'),
  ours('ogs-018-024', 'Tibbers - Annie', 'Unit', 'OGS', 'OGS-018/024'),
  ours('sfd-010-221', 'Seal of Rage', 'Gear', 'SFD', 'SFD-010/221'),
];

// OpenRift's catalog
const P = (id, cardId, shortCode, extra = {}) => [id, { shortCode, publicCode: `${shortCode}/298`, setId: 'ogn', cardId, artVariant: 'normal', isSigned: false, isOvernumbered: false, markers: [], finish: 'normal', images: [{ imageId: `img-${id}` }], artist: 'Promo artist', language: 'EN', distributionChannels: [], ...extra }];
const CATALOG = {
  sets: [
    { id: 'ogn', slug: 'OGN', name: 'Origins', setType: 'main' },
    { id: 'sfd', slug: 'SFD', name: 'Spiritforged', setType: 'main' },
    { id: 'ogs', slug: 'OGS', name: 'Proving Grounds', setType: 'supplemental' },
    { id: 'sgn', slug: 'SGN', name: 'Secret Garden', setType: 'supplemental' },
  ],
  markers: [{ slug: 'promo', label: 'Promo' }, { slug: 'judge', label: 'Judge' }],
  distributionChannels: [
    { id: 'nn', slug: 'nexus-night', label: 'Nexus Night', parentId: null },
    { id: 'nn-sfd', slug: 'nexus-sfd', label: 'Spiritforged', parentId: 'nn' },
    { id: 't', slug: 'tournament', label: 'Tournament', parentId: null },
    { id: 'rq', slug: 'regional-qualifier', label: 'Regional Qualifier', parentId: 't' },
    { id: 'pw', slug: 'regional-qualifier-sfd-prize-wall', label: 'Prize Wall', parentId: 'rq' },
    { id: 'sg', slug: 'secret-garden', label: 'Secret Garden', parentId: null, kind: 'product' },
  ],
  cards: {
    scorcher: { name: 'Blazing Scorcher', types: ['unit'], tags: ['Noxus'] },
    rune: { name: 'Fury Rune', types: ['rune'], tags: [] },
    kaisa: { name: 'Daughter of the Void', types: ['legend'], tags: ['Kai’Sa'] }, // OpenRift names legends by title
    tibbers: { name: 'Tibbers', types: ['unit'], tags: ['Annie'] },
    seal: { name: 'Seal of Rage', types: ['gear'], tags: [] },
    nobody: { name: 'Not Ours', types: ['unit'], tags: [] },
  },
  printings: Object.fromEntries([
    P('p1', 'scorcher', 'OGN-001'), // the standard printing: not a promo
    P('p2', 'scorcher', 'OGN-001', { finish: 'foil' }), // its plain foil twin: not a printing here
    P('p3', 'scorcher', 'OGN-001', { finish: 'foil', markers: ['promo'], distributionChannels: [{ channel: 'nexus-sfd' }] }), // Nexus Night promo
    P('p4', 'rune', 'SFD-R01b', { setId: 'sfd', artVariant: 'altart', finish: 'foil', markers: ['promo'], distributionChannels: [{ channel: 'nexus-sfd' }] }),
    P('p5', 'rune', 'SFD-R01c', { setId: 'sfd', artVariant: 'altart', finish: 'normal', distributionChannels: [{ channel: 'regional-qualifier-sfd-prize-wall' }] }), // made in both finishes
    P('p6', 'rune', 'SFD-R01c', { setId: 'sfd', artVariant: 'altart', finish: 'foil', distributionChannels: [{ channel: 'regional-qualifier-sfd-prize-wall' }] }),
    P('p7', 'kaisa', 'OGN-247', { finish: 'foil', markers: ['judge'] }),
    P('p8', 'tibbers', 'OGS-018', { setId: 'ogs', finish: 'foil', markers: ['promo'] }),
    P('p9', 'seal', 'SGN-002', { setId: 'sgn', publicCode: 'SGN-002/003', finish: 'foil', distributionChannels: [{ channel: 'secret-garden' }] }), // a product exclusive
    P('p12', 'kaisa', 'OGN-299', { finish: 'metal', publicCode: 'OGN-299/298', isOvernumbered: true, markers: ['promo'], images: [] }), // a Metal edition OpenRift has no image for: left out
    P('p10', 'nobody', 'XYZ-001', { finish: 'foil', markers: ['promo'] }), // no card of ours
    P('p11', 'scorcher', 'OGN-001', { language: 'SC', markers: ['promo'] }), // another language: not ours
  ]),
};

test('buildPromoPrintings: promo printings as extra printings of our cards, standard foil twins left out', () => {
  const { printings, sets, stats } = buildPromoPrintings(CATALOG, CARDS);
  assert.deepEqual(printings.map((p) => p.id), [
    'ogn-001-298-promo-nexus-sfd',
    'ogn-007-298-promo-nexus-sfd-altart',
    'ogn-007-298-regional-qualifier-sfd-prize-wall-altart',
    'ogn-247-298-judge',
    'ogs-018-024-promo',
    'sfd-010-221-sgn-secret-garden',
  ]);
  const scorcher = printings[0];
  // The card's own text and classification; the promo's art, number and source
  assert.equal(scorcher.name, 'Blazing Scorcher (Promo)');
  assert.deepEqual(scorcher.classification, CARDS[0].classification);
  assert.deepEqual(scorcher.tags, ['Noxus']);
  assert.equal(scorcher.media.image_url, promoImageUrl('img-p3'));
  assert.equal(scorcher.media.artist, 'Promo artist');
  assert.deepEqual([scorcher.metadata.promo, scorcher.metadata.promo_label, scorcher.metadata.foil_only], [true, 'Nexus Night · Spiritforged', true]);
  // A Spiritforged promo rune is Spiritforged's; a prize-wall rune made in both finishes isn't foil only
  const [, nexusRune, wallRune] = printings;
  assert.deepEqual([nexusRune.set.set_id, nexusRune.public_code, nexusRune.metadata.alternate_art, nexusRune.metadata.foil_only], ['SFD', 'SFD-R01b/298', true, true]);
  assert.deepEqual([wallRune.metadata.promo_label, wallRune.metadata.foil_only], ['Regional Qualifier · Prize Wall', false]); // no "Tournament" root
  // Legends and signature cards are matched through the champion tag
  assert.equal(printings[3].name, "Kai'Sa - Daughter of the Void (Promo)");
  assert.equal(printings[3].metadata.promo_label, 'Judge');
  assert.equal(printings[4].name, 'Tibbers - Annie (Promo)');
  // A product exclusive: its own set
  const seal = printings[5];
  assert.deepEqual([seal.set.set_id, seal.set.label, seal.public_code, seal.media.image_url], ['SGN', 'Secret Garden', 'SGN-002/003', promoImageUrl('img-p9')]);
  // No promo without its own image: never another printing's art
  assert.ok(printings.every((p) => p.media.image_url.startsWith('https://openrift.app/media/cards/')));
  assert.deepEqual(stats.noImage, ["OGN-299 Kai'Sa - Daughter of the Void"]);
  assert.deepEqual(sets, [{ set_id: 'SGN', label: 'Secret Garden', promo: true }]);
  assert.deepEqual(stats.noCard, ['XYZ-001 Not Ours']);
  assert.equal(stats.foilOnly, 5);
  assert.equal(stats.withImage, 6);
  assert.equal(stats.byType.Rune, 2);
  // Run again on the same catalog: the same ids (collection entries stay with their printing)
  assert.deepEqual(buildPromoPrintings(CATALOG, CARDS).printings.map((p) => p.id), printings.map((p) => p.id));
});

test('sourceLabel: channels as paths, stamps in brackets, no generic Tournament root or repeated Promo', () => {
  const ctx = (() => {
    const channels = new Map();
    for (const c of CATALOG.distributionChannels) {
      channels.set(c.slug, c);
      channels.set(c.id, c);
    }
    return { channels, markers: new Map(CATALOG.markers.map((m) => [m.slug, m])) };
  })();
  assert.equal(sourceLabel({ markers: ['promo'], distributionChannels: [{ channel: 'nexus-sfd' }] }, ctx), 'Nexus Night · Spiritforged');
  assert.equal(sourceLabel({ markers: ['judge'], distributionChannels: [{ channel: 'nexus-sfd' }] }, ctx), 'Nexus Night · Spiritforged (Judge)');
  assert.equal(sourceLabel({ markers: ['promo'], distributionChannels: [] }, ctx), 'Promo');
  assert.equal(sourceLabel({ markers: [], distributionChannels: [] }, { ...ctx, set: { name: 'Secret Garden' } }), 'Secret Garden');
});

test('syncPromos: writes data/promos.json; unchanged (304) or unreachable keeps the last ones', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rbdb-promos-'));
  try {
    const file = path.join(dir, 'promos.json');
    const calls = [];
    const ok = async (url, opts) => (calls.push(opts.headers), { ok: true, status: 200, headers: { get: () => '"v1"' }, json: async () => CATALOG });
    const r = await syncPromos({ cards: CARDS, fetchImpl: ok, file, log: () => {} });
    assert.equal(r.status, 'updated');
    assert.equal(r.printings.length, 6);
    assert.equal(calls[0]['User-Agent'], 'rbdb (personal project)');
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).printings.length, 6);
    const notModified = async (url, opts) => (calls.push(opts.headers), { ok: false, status: 304, headers: { get: () => null } });
    const same = await syncPromos({ cards: CARDS, fetchImpl: notModified, file, log: () => {} });
    assert.equal(calls[1]['If-None-Match'], '"v1"');
    assert.deepEqual([same.status, same.printings.length], ['unchanged', 6]);
    const offline = await syncPromos({ cards: CARDS, fetchImpl: async () => { throw new Error('ENOTFOUND'); }, file, log: () => {} });
    assert.deepEqual([offline.status, offline.printings.length], ['offline', 6]);
    // Different cards (a new set): asked for in full again, not with If-None-Match
    await syncPromos({ cards: CARDS.slice(1), fetchImpl: ok, file, log: () => {} });
    assert.equal(calls.at(-1)['If-None-Match'], undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// PokéWallet rows, as data/prices.json caches them
const row = (key, name, tcgFoil, extra = {}) => ({ key, name, tcg: [{ finish: 'Foil', market: tcgFoil }], cm: [{ finish: 'foil', low: tcgFoil / 2 }], tcgplayerUrl: `https://tcg/${key}`, cardmarketUrl: null, ...extra });
const PRICES = {
  queries: {
    '00': {
      fetchedAt: '2026-11-29T00:00:00Z',
      rows: [
        { key: 'OGN-001/298', name: 'Blazing Scorcher', tcg: [{ finish: 'Normal', market: 0.1 }], cm: [], tcgplayerUrl: 'https://tcg/base' },
        row('OPP-001/298', 'Blazing Scorcher', 4),
        row('PR-001/298', 'Blazing Scorcher', 9),
        row('JDG-247/298', "Kai'Sa, Daughter of the Void", 300),
        row('SGN-002/003', 'Seal of Rage', 40),
      ],
    },
  },
};

test('promo prices: the likeliest PokéWallet promo line, never the standard printing\'s row', () => {
  const index = buildPriceIndex(PRICES);
  const promos = buildPromoPrintings(CATALOG, CARDS).printings;
  const byId = Object.fromEntries(promos.map((p) => [p.id, p]));
  // A Nexus Night promo: TCGplayer's organized play line
  assert.deepEqual(promoLines(byId['ogn-001-298-promo-nexus-sfd']).slice(0, 2), ['OPP', 'PR']);
  assert.equal(matchPromoPrice(byId['ogn-001-298-promo-nexus-sfd'], index).key, 'OPP-001/298');
  // Judge, product exclusive
  assert.equal(matchPromoPrice(byId['ogn-247-298-judge'], index).key, 'JDG-247/298');
  assert.equal(matchPromoPrice(byId['sfd-010-221-sgn-secret-garden'], index).key, 'SGN-002/003');
  // No promo row of its own: no price (not the standard printing's)
  assert.equal(matchPromoPrice(byId['ogs-018-024-promo'], index), null);
  // The foil price is the one shown for a foil-only promo
  const f = priceFields(byId['ogn-001-298-promo-nexus-sfd'], index);
  assert.deepEqual([f.usd, f.usdFinish, f.eur], [4, 'Foil', 2]);
  // The standard printing keeps its own row
  assert.equal(priceFields(CARDS[0], index).usd, 0.1);
  // A product line only prices that product's printings
  const prizeWallSeal = { ...byId['sfd-010-221-sgn-secret-garden'], set: { set_id: 'SFD' }, metadata: { promo: true, promo_kinds: ['regional-qualifier-sfd-prize-wall'] } };
  assert.equal(matchPromoPrice(prizeWallSeal, index), null);
  // Promos without a price get a name search
  assert.ok(nameQueries([...CARDS, ...promos], PRICES, ['00']).includes('Tibbers Annie'));
});
