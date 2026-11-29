// Riot's card feed gives some Radiance cards the wrong domain (or none); shared/card-corrections.json
// fixes them on every sync. These are regression tests for the cards that showed up under Fury.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyCorrections, buildIndexes, loadCorrections } from '../src/catalog.js';

const DOMAINS = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order', 'Colorless'];
const TYPES = ['Unit', 'Spell', 'Gear', 'Legend', 'Battlefield', 'Rune'];

// Cards as Riot's feed had them (Riot's values), in the app's card shape
const card = (id, name, domain, type = 'Unit', extra = {}) => ({
  id,
  name,
  set: { set_id: id.slice(0, 3).toUpperCase() },
  classification: { type, supertype: null, rarity: 'Common', domain },
  tags: [],
  ...extra,
});
const riot = () => [
  card('rad-067-167', 'Clocktower Guardian', ['Fury']),
  card('rad-081-167', 'Elnuk Herd', ['Fury']),
  card('rad-093-167', 'Disposal Expert', ['Fury']),
  card('rad-102-167', 'Demon Shade', ['Fury'], 'Spell'),
  card('rad-108-167', 'Bushwhack Trap', ['Fury']),
  card('rad-111-167', 'Mechanical Bandit', ['Fury'], 'Gear'),
  card('rad-106-167', 'The Good Stuff', ['Body'], 'Gear'),
  card('rad-104-167', 'Pitiless Stalker', [], null),
  card('rad-034-167', 'Hunker Down', ['Calm'], null),
  card('rad-001-167', 'Amateur Demolitionist', ['Chaos']), // a Fury card Riot lists as Chaos
  card('rad-024-167', 'Blossoming Dreamroot', ['Chaos'], 'Gear'), // a Calm card Riot lists as Chaos
  card('sfd-004-221', 'Bushwhack', ['Fury'], 'Spell'), // a real Fury card with a similar name
  card('ogn-001-298', 'Blazing Scorcher', ['Fury']),
];
const fury = (cards) => cards.filter((c) => c.classification.domain.includes('Fury')).map((c) => c.name);

test('the cards Riot lists as Fury by mistake get their printed domain', () => {
  const cards = riot();
  assert.deepEqual(fury(cards), ['Clocktower Guardian', 'Elnuk Herd', 'Disposal Expert', 'Demon Shade', 'Bushwhack Trap', 'Mechanical Bandit', 'Bushwhack', 'Blazing Scorcher']);
  const r = applyCorrections(cards);
  assert.deepEqual(fury(cards), ['Amateur Demolitionist', 'Bushwhack', 'Blazing Scorcher']); // only the real Fury cards are left
  assert.deepEqual(cards.find((c) => c.name === 'Blossoming Dreamroot').classification.domain, ['Calm']);
  const domainOf = Object.fromEntries(cards.map((c) => [c.name, c.classification.domain.join('+')]));
  assert.equal(domainOf['Clocktower Guardian'], 'Mind');
  assert.equal(domainOf['Elnuk Herd'], 'Body');
  for (const n of ['Disposal Expert', 'Demon Shade', 'Bushwhack Trap', 'Mechanical Bandit', 'The Good Stuff', 'Pitiless Stalker']) assert.equal(domainOf[n], 'Chaos', n);
  // missing types and tags are filled in
  const stalker = cards.find((c) => c.name === 'Pitiless Stalker');
  assert.equal(stalker.classification.type, 'Unit');
  assert.deepEqual(stalker.tags, ['Shadow Isles', 'Cat']);
  assert.equal(cards.find((c) => c.name === 'Hunker Down').classification.type, 'Spell');
  assert.equal(r.printings, 11);
  assert.ok(r.unmatched.includes('Raucous Anthem')); // not in this small sample
  // the indexes follow
  assert.ok(buildIndexes(cards)['card-types'].every(Boolean));
});

test('every printing of a corrected card is fixed, and a fix Riot has made itself is reported', () => {
  const cards = [card('rad-093-167', 'Disposal Expert', ['Fury']), card('rad-093a-167', 'Disposal Expert', ['Fury'], 'Unit')];
  applyCorrections(cards);
  assert.deepEqual(cards.map((c) => c.classification.domain), [['Chaos'], ['Chaos']]);
  const now = [card('rad-067-167', 'Clocktower Guardian', ['Mind'])]; // Riot has fixed it
  const r = applyCorrections(now);
  assert.deepEqual(r.riotFixed, ['Clocktower Guardian']);
  assert.equal(r.printings, 0);
  // a correction for one set never touches a same-named card elsewhere
  const other = [card('xyz-001-100', 'Elnuk Herd', ['Fury'])];
  applyCorrections(other);
  assert.deepEqual(other[0].classification.domain, ['Fury']);
});

test('shared/card-corrections.json is well formed', () => {
  const c = loadCorrections();
  assert.match(c.checked, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(c.cards.length >= 32);
  const names = new Set();
  for (const e of c.cards) {
    assert.ok(e.name && e.set && e.riot, JSON.stringify(e));
    assert.ok(!names.has(e.name), `${e.name} is listed twice`);
    names.add(e.name);
    assert.ok(e.domain || e.type || e.tags, `${e.name} fixes nothing`);
    if (e.tags) assert.ok(Array.isArray(e.tags) && e.tags.every((t) => typeof t === 'string' && t.trim()), e.name);
    if (e.domain) assert.ok(e.domain.length && e.domain.every((d) => DOMAINS.includes(d)), e.name);
    if (e.type) assert.ok(TYPES.includes(e.type), e.name);
  }
});
