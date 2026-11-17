// Tests for the Riot scraper adapter, using real scraper output in samples/riot-scraper/.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  SET_ORDER,
  classifyPrinting,
  displayName,
  extractExtras,
  mapCard,
  mapCatalog,
  mapSets,
  toCardId,
} from '../src/sources/riot-scraper.js';
import { applyLegality, buildIndexes, cardNameKey, loadLegality } from '../src/catalog.js';

const sample = (file) => JSON.parse(readFileSync(new URL(`../../samples/riot-scraper/${file}`, import.meta.url), 'utf8'));
const scraper = sample('scraper-cards.json');
const extras = sample('scraper-extras.json');
const rawRow = sample('raw-gallery-row-boots-of-swiftness.json');
const expected = sample('mapped-cards.json');
const byId = (cards, id) => cards.find((c) => c.id === id);

test('maps the scraper sample exactly as the full refresh did', () => {
  // The full refresh knew every Champion; give mapCard the champions these Legends need.
  const championNames = new Set(['Jinx', 'Annie', 'Master Yi', 'Lux', 'Garen']);
  const sortById = (list) => [...list].sort((a, b) => a.id.localeCompare(b.id));
  const mapped = scraper.cards.map((c) => mapCard(c, { championNames, extras }));
  assert.deepEqual(sortById(mapped), sortById(expected));
});

test('Legends get their champion in the name; subtitles become a printing suffix', () => {
  const { cards } = mapCatalog(scraper, extras);
  assert.equal(byId(cards, 'ogn-251-298').name, 'Jinx - Loose Cannon');
  assert.equal(byId(cards, 'ogn-301*-298').name, 'Jinx - Loose Cannon');
  assert.equal(byId(cards, 'ogs-017-024').name, 'Annie - Dark Child (Starter)');
  // Units and spells keep Riot's "Name - Subtitle"
  assert.equal(byId(cards, 'ogn-030-298').name, 'Jinx - Demolitionist');
  assert.equal(byId(cards, 'ogn-248-298').name, "Icathian Rain - Kai'Sa");
  // No champion tag known: fall back to the title
  assert.equal(displayName({ type: 'Legend', name: 'Mystery', tags: ['Nobody'] }, new Set()), 'Mystery');
});

test('maps classification, stats, printing flags, set and image', () => {
  const { cards } = mapCatalog(scraper, extras);
  const jinx = byId(cards, 'ogn-030-298');
  assert.deepEqual(jinx.classification, { type: 'Unit', supertype: 'Champion', rarity: 'Rare', domain: ['Fury'] });
  assert.deepEqual(jinx.attributes, { energy: 3, might: 4, power: 1, might_bonus: null });
  assert.deepEqual(jinx.set, { set_id: 'OGN', label: 'Origins' });
  assert.equal(jinx.public_code, 'OGN-030/298');
  assert.match(jinx.media.image_url, /^https:\/\/cmsassets\.rgpub\.io\//);
  assert.equal(jinx.media.artist, 'Kudos Productions');
  assert.equal(jinx.text.flavour, null);
  assert.match(jinx.text.plain, /:rb_energy_1::rb_rune_fury:/); // icon codes kept for CardText

  const legendSig = byId(cards, 'ogn-301*-298');
  assert.deepEqual(
    { alt: legendSig.metadata.alternate_art, sig: legendSig.metadata.signature, over: legendSig.metadata.overnumbered },
    { alt: false, sig: true, over: true },
  );
  assert.equal(byId(cards, 'ogn-030a-298').metadata.alternate_art, true);
  assert.equal(byId(cards, 'ven-168-166').metadata.overnumbered, true);
});

test('recovers Gear effect text and Might bonus that the scraper drops', () => {
  assert.equal(toCardId('ogn-301-star-298'), 'ogn-301*-298');
  const e = extractExtras(rawRow);
  assert.match(e.effect, /\[Ganking\]/);
  assert.equal(e.mightBonus, 2);
  assert.deepEqual(extractExtras({ effect: { richText: { body: '<p>x</p>' } } }), { effect: null, mightBonus: null }); // used by the scraper already

  const { cards } = mapCatalog(scraper, extras);
  const boots = byId(cards, 'sfd-133-221');
  assert.match(boots.text.plain, /Attach this to a unit you control\.\)\n\[Ganking\]/);
  assert.match(boots.text.rich, /\[Ganking\]/);
  assert.equal(boots.attributes.might_bonus, 2);
  assert.equal(byId(cards, 'sfd-161-221').attributes.might_bonus, 3); // B.F. Sword: bonus only, no effect
  // Without extras, the scraper's text is used as is
  assert.doesNotMatch(byId(mapCatalog(scraper).cards, 'sfd-133-221').text.plain, /Ganking/);
});

