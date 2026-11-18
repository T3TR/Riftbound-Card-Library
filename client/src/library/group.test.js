import { describe, expect, it } from 'vitest';
import { buildPrintingGroups, normalizeCard } from '../filters/normalize.js';
import {
  addToGroup,
  compareCost,
  emptyGroup,
  hasCopies,
  removeFromGroup,
  replaceInGroup,
  roomFor,
  setGroupType,
  groupColumns,
  groupText,
  groupTotals,
  withCards,
} from './group.js';

let n = 0;
function card({ id, name, type = 'Unit', domain = ['Fury'], energy = null, might = null, meta = {}, price } = {}) {
  return normalizeCard({
    id,
    name,
    public_code: `OGN-${String(++n).padStart(3, '0')}/298`,
    classification: { type, supertype: null, domain, rarity: 'Common' },
    attributes: { energy, might },
    text: { plain: '' },
    set: { set_id: 'OGN' },
    tags: [],
    metadata: { alternate_art: false, overnumbered: false, signature: false, ...meta },
    ...(price ? { price } : {}),
  });
}

const cards = [
  card({ id: 'f1', name: 'Fury One', energy: 1, price: { usd: 1, eur: 0.5 } }),
  card({ id: 'f1m1', name: 'Fury One Might', energy: 1, might: 1, price: { usd: 2, eur: 1 } }),
  card({ id: 'f1m2', name: 'Fury Bigger', energy: 1, might: 2 }),
  card({ id: 'f0', name: 'Fury Spell', type: 'Spell', energy: 0, price: { usd: 0.25 } }),
  card({ id: 'fx', name: 'Fury Free', energy: null }),
  card({ id: 'c3', name: 'Chaos Three', domain: ['Chaos'], energy: 3, might: 3, price: { usd: 0.5, eur: 0.25 } }),
  card({ id: 'fc', name: 'Fury Chaos', domain: ['Chaos', 'Fury'], energy: 2, might: 2, price: { eur: 4 } }),
  card({ id: 'cl', name: 'Colorless Gear', type: 'Gear', domain: ['Colorless'], energy: 1 }),
  card({ id: 'fc-alt', name: 'Fury Chaos', domain: ['Chaos', 'Fury'], energy: 2, might: 2, meta: { alternate_art: true }, price: { usd: 9, eur: 9 } }),
];
buildPrintingGroups(cards);
const lookup = new Map(cards.map((c) => [c.id, c]));
const get = (id) => lookup.get(id);

describe('group types', () => {
  it('older groups (no type, or the old "mechanical") load as synergies; new ones default to combo', () => {
    expect(withCards({ name: 'Old', type: 'mechanical', cards: [] }).type).toBe('synergy');
    expect(withCards({ name: 'Old', cards: ['f1'] }).type).toBe('synergy');
    expect(withCards({ name: 'C', type: 'combo', cards: [] }).type).toBe('combo');
    expect(emptyGroup('New').type).toBe('combo');
    expect(emptyGroup('New', 'synergy').type).toBe('synergy');
  });

  it('synergy: each card once (any printing)', () => {
    let syn = emptyGroup('Burn', 'synergy');
    syn = addToGroup(syn, get('fc'), lookup).group;
    expect(addToGroup(syn, get('fc'), lookup).error).toBe('Fury Chaos is already in this synergy');
    expect(addToGroup(syn, get('fc-alt'), lookup).error).toMatch(/already/);
    expect(roomFor(syn, get('fc'), lookup)).toBe(0);
    syn = replaceInGroup(syn, 'fc', 'fc-alt');
    expect(syn.cards).toEqual(['fc-alt']);
    expect(removeFromGroup(syn, 'fc-alt').cards).toEqual([]);
  });

  it('combo: up to 3 copies of a card (any printing), kept together', () => {
    let syn = emptyGroup('Combo');
    syn = addToGroup(syn, get('fc'), lookup).group;
    syn = addToGroup(syn, get('f1'), lookup).group;
    syn = addToGroup(syn, get('fc'), lookup).group;
    syn = addToGroup(syn, get('fc-alt'), lookup).group; // a third copy, another printing
    expect(syn.cards).toEqual(['fc', 'fc', 'f1', 'fc-alt']);
    expect(roomFor(syn, get('fc'), lookup)).toBe(0);
    expect(addToGroup(syn, get('fc'), lookup).error).toBe('Fury Chaos: at most 3 copies in a combo');
    expect(removeFromGroup(syn, 'fc').cards).toEqual(['fc', 'f1', 'fc-alt']); // one copy
    expect(groupTotals(syn, lookup)).toEqual({ count: 4, usd: 10, eur: 17.5, missingUsd: 2, missingEur: 0 });
  });

  it('a combo becoming a synergy keeps one copy of each card', () => {
    const combo = { name: 'C', type: 'combo', cards: ['fc', 'fc', 'f1', 'fc-alt'] };
    expect(hasCopies(combo, lookup)).toBe(true);
    expect(setGroupType(combo, 'synergy', lookup)).toEqual({ name: 'C', type: 'synergy', cards: ['fc', 'f1'] });
    expect(setGroupType({ ...combo, type: 'synergy' }, 'combo', lookup).type).toBe('combo');
    expect(hasCopies({ name: 'M', type: 'synergy', cards: ['f1', 'fc'] }, lookup)).toBe(false);
  });
});

describe('group columns', () => {
  it('sort by energy (none last), then might (none first), then name', () => {
    const sorted = ['fx', 'f1m2', 'f1', 'f0', 'f1m1'].map(get).sort(compareCost).map((c) => c.id);
    expect(sorted).toEqual(['f0', 'f1', 'f1m1', 'f1m2', 'fx']);
  });

  it('one column per domain or combination with cards: single domains first, Colorless after the colours', () => {
    const syn = { name: 'Mix', type: 'combo', cards: ['fc', 'fx', 'c3', 'f1m2', 'cl', 'f1', 'f1', 'f0', 'f1m1', 'gone-1'] };
    const cols = groupColumns(syn, lookup);
    expect(cols.map((c) => c.label)).toEqual(['Fury', 'Chaos', 'Colorless', 'Fury + Chaos', 'No longer in the card data']);
    expect(cols[0].items.map((i) => `${i.id}×${i.qty}`)).toEqual(['f0×1', 'f1×2', 'f1m1×1', 'f1m2×1', 'fx×1']);
    expect(cols[3].domains).toEqual(['Fury', 'Chaos']); // in domain order, whatever the card lists
    expect(cols[4].items).toEqual([{ card: null, id: 'gone-1', qty: 1 }]);
    expect(groupColumns({ name: 'Only chaos', cards: ['c3'] }, lookup).map((c) => c.label)).toEqual(['Chaos']);
  });

  it('text by column, with copies for combos', () => {
    expect(groupText({ name: 'C', type: 'combo', cards: ['f1', 'f1', 'c3'] }, lookup)).toBe('Fury:\n2 Fury One\n\nChaos:\n1 Chaos Three');
    expect(groupText({ name: 'M', type: 'synergy', cards: ['f1', 'c3', 'fc'] }, lookup)).toBe('Fury:\nFury One\n\nChaos:\nChaos Three\n\nFury + Chaos:\nFury Chaos');
  });
});
