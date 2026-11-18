import { describe, expect, it } from 'vitest';
import { buildPrintingGroups, normalizeCard } from '../filters/normalize.js';
import { addToSynergy, compareCost, emptySynergy, removeFromSynergy, replaceInSynergy, synergyRows, synergyText, synergyTotals } from './synergy.js';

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

describe('synergies', () => {
  it('hold each card once (any printing)', () => {
    let syn = emptySynergy('Burn');
    syn = addToSynergy(syn, lookup.get('fc'), lookup).synergy;
    expect(addToSynergy(syn, lookup.get('fc'), lookup).error).toBe('Fury Chaos is already in this synergy');
    expect(addToSynergy(syn, lookup.get('fc-alt'), lookup).error).toMatch(/already/);
    syn = replaceInSynergy(syn, 'fc', 'fc-alt');
    expect(syn.cards).toEqual(['fc-alt']);
    expect(removeFromSynergy(syn, 'fc-alt').cards).toEqual([]);
  });

  it('sort by energy (none last), then might (none first), then name', () => {
    const sorted = ['fx', 'f1m2', 'f1', 'f0', 'f1m1'].map((id) => lookup.get(id)).sort(compareCost).map((c) => c.id);
    expect(sorted).toEqual(['f0', 'f1', 'f1m1', 'f1m2', 'fx']);
  });

  it('rows by domain: only rows with cards, single domains first, then combinations, Colorless after the colours', () => {
    const syn = { name: 'Mix', cards: ['fc', 'fx', 'c3', 'f1m2', 'cl', 'f1', 'f0', 'f1m1', 'gone-1'] };
    const rows = synergyRows(syn, lookup);
    expect(rows.map((r) => r.label)).toEqual(['Fury', 'Chaos', 'Colorless', 'Fury + Chaos', 'No longer in the card data']);
    expect(rows[0].cards.map((c) => c.id)).toEqual(['f0', 'f1', 'f1m1', 'f1m2', 'fx']);
    expect(rows[3].domains).toEqual(['Fury', 'Chaos']); // in domain order, whatever the card lists
    expect(rows[4].unknown).toEqual(['gone-1']);
    expect(synergyRows({ name: 'Only chaos', cards: ['c3'] }, lookup).map((r) => r.label)).toEqual(['Chaos']);
  });

  it('total price and text', () => {
    const syn = { name: 'Mix', cards: ['f1', 'f1m1', 'c3', 'fc', 'f1m2'] };
    expect(synergyTotals(syn, lookup)).toEqual({ count: 5, usd: 3.5, eur: 5.75, missingUsd: 2, missingEur: 1 });
    expect(synergyText(syn, lookup)).toBe('Fury:\nFury One\nFury One Might\nFury Bigger\n\nChaos:\nChaos Three\n\nFury + Chaos:\nFury Chaos');
  });
});
