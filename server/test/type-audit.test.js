// Tests for npm run audit:types (typeAudit.js) and the type and tag fixes it found: Riot's Radiance
// feed swaps some cards' types (Rally for War, a Fury spell, showed under Fury + Gear) and gives
// many no tags. No network: small samples in each source's shape.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addFixes, altTypes, auditTypes, codeOf, openriftByCode, riftcodexByCode, tagKey } from '../src/typeAudit.js';
import { applyCorrections } from '../src/catalog.js';

// Cards as Riot's feed has them, in the app's shape
const card = (code, name, type, { tags = [], alt = `Riftbound ${type}: ${name}.`, supertype = null, domain = ['Fury'] } = {}) => ({
  id: code.toLowerCase(),
  name,
  public_code: `${code}/167`,
  set: { set_id: code.split('-')[0] },
  classification: { type, supertype, rarity: 'Common', domain },
  tags,
  media: { accessibility_text: alt },
});
// OpenRift's catalog: cards by id, printings with their codes
const catalog = (entries) => ({
  cards: Object.fromEntries(entries.map(([code, types, tags = [], superTypes = []], i) => [`c${i}`, { types: types.map((t) => t.toLowerCase()), superTypes, tags }])),
  printings: entries.map(([code], i) => ({ shortCode: code, publicCode: `${code}/167`, cardId: `c${i}` })),
});

test('altTypes: the type(s) in Riot\'s image description', () => {
  assert.deepEqual(altTypes('Riftbound Spell: Rally for War. Choose an occupied enemy battlefield.'), ['Spell']);
  assert.deepEqual(altTypes('Riftbound Unit, Gear: Patched Porobot. (I enter exhausted.)'), ['Unit', 'Gear']);
  assert.equal(altTypes('Riftbound None: Something.'), null);
  assert.equal(altTypes('A picture of a card'), null);
  assert.equal(altTypes(undefined), null);
});

test('codes and tags compare the way the sources write them', () => {
  assert.equal(codeOf({ public_code: 'RAD-007/167' }), 'RAD-007');
  assert.equal(codeOf({ shortCode: 'ogn-235' }), 'OGN-235');
  assert.equal(codeOf({ riftbound_id: 'ogn-235-298' }), 'OGN-235'); // Riftcodex
  assert.equal(tagKey('Kai’Sa'), tagKey("Kai'Sa"));
});

test('auditTypes: a type two sources agree on against Riot\'s field is a fix', () => {
  const cards = [
    card('RAD-007', 'Rally for War', 'Gear', { alt: 'Riftbound Spell: Rally for War. Choose an occupied enemy battlefield.' }),
    card('RAD-012', 'Runeblade Anvil', 'Unit', { alt: 'Riftbound Gear: Runeblade Anvil.' }),
    card('OGN-001', 'Blazing Scorcher', 'Unit'), // right everywhere
    card('VEN-058', 'Patched Porobot', 'Unit', { alt: 'Riftbound Unit, Gear: Patched Porobot.' }), // two types: left alone
    card('UNL-T04', 'Buff', null, { alt: '' }), // a token: left out
    card('RAD-099', 'Odd One', 'Unit', { alt: 'Riftbound Spell: Odd One.' }), // only Riot's text disagrees: listed, no fix
  ];
  const openrift = openriftByCode(catalog([['RAD-007', ['Spell']], ['RAD-012', ['Gear']], ['OGN-001', ['Unit']], ['VEN-058', ['Unit', 'Gear']], ['UNL-T04', ['Other']], ['RAD-099', ['Unit']]]));
  const found = auditTypes(cards, { openrift });
  const types = found.filter((f) => f.field === 'type');
  assert.deepEqual(types.map((f) => [f.code, f.ours, f.fix]), [['RAD-007', 'Gear', 'Spell'], ['RAD-012', 'Unit', 'Gear']]);
  assert.deepEqual(types[0].sources, { riot: 'Spell', openrift: 'Spell', riftcodex: null });
});

