import { describe, expect, it } from 'vitest';
import { buildPrintingGroups, normalizeCard } from '../filters/normalize.js';
import {
  addCard,
  deckList,
  deckText,
  deckTotals,
  deckWarnings,
  emptyDeck,
  fitsDomains,
  removeCard,
  replacePrinting,
  searchDeckCards,
  targetSection,
} from './rules.js';

let n = 0;
function card({ id, name, type = 'Unit', supertype = null, domain = ['Fury'], tags = [], meta = {}, price } = {}) {
  return normalizeCard({
    id: id ?? `t-${++n}`,
    name,
    public_code: `OGN-${String(++n).padStart(3, '0')}/298`,
    classification: { type, supertype, domain, rarity: 'Common' },
    attributes: {},
    text: { plain: '' },
    set: { set_id: 'OGN' },
    tags,
    metadata: { alternate_art: false, overnumbered: false, signature: false, ...meta },
    ...(price ? { price } : {}),
  });
}

const legend = card({ id: 'legend', name: 'Jinx - Loose Cannon', type: 'Legend', domain: ['Fury', 'Chaos'], tags: ['Jinx'], price: { usd: 0.27, eur: 0.22 } });
const champ = card({ id: 'champ', name: 'Jinx - Demolitionist', supertype: 'Champion', tags: ['Jinx', 'Zaun'], price: { usd: 0.22, eur: 0.2 } });
const champAlt = card({ id: 'champ-a', name: 'Jinx - Demolitionist', supertype: 'Champion', tags: ['Jinx', 'Zaun'], meta: { alternate_art: true }, price: { usd: 1.68, eur: 2.64 } });
const otherChamp = card({ id: 'ahri', name: 'Ahri - Inquisitive', supertype: 'Champion', domain: ['Calm'], tags: ['Ahri'], price: { usd: 3.57 } });
const unit = card({ id: 'unit', name: 'Blazing Scorcher', domain: ['Fury'], price: { usd: 0.1, eur: 0.05 } });
const calmUnit = card({ id: 'calm', name: 'Calm Thing', domain: ['Calm'] });
const colorless = card({ id: 'gear', name: 'Colorless Gear', type: 'Gear', domain: ['Colorless'] });
const bf = (i) => card({ id: `bf${i}`, name: `Battlefield ${i}`, type: 'Battlefield', domain: [] });
const battlefields = [bf(1), bf(2), bf(3), bf(4)];
const rune = card({ id: 'rune', name: 'Fury Rune', type: 'Rune', supertype: 'Basic' });
const sig = card({ id: 'sig', name: 'Super Mega Death Rocket! - Jinx', type: 'Spell', supertype: 'Signature', domain: ['Fury', 'Chaos'], tags: ['Jinx'] });
const otherSig = card({ id: 'osig', name: 'Icathian Rain - Kai\'Sa', type: 'Spell', supertype: 'Signature', domain: ['Fury'], tags: ["Kai'Sa"] });

const all = [legend, champ, champAlt, otherChamp, unit, calmUnit, colorless, ...battlefields, rune, sig, otherSig];
buildPrintingGroups(all); // marks base printings
const lookup = new Map(all.map((c) => [c.id, c]));

const add = (deck, c, opts) => {
  const r = addCard(deck, c, lookup, opts);
  if (r.error) throw new Error(r.error);
  return r.deck;
};

describe('legend domains', () => {
  it('keeps cards whose domains are all the legend\'s (Colorless always fits)', () => {
    expect(fitsDomains(unit, legend)).toBe(true);
    expect(fitsDomains(calmUnit, legend)).toBe(false);
    expect(fitsDomains(colorless, legend)).toBe(true);
    expect(fitsDomains(battlefields[0], legend)).toBe(true);
    expect(fitsDomains(calmUnit, null)).toBe(true);
  });
  it('search: name only, base printings, no runes; filtered by the legend once chosen', () => {
    const ids = (q, l) => searchDeckCards(all, q, l).map((c) => c.id);
    expect(ids('jinx', null)).toEqual(['legend', 'champ', 'sig']); // alt art is not a separate result
    expect(ids('', null)).not.toContain('rune');
    expect(ids('', legend)).not.toContain('calm');
    expect(ids('', legend)).not.toContain('ahri');
    expect(ids('', null)).toContain('ahri');
  });
});

