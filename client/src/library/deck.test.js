import { describe, expect, it } from 'vitest';
import { buildPrintingGroups, normalizeCard } from '../filters/normalize.js';
import {
  addCopies,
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
  insertSummary,
  insertCombo,
  moveCard,
  placeCard,
  sectionStatus,
  slotProblem,
  withSections,
} from './deck.js';

let n = 0;
function card({ id, name, type = 'Unit', supertype = null, domain = ['Fury'], tags = [], meta = {}, price, energy = null, might = null } = {}) {
  return normalizeCard({
    id: id ?? `t-${++n}`,
    name,
    public_code: `OGN-${String(++n).padStart(3, '0')}/298`,
    classification: { type, supertype, domain, rarity: 'Common' },
    attributes: { energy, might },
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
const rune = card({ id: 'rune', name: 'Fury Rune', type: 'Rune', supertype: 'Basic', price: { usd: 0.05, eur: 0.02 } });
const calmRune = card({ id: 'calm-rune', name: 'Calm Rune', type: 'Rune', supertype: 'Basic', domain: ['Calm'] });
const sig = card({ id: 'sig', name: 'Super Mega Death Rocket! - Jinx', type: 'Spell', supertype: 'Signature', domain: ['Fury', 'Chaos'], tags: ['Jinx'] });
const otherSig = card({ id: 'osig', name: 'Icathian Rain - Kai\'Sa', type: 'Spell', supertype: 'Signature', domain: ['Fury'], tags: ["Kai'Sa"] });

const all = [legend, champ, champAlt, otherChamp, unit, calmUnit, colorless, ...battlefields, rune, calmRune, sig, otherSig];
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
  it('search: name only, base printings, runes included; filtered by the legend once chosen', () => {
    const ids = (q, l) => searchDeckCards(all, q, l).map((c) => c.id);
    expect(ids('jinx', null)).toEqual(['legend', 'champ', 'sig']); // alt art is not a separate result
    expect(ids('rune', null)).toEqual(['rune', 'calm-rune']);
    expect(ids('rune', legend)).toEqual(['rune']);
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
    expect(targetSection(champ, emptyDeck(), lookup)).toBe('main'); // no legend yet: main deck
    deck = add(deck, champ);
    expect(deck.champion).toBe('champ');
    deck = add(deck, champ); // the champion slot is taken: a second copy goes to the main deck
    expect(deck.main).toEqual(['champ']);
    deck = add(deck, battlefields[0]);
    expect(deck.battlefields).toEqual(['bf1']);
    deck = add(deck, unit, { sideboard: true });
    expect(deck.sideboard).toEqual(['unit']);
    deck = add(deck, rune);
    deck = add(deck, rune, { sideboard: true }); // runes always go to the runes
    expect(deck.runes).toEqual(['rune', 'rune']);
  });
  it('lets sections go past their size (flagged as over), and replaces the legend', () => {
    let deck = emptyDeck();
    for (const b of battlefields) deck = add(deck, b); // 4 of 3
    for (let i = 0; i < 40; i++) deck = add(deck, unit); // 40 of 39
    for (let i = 0; i < 13; i++) deck = add(deck, rune); // 13 of 12
    for (let i = 0; i < 11; i++) deck = add(deck, unit, { sideboard: true }); // 11 of 10
    expect([deck.battlefields.length, deck.main.length, deck.runes.length, deck.sideboard.length]).toEqual([4, 40, 13, 11]);
    deck = add(deck, legend);
    expect(add(deck, legend).legend).toBe('legend');
    expect(sectionStatus(deck)).toEqual([
      { section: 'champion', label: 'Champion', count: 0, limit: 1, state: 'short' },
      { section: 'battlefields', label: 'Battlefields', count: 4, limit: 3, state: 'over' },
      { section: 'runes', label: 'Runes', count: 13, limit: 12, state: 'over' },
      { section: 'main', label: 'Main deck', count: 40, limit: 39, state: 'over' },
      { section: 'sideboard', label: 'Sideboard', count: 11, limit: 10, state: 'over' },
    ]);
    expect(sectionStatus({ ...emptyDeck(), legend: 'legend', champion: 'champ', battlefields: ['bf1', 'bf2', 'bf3'], runes: Array(12).fill('rune'), main: Array(39).fill('unit') })).toEqual([]);
  });
  it('champion slot: only with a matching legend, never overwritten', () => {
    const noLegend = add(emptyDeck(), champ);
    expect([noLegend.champion, noLegend.main]).toEqual([null, ['champ']]);
    expect(placeCard(emptyDeck(), champ, 'champion', 0, lookup).error).toMatch(/Choose a legend first/);
    const withLegend = add(add(emptyDeck(), legend), champ);
    expect(withLegend.champion).toBe('champ');
    const second = add(withLegend, champAlt); // slot taken: the other printing goes to the main deck
    expect([second.champion, second.main]).toEqual(['champ', ['champ-a']]);
    expect(placeCard(withLegend, champAlt, 'champion', 0, lookup).error).toBe('Remove the current champion first');
    expect(add(add(emptyDeck(), legend), otherChamp).main).toEqual(['ahri']); // another champion's tag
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
    const deck = { ...emptyDeck(), legend: 'legend', champion: 'champ', battlefields: ['bf1', 'bf2', 'bf3'], runes: ['rune', 'rune'], main: ['champ', 'champ-a', 'unit', 'sig'] };
    expect(deckWarnings(deck, lookup)).toEqual([]);
  });
  it("flags runes outside the legend's domains and cards in the wrong section", () => {
    const deck = { ...emptyDeck(), legend: 'legend', runes: ['calm-rune'], main: ['bf1'] };
    const w = deckWarnings(deck, lookup);
    expect(w).toContain("Calm Rune is outside the legend's domains");
    expect(w).toContain('Battlefield 1 is in the main deck: battlefields have their own slots');
  });
});

describe('prices and the text list', () => {
  const deck = { ...emptyDeck('Jinx'), legend: 'legend', champion: 'champ', battlefields: ['bf1'], runes: ['rune', 'rune'], main: ['unit', 'unit', 'champ-a'], sideboard: ['unit'] };
  it('totals the chosen printings and counts the unpriced', () => {
    expect(deckTotals(deck, lookup)).toEqual({ count: 9, usd: 2.57, eur: 3.25, missingUsd: 1, missingEur: 1 });
    // Swapping the champion to its alternate art changes the total
    expect(deckTotals(replacePrinting(deck, 'champion', 'champ', 'champ-a'), lookup).usd).toBe(4.03);
  });
  it('lists quantities per section, naming non-base printings', () => {
    const list = deckList(deck, lookup);
    expect(list.map((s) => [s.label, s.count, s.limit])).toEqual([
      ['Legend', 1, 1],
      ['Champion', 1, 1],
      ['Battlefields', 1, 3],
      ['Runes', 2, 12],
      ['Main deck', 3, 39],
      ['Sideboard', 1, 10],
    ]);
    expect(list[4].rows).toEqual([
      { id: 'unit', qty: 2, name: 'Blazing Scorcher' },
      { id: 'champ-a', qty: 1, name: 'Jinx - Demolitionist (ALT)' },
    ]);
    expect(deckText({ ...deck, main: ['gone-1'] }, lookup)).toContain('Main deck:\n1 Unknown card (gone-1)');
  });
});

describe('drag and drop', () => {
  const base = { ...emptyDeck(), legend: 'legend', battlefields: ['bf1', 'bf2'], runes: ['rune'], main: ['unit', 'unit', 'champ', 'sig'], sideboard: ['gear'] };
  it('slot rules', () => {
    const where = (c) => ['legend', 'champion', 'battlefields', 'runes', 'main', 'sideboard'].filter((s) => !slotProblem(c, s, base, lookup));
    expect(where(legend)).toEqual(['legend']);
    expect(where(champ)).toEqual(['champion', 'main', 'sideboard']);
    expect(where(otherChamp)).toEqual(['main', 'sideboard']); // doesn't match the Jinx legend
    expect(where(unit)).toEqual(['main', 'sideboard']);
    expect(where(battlefields[0])).toEqual(['battlefields']);
    expect(where(rune)).toEqual(['runes']);
    expect(slotProblem(legend, 'main', base, lookup)).toBe('Legends have their own slot');
    expect(slotProblem(unit, 'champion', base, lookup)).toBe('Only a champion unit goes in the champion slot');
  });
  it('drops a search result at a position, refusing the wrong slot', () => {
    expect(placeCard(base, colorless, 'main', 1, lookup).deck.main).toEqual(['unit', 'unit', 'gear', 'champ', 'sig']);
    expect(placeCard(base, unit, 'main', 3, lookup).deck.main).toEqual(['unit', 'unit', 'unit', 'champ', 'sig']); // joins its tile
    expect(placeCard(base, battlefields[2], 'battlefields', 0, lookup).deck.battlefields).toEqual(['bf3', 'bf1', 'bf2']);
    expect(placeCard(base, battlefields[2], 'main', 0, lookup).error).toBe('Battlefields have their own slots');
    expect(placeCard(base, unit, 'champion', 0, lookup).error).toMatch(/champion unit/);
    const full = { ...base, battlefields: ['bf1', 'bf2', 'bf3'] };
    expect(placeCard(full, battlefields[3], 'battlefields', 0, lookup).deck.battlefields).toEqual(['bf4', 'bf1', 'bf2', 'bf3']); // over 3: allowed, flagged
  });
  it('reorders within a section and moves one copy between sections', () => {
    expect(moveCard(base, { section: 'main', id: 'sig' }, { section: 'main', index: 0 }, lookup).deck.main).toEqual(['sig', 'unit', 'unit', 'champ']);
    expect(moveCard(base, { section: 'main', id: 'unit' }, { section: 'main', index: Infinity }, lookup).deck.main).toEqual(['champ', 'sig', 'unit', 'unit']);
    expect(moveCard(base, { section: 'battlefields', id: 'bf2', index: 1 }, { section: 'battlefields', index: 0 }, lookup).deck.battlefields).toEqual(['bf2', 'bf1']);
    const moved = moveCard(base, { section: 'main', id: 'unit' }, { section: 'sideboard', index: 0 }, lookup).deck;
    expect(moved.main).toEqual(['unit', 'champ', 'sig']);
    expect(moved.sideboard).toEqual(['unit', 'gear']);
    const champion = moveCard(base, { section: 'main', id: 'champ' }, { section: 'champion', index: 0 }, lookup).deck;
    expect([champion.champion, champion.main]).toEqual(['champ', ['unit', 'unit', 'sig']]);
    expect(moveCard(base, { section: 'main', id: 'unit' }, { section: 'runes', index: 0 }, lookup).error).toBe('Only runes go here');
    expect(moveCard({ ...base, champion: 'champ' }, { section: 'main', id: 'champ' }, { section: 'champion', index: 0 }, lookup).error).toMatch(/Remove the current champion/);
  });
});

describe('adding a combo', () => {
  it('adds each card x times where it belongs, skipping what does not fit', () => {
    const deck = { ...emptyDeck(), legend: 'legend', battlefields: ['bf1'] };
    const r = insertCombo(deck, ['unit', 'champ', 'bf1', 'bf2', 'legend', 'rune'], 2, lookup);
    expect(r.deck.main).toEqual(['unit', 'unit', 'champ']);
    expect(r.deck.champion).toBe('champ');
    expect(r.deck.battlefields).toEqual(['bf1', 'bf2']); // one of each battlefield
    expect(r.deck.runes).toEqual(['rune', 'rune']);
    expect(r.added).toBe(7);
    expect(r.skipped).toEqual({ 'battlefield already in the deck': 3, 'legend already in the deck': 2 });
    expect(insertSummary(r)).toBe('Added 7, skipped 5: battlefield already in the deck (3), legend already in the deck (2)');
  });
  it('adds past the main deck size (it is flagged, not refused)', () => {
    const deck = { ...emptyDeck(), main: Array(38).fill('gear') };
    const r = insertCombo(deck, ['unit'], 3, lookup);
    expect(r.deck.main.length).toBe(41);
    expect(insertSummary(r)).toBe('Added 3');
  });
  it('old decks without runes get every section', () => {
    expect(withSections({ name: 'Old', main: ['unit'] })).toEqual({ ...emptyDeck('Old'), main: ['unit'] });
  });
});

describe('adding ×1 ×2 ×3 from the search', () => {
  const base = { ...emptyDeck(), legend: 'legend' };
  it('adds that many copies where a click would put them', () => {
    const r = addCopies(base, unit, 3, lookup);
    expect(r).toMatchObject({ added: 3 });
    expect(r.deck.main).toEqual(['unit', 'unit', 'unit']);
    expect(addCopies(base, unit, 1, lookup).deck.main).toEqual(['unit']);
  });
  it('follows the same rules as clicks: a 4th copy is only a warning, so all three go in', () => {
    const r = addCopies(addCopies(base, unit, 2, lookup).deck, unit, 3, lookup);
    expect(r.added).toBe(3);
    expect(r.deck.main.filter((id) => id === 'unit')).toHaveLength(5);
    expect(addCopies(base, unit, 0, lookup)).toEqual({ deck: base, added: 0 });
  });

});