test('auditTypes: tags fill in a card without any; two sources agreeing replace Riot\'s; conventions are left', () => {
  const cards = [
    card('RAD-018', 'Drakehound Packmaster', 'Unit'), // Riot: no tags
    card('OGN-235', 'Karma - Channeler', 'Unit', { tags: ['Vi', 'Ionia'], domain: ['Order'] }), // Riot's mistake
    card('VEN-171', 'Riven - Shattered', 'Unit', { tags: ['Riven'] }), // OpenRift adds a region; Riftcodex agrees with Riot
    card('RAD-002', 'Banner of Conquest', 'Gear', { tags: ['Device'] }), // Riot's "Device": listed to look at
    card('UNL-029A', 'Red Brambleback', 'Unit'), // no tags at Riot or Riftcodex: OpenRift alone doesn't decide
  ];
  const openrift = openriftByCode(catalog([['RAD-018', ['Unit'], ['Noxus']], ['OGN-235', ['Unit'], ['Karma', 'Ionia']], ['VEN-171', ['Unit'], ['Riven', 'Noxus']], ['RAD-002', ['Gear'], []], ['UNL-029A', ['Unit'], ['Ionia']]]));
  const riftcodex = riftcodexByCode([
    { riftbound_id: 'ogn-235-298', classification: { type: 'Unit', supertype: null }, tags: ['Karma', 'Ionia'] },
    { riftbound_id: 'ven-171-166', classification: { type: 'Unit', supertype: null }, tags: ['Riven'] },
    { riftbound_id: 'unl-029a-219', classification: { type: 'Unit', supertype: null }, tags: [] },
  ]);
  const tags = auditTypes(cards, { openrift, riftcodex }).filter((f) => f.field === 'tags');
  assert.deepEqual(tags.map((f) => [f.code, f.fix]), [['RAD-018', ['Noxus']], ['OGN-235', ['Karma', 'Ionia']], ['RAD-002', null]]);
});

test('addFixes and applyCorrections: the fixes reach every printing on the next sync', () => {
  const corrections = { cards: [{ set: 'RAD', name: 'Runeblade Anvil', riot: { domain: [] }, domain: ['Fury'] }] };
  const findings = [
    { set: 'RAD', name: 'Rally for War', field: 'type', ours: 'Gear', fix: 'Spell' },
    { set: 'RAD', name: 'Runeblade Anvil', field: 'type', ours: 'Unit', fix: 'Gear' }, // added to its existing entry
    { set: 'OGN', name: 'Karma - Channeler', field: 'tags', ours: ['Vi', 'Ionia'], fix: ['Karma', 'Ionia'] },
    { set: 'RAD', name: 'Banner of Conquest', field: 'tags', ours: ['Device'], fix: null }, // nothing to add
  ];
  assert.equal(addFixes(corrections, findings), 3);
  assert.equal(addFixes(corrections, findings), 0); // already there
  assert.deepEqual(corrections.cards.find((e) => e.name === 'Runeblade Anvil'), { set: 'RAD', name: 'Runeblade Anvil', riot: { domain: [], type: 'Unit' }, domain: ['Fury'], type: 'Gear' });
  const cards = [
    card('RAD-007', 'Rally for War', 'Gear'),
    card('RAD-012', 'Runeblade Anvil', 'Unit', { domain: [] }),
    card('OGN-235', 'Karma - Channeler', 'Unit', { tags: ['Vi', 'Ionia'] }),
    card('SFD-237', 'Karma - Channeler', 'Unit', { tags: ['Karma'] }), // another set's printing: untouched
  ];
  applyCorrections(cards, corrections);
  assert.deepEqual(cards.map((c) => [c.name, c.classification.type, c.tags]), [
    ['Rally for War', 'Spell', []],
    ['Runeblade Anvil', 'Gear', []],
    ['Karma - Channeler', 'Unit', ['Karma', 'Ionia']],
    ['Karma - Channeler', 'Unit', ['Karma']],
  ]);
  // Riot changing its tags since: Riot's are kept (and the sync reports the entry to look at)
  const changed = [card('OGN-235', 'Karma - Channeler', 'Unit', { tags: ['Karma', 'Ionia', 'Mage'] })];
  applyCorrections(changed, corrections);
  assert.deepEqual(changed[0].tags, ['Karma', 'Ionia', 'Mage']);
});

test('the shipped corrections put Rally for War back among the spells, out of Fury + Gear', async () => {
  const { loadCorrections } = await import('../src/catalog.js');
  const cards = [card('RAD-007', 'Rally for War', 'Gear'), card('RAD-101', "An Offer You Can't Refuse", 'Gear', { domain: ['Chaos'] }), card('RAD-120', 'Meticulous Restorationist', 'Gear', { domain: ['Mind'] })];
  applyCorrections(cards, loadCorrections());
  assert.deepEqual(cards.map((c) => c.classification.type), ['Spell', 'Spell', 'Unit']);
  const furyGear = cards.filter((c) => c.classification.type === 'Gear' && c.classification.domain.includes('Fury'));
  assert.deepEqual(furyGear, []);
});