test('drops duplicate printing IDs', () => {
  const doubled = { ...scraper, cards: [...scraper.cards, ...scraper.cards] };
  assert.equal(mapCatalog(doubled).cards.length, scraper.cards.length);
});

test('orders sets by release (known sets), new sets last', () => {
  const sets = mapSets([{ id: 'ZZZ', name: 'Future' }, ...scraper.sets], []);
  assert.deepEqual(sets.map((s) => s.set_id), [...SET_ORDER, 'ZZZ']);
  assert.deepEqual(sets.map((s) => s.order), [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(mapSets(scraper.sets, mapCatalog(scraper).cards).find((s) => s.set_id === 'OGN').card_count, 9);
});

test('builds the index lists from the cards', () => {
  const ix = buildIndexes(mapCatalog(scraper, extras).cards);
  assert.deepEqual(Object.keys(ix), ['domains', 'card-types', 'card-supertypes', 'rarities', 'tags', 'artists']);
  assert.deepEqual(ix['card-types'], ['Unit', 'Spell', 'Gear', 'Legend', 'Rune']);
  assert.deepEqual(ix.domains.slice(0, 1), ['Fury']);
  assert.ok(ix.tags.includes('Jinx') && ix.tags.includes('Zaun'));
  assert.ok(ix.rarities.indexOf('Rare') < ix.rarities.indexOf('Showcase'));
});

test('classifies printings: SP codes and unflagged Showcase are variants; normal codes are standard', () => {
  const kind = (public_code, extra = {}) => classifyPrinting({ public_code, rarity: 'Rare', printing: {}, ...extra });
  const plain = { alternate_art: false, overnumbered: false, signature: false, special: false };
  assert.deepEqual(kind('RAD-038/167'), plain); // Ahri - Confident: the base printing
  assert.deepEqual(kind('RAD-SP1/005', { rarity: 'Showcase' }), { ...plain, alternate_art: true, special: true }); // Riot doesn't flag it
  assert.deepEqual(kind('OGN-030a/298', { printing: { alternate_art: true } }), { ...plain, alternate_art: true });
  assert.deepEqual(kind('OGN-301/298'), { ...plain, overnumbered: true }); // number above the set total
  assert.deepEqual(kind('OGN-301*/298'), { ...plain, overnumbered: true, signature: true });
  assert.deepEqual(kind('OGN-123/298', { rarity: 'Showcase' }), { ...plain, alternate_art: true }); // unflagged Showcase
  assert.deepEqual(kind('RAD-R01', { rarity: 'Common' }), plain); // Rune code
  assert.deepEqual(kind('UNL-T01', { rarity: 'Common' }), plain); // Token code

  const { cards } = mapCatalog(scraper, extras);
  assert.equal(byId(cards, 'rad-038-167').metadata.alternate_art, false);
  assert.deepEqual(
    { alt: byId(cards, 'rad-sp1-005').metadata.alternate_art, special: byId(cards, 'rad-sp1-005').metadata.special },
    { alt: true, special: true },
  );
});

test('applies the ban list to every printing by card name', () => {
  assert.equal(cardNameKey('Draven, Vanquisher'), cardNameKey('Draven - Vanquisher (Alternate Art)'));
  assert.equal(cardNameKey('Reaver\u2019s Row'), cardNameKey("Reaver's Row"));
  const cards = [
    { name: 'Draven - Vanquisher', public_code: 'SFD-020/221' },
    { name: 'Draven - Vanquisher', public_code: 'SFD-020a/221' },
    { name: 'The Dreaming Tree' },
    { name: 'Jinx - Rebel' },
  ];
  const legality = {
    formats: { standard: 'Standard Constructed' },
    sources: { a: 'https://example.test/a' },
    bans: [
      { name: 'Draven, Vanquisher', formats: ['standard'], effective: '2026-03-31', source: 'a' },
      { name: 'Dreaming Tree', match: 'The Dreaming Tree', formats: ['standard'], effective: '2026-03-31', source: 'a' },
      { name: 'Nobody, Anywhere', formats: ['standard'], effective: '2026-03-31', source: 'a' },
    ],
  };
  const unmatched = applyLegality(cards, legality);
  assert.deepEqual(cards.map((c) => c.bans.length), [1, 1, 1, 0]);
  assert.deepEqual(cards[1].bans[0], { format: 'standard', formatLabel: 'Standard Constructed', effective: '2026-03-31', source: 'https://example.test/a' });
  assert.deepEqual(unmatched, ['Nobody, Anywhere']);
});

test('shared/legality.json is well formed', () => {
  const legality = loadLegality();
  assert.ok(legality.bans.length > 0);
  for (const ban of legality.bans) {
    assert.match(ban.effective, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(ban.formats.every((f) => f in legality.formats), ban.name);
    assert.ok(legality.sources[ban.source], ban.name);
  }
});