describe('adding and removing', () => {
  it('sends cards to the right section', () => {
    let deck = add(emptyDeck(), legend);
    expect(deck.legend).toBe('legend');
    expect(targetSection(champ, deck, lookup)).toBe('champion');
    expect(targetSection(otherChamp, deck, lookup)).toBe('main'); // not the legend's champion
    deck = add(deck, champ);
    expect(deck.champion).toBe('champ');
    deck = add(deck, champ); // the champion slot is taken: a second copy goes to the main deck
    expect(deck.main).toEqual(['champ']);
    deck = add(deck, battlefields[0]);
    expect(deck.battlefields).toEqual(['bf1']);
    deck = add(deck, unit, { sideboard: true });
    expect(deck.sideboard).toEqual(['unit']);
  });
  it('enforces section limits and replaces the legend', () => {
    let deck = emptyDeck();
    for (const b of battlefields.slice(0, 3)) deck = add(deck, b);
    expect(addCard(deck, battlefields[3], lookup).error).toMatch(/Battlefields is full/);
    for (let i = 0; i < 39; i++) deck = { ...deck, main: [...deck.main, 'unit'] };
    expect(addCard(deck, unit, lookup).error).toMatch(/Main deck is full \(39\)/);
    for (let i = 0; i < 10; i++) deck = add(deck, unit, { sideboard: true });
    expect(addCard(deck, unit, lookup, { sideboard: true }).error).toMatch(/Sideboard is full \(10\)/);
    deck = add(deck, legend);
    expect(add(deck, legend).legend).toBe('legend');
  });
  it('removes one copy, and swaps printings', () => {
    let deck = { ...emptyDeck(), champion: 'champ', main: ['champ', 'unit', 'champ'] };
    deck = removeCard(deck, 'main', 'champ');
    expect(deck.main).toEqual(['champ', 'unit']);
    expect(removeCard(deck, 'champion', 'champ').champion).toBeNull();
    deck = replacePrinting(deck, 'main', 'champ', 'champ-a');
    expect(deck.main).toEqual(['champ-a', 'unit']);
    expect(replacePrinting(deck, 'champion', 'champ', 'champ-a').champion).toBe('champ-a');
  });
});

describe('warnings', () => {
  it('flags copies over 3 (any printing), wrong champion, domains, signatures, duplicate battlefields and unknown ids', () => {
    const deck = {
      ...emptyDeck(),
      legend: 'legend',
      champion: 'ahri',
      battlefields: ['bf1', 'bf1'],
      main: ['champ', 'champ-a', 'champ', 'champ-a', 'calm', 'sig', 'osig', 'gone-001'],
    };
    const w = deckWarnings(deck, lookup);
    expect(w).toContain("Ahri - Inquisitive doesn't match the legend Jinx - Loose Cannon");
    expect(w).toContain('Jinx - Demolitionist: 4 copies (at most 3)');
    expect(w).toContain('Calm Thing is outside the legend\'s domains');
    expect(w).toContain('Ahri - Inquisitive is outside the legend\'s domains');
    expect(w).toContain("Icathian Rain - Kai'Sa is another champion's signature card");
    expect(w).toContain('Battlefields must all be different');
    expect(w).toContain('1 card no longer in the card data (kept in the deck)');
    expect(w.some((x) => x.includes('Super Mega Death Rocket'))).toBe(false); // Jinx's own signature
  });
  it('a clean deck has no warnings', () => {
    const deck = { ...emptyDeck(), legend: 'legend', champion: 'champ', battlefields: ['bf1', 'bf2', 'bf3'], main: ['champ', 'champ-a', 'unit', 'sig'] };
    expect(deckWarnings(deck, lookup)).toEqual([]);
  });
});

describe('prices and the text list', () => {
  const deck = { ...emptyDeck('Jinx'), legend: 'legend', champion: 'champ', battlefields: ['bf1'], main: ['unit', 'unit', 'champ-a'], sideboard: ['unit'] };
  it('totals the chosen printings and counts the unpriced', () => {
    expect(deckTotals(deck, lookup)).toEqual({ count: 7, usd: 2.47, eur: 3.21, missingUsd: 1, missingEur: 1 });
    // Swapping the champion to its alternate art changes the total
    expect(deckTotals(replacePrinting(deck, 'champion', 'champ', 'champ-a'), lookup).usd).toBe(3.93);
  });
  it('lists quantities per section, naming non-base printings', () => {
    const list = deckList(deck, lookup);
    expect(list.map((s) => [s.label, s.count, s.limit])).toEqual([
      ['Legend', 1, 1],
      ['Champion', 1, 1],
      ['Battlefields', 1, 3],
      ['Main deck', 3, 39],
      ['Sideboard', 1, 10],
    ]);
    expect(list[3].rows).toEqual([
      { id: 'unit', qty: 2, name: 'Blazing Scorcher' },
      { id: 'champ-a', qty: 1, name: 'Jinx - Demolitionist (ALT)' },
    ]);
    expect(deckText({ ...deck, main: ['gone-1'] }, lookup)).toContain('Main deck:\n1 Unknown card (gone-1)');
  });
});
