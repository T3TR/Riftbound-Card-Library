import { describe, expect, it } from 'vitest';
import { buildPrintingGroups, normalizeCard } from '../filters/normalize.js';
import { deckOwned, ownedByCard, ownedLabel, ownedTreatments } from './collection.js';

let n = 0;
const card = (name, meta = {}, type = 'Unit') =>
  normalizeCard({
    id: `o${++n}`, name, public_code: `OGN-${String(n).padStart(3, '0')}${meta.alternate_art ? 'a' : ''}/298`,
    classification: { type, supertype: null, domain: ['Fury'], rarity: 'Common' },
    attributes: {}, text: { plain: '' }, set: { set_id: 'OGN' }, tags: [],
    metadata: { alternate_art: false, overnumbered: false, signature: false, ...meta },
  });
const cleave = card('Cleave', {}, 'Spell'); // o1
const cleaveAlt = card('Cleave', { alternate_art: true }, 'Spell'); // o2, another printing
const rune = card('Fury Rune', {}, 'Rune'); // o3
const legend = card('Jinx - Loose Cannon', {}, 'Legend'); // o4
const other = card('Hextech Ray', {}, 'Spell'); // o5
const all = [cleave, cleaveAlt, rune, legend, other];
buildPrintingGroups(all);
const lookup = new Map(all.map((c) => [c.id, c]));
const collection = { entries: [{ id: 'o1', qty: 2 }, { id: 'o2', qty: 3 }, { id: 'o3', qty: 4 }, { id: 'gone', qty: 9 }] };
const owned = ownedByCard(collection, lookup);

describe('owned cards', () => {
  it('adds up every printing of a card', () => {
    expect(owned.get(cleave._n.printingKey).total).toBe(5);
    expect(owned.get(rune._n.printingKey).total).toBe(4);
    expect(owned.has(other._n.printingKey)).toBe(false);
  });
  it('labels the card detail "— N owned", with a per-printing tooltip', () => {
    const l = ownedLabel(cleaveAlt, owned);
    expect(l.text).toBe('— 5 owned');
    expect(l.title.split('\n')).toHaveLength(2);
    expect(ownedLabel(rune, owned)).toEqual({ text: '— 4 owned', title: '', total: 4 }); // one printing: no tooltip
    expect(ownedLabel(other, owned).text).toBe('— 0 owned');
  });
  it('lists the owned treatments: REG and FOIL for the base printing, the codes for variants', () => {
    const c = { entries: [{ id: 'o1', qty: 2 }, { id: 'o1', qty: 1, foil: true }, { id: 'o2', qty: 1, foil: true }] };
    expect(ownedTreatments(cleave, ownedByCard(c, lookup))).toEqual([
      { codes: ['REG'], qty: 2 },
      { codes: ['FOIL'], qty: 1 },
      { codes: ['ALT'], qty: 1 },
    ]);
    expect(ownedTreatments(other, owned)).toEqual([]);
  });
  it('counts a deck\'s owned copies by card, capped at what the deck needs', () => {
    const deck = { legend: 'o4', champion: null, battlefields: [], runes: Array(6).fill('o3'), main: ['o1', 'o1', 'o1', 'o5'], sideboard: ['o2', 'o2', 'o2'] };
    const r = deckOwned(deck, owned, lookup);
    // legend 0/1, runes 4/6, Cleave 3/3 (5 owned, any printing), Hextech Ray 0/1
    expect([r.owned, r.total]).toEqual([7, 11]);
    // the sideboard gets what the deck didn't use: 2 Cleave left
    expect([r.sideboard.owned, r.sideboard.total]).toEqual([2, 3]);
    expect(deckOwned({ main: ['nope'] }, owned, lookup)).toEqual({ owned: 0, total: 1, sideboard: { owned: 0, total: 0 } });
  });
});
