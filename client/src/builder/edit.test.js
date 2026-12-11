import { describe, expect, it } from 'vitest';
import { addCombo, addTo, backTo, canAddCopy, moveRow, startTab, countIn, deckTables, powerSymbols, removeAll, removeCardFrom, removeMainCopy, removeMainRow, removeOne, searchTab, swapPrinting, tidyDeck } from './edit.js';
import { DEFAULT_TAGS, formatRgb, hexToRgb, hsvToRgb, parseRgb, rgbToHex, rgbToHsv, tagColor, tagStyle, toggleTag } from './tags.js';

const card = (id, name, type, { supertype = null, domains = [], energy = null, power = null, tags = [], base = true } = {}) => [
  id,
  { id, name, _n: { isBase: base, type, supertype, domains, energy, power, tags, printingKey: name.toLowerCase(), name: name.toLowerCase() } },
];
const lookup = new Map([
  card('ahri', 'Ahri, Alluring', 'Legend', { domains: ['Mind', 'Body'], tags: ['Ahri'] }),
  card('jinx', 'Jinx, Loose Cannon', 'Legend', { domains: ['Fury', 'Chaos'], tags: ['Jinx'] }),
  card('ahri-c', 'Ahri, Nine-Tailed Fox', 'Unit', { supertype: 'Champion', domains: ['Mind'], energy: 5, power: 1, tags: ['Ahri'] }),
  card('jinx-c', 'Jinx, Rebel', 'Unit', { supertype: 'Champion', domains: ['Fury'], energy: 4, tags: ['Jinx'] }),
  card('bf1', 'Abandoned Hall', 'Battlefield'),
  card('bf2', 'Targon Peak', 'Battlefield'),
  card('bf3', 'Sunken Temple', 'Battlefield'),
  card('bf4', 'Windswept Hillock', 'Battlefield'),
  card('mind-rune', 'Mind Rune', 'Rune', { domains: ['Mind'] }),
  card('fury-rune', 'Fury Rune', 'Rune', { domains: ['Fury'] }),
  card('bolt', 'Bolt', 'Spell', { domains: ['Mind'], energy: 1, power: 0 }),
  card('hybrid', 'Twin Strike', 'Spell', { domains: ['Mind', 'Body'], energy: 4, power: 2 }),
  card('axe', 'Axe', 'Gear', { domains: ['Colorless'], energy: 2 }),
  card('fire', 'Fireball', 'Spell', { domains: ['Fury'], energy: 3, power: 1 }),
]);
const cards = [...lookup.values()];
const empty = { legend: null, champion: null, battlefields: [], runes: [], main: [], sideboard: [] };

describe('search by tab', () => {
  it('the Legend tab offers every legend, whatever the domains', () => {
    expect(searchTab(cards, { tab: 'legend', query: '', domains: ['Mind'], deck: empty, lookup }).map((c) => c.id)).toEqual(['ahri', 'jinx']);
  });
  it("the Champion tab offers only the legend's champions", () => {
    const deck = { ...empty, legend: 'ahri' };
    expect(searchTab(cards, { tab: 'champion', query: '', domains: ['Mind', 'Body'], deck, lookup }).map((c) => c.id)).toEqual(['ahri-c']);
  });
  it('the main deck keeps to the chosen domains (Colorless always fits), cheapest first', () => {
    const r = searchTab(cards, { tab: 'main', query: '', domains: ['Mind', 'Body'], deck: empty, lookup });
    expect(r.map((c) => c.id)).toEqual(['bolt', 'axe', 'hybrid', 'ahri-c']);
  });
  it('the search reads rules text too', () => {
    const text = new Map([...lookup, ['defy', { id: 'defy', name: 'Defy', _n: { isBase: true, type: 'Spell', domains: ['Mind'], energy: 2, printingKey: 'defy', name: 'defy', search: 'defy counter a spell.' } }]]);
    expect(searchTab([...text.values()], { tab: 'main', query: 'counter', domains: ['Mind'], deck: empty, lookup: text }).map((c) => c.id)).toEqual(['defy']);
  });
  it('runes keep to the domains; a name search narrows any tab', () => {
    expect(searchTab(cards, { tab: 'runes', query: '', domains: ['Mind'], deck: empty, lookup }).map((c) => c.id)).toEqual(['mind-rune']);
    expect(searchTab(cards, { tab: 'battlefields', query: 'temple', domains: [], deck: empty, lookup }).map((c) => c.id)).toEqual(['bf3']);
  });
});

describe('adding moves through the tabs', () => {
  it('legend -> champion -> battlefields -> mainboard after the third battlefield; runes never move on', () => {
    let r = addTo(empty, 'legend', lookup.get('ahri'), lookup);
    expect(r.next).toBe('champion');
    r = addTo(r.deck, 'champion', lookup.get('ahri-c'), lookup);
    expect(r.next).toBe('battlefields');
    r = addTo(r.deck, 'battlefields', lookup.get('bf1'), lookup);
    expect(r.next).toBeUndefined();
    r = addTo(r.deck, 'battlefields', lookup.get('bf2'), lookup);
    r = addTo(r.deck, 'battlefields', lookup.get('bf3'), lookup);
    expect(r.next).toBe('main');
    // swap a battlefield: on to the mainboard again
    const swapped = addTo(removeOne(r.deck, 'battlefields', 'bf2'), 'battlefields', lookup.get('bf4'), lookup);
    expect(swapped.next).toBe('main');
    expect(swapped.deck.battlefields).toEqual(['bf1', 'bf3', 'bf4']);
    let deck = swapped.deck;
    for (let i = 0; i < 12; i++) {
      r = addTo(deck, 'runes', lookup.get('mind-rune'), lookup);
      expect(r.next).toBeUndefined();
      deck = r.deck;
    }
  });
  it('a champion added back to a deck with three battlefields moves on to the mainboard', () => {
    let deck = addTo(empty, 'legend', lookup.get('ahri'), lookup).deck;
    deck = addTo(deck, 'champion', lookup.get('ahri-c'), lookup).deck;
    for (const bf of ['bf1', 'bf2', 'bf3']) deck = addTo(deck, 'battlefields', lookup.get(bf), lookup).deck;
    // Removing the champion takes you back to its tab; adding it again skips the full Battlefields
    const back = addTo({ ...deck, champion: null }, 'champion', lookup.get('ahri-c'), lookup);
    expect(back.next).toBe('main');
    // With a battlefield missing, Battlefields as before
    expect(addTo({ ...deck, champion: null, battlefields: ['bf1'] }, 'champion', lookup.get('ahri-c'), lookup).next).toBe('battlefields');
  });
  it('never moves on from the main deck or the sideboard', () => {
    expect(addTo(empty, 'main', lookup.get('bolt'), lookup).next).toBeUndefined();
    expect(addTo(empty, 'sideboard', lookup.get('bolt'), lookup).next).toBeUndefined();
  });
  it('a removal from the legend, champion or battlefields goes back to that tab', () => {
    expect(['legend', 'champion', 'battlefields', 'runes', 'main', 'sideboard'].map(backTo)).toEqual(['legend', 'champion', 'battlefields', null, null, null]);
  });
  it('opens on the first section that is not full', () => {
    expect(startTab(empty)).toBe('legend');
    expect(startTab({ ...empty, legend: 'ahri' })).toBe('champion');
    expect(startTab({ ...empty, legend: 'ahri', champion: 'ahri-c', battlefields: ['bf1'] })).toBe('battlefields');
    expect(startTab({ ...empty, legend: 'ahri', champion: 'ahri-c', battlefields: ['bf1', 'bf2', 'bf3'] })).toBe('main');
  });
  it('refuses a repeated or fourth battlefield, a fourth sideboard copy and the wrong card type', () => {
    const three = { ...empty, battlefields: ['bf1', 'bf2', 'bf3'] };
    expect(addTo(three, 'battlefields', lookup.get('bf4'), lookup).error).toMatch(/remove one/);
    expect(addTo({ ...empty, battlefields: ['bf1'] }, 'battlefields', lookup.get('bf1'), lookup).error).toMatch(/already/);
    const deck = { ...empty, main: ['bolt', 'bolt', 'bolt'], sideboard: ['bolt', 'bolt', 'bolt'] };
    // the mainboard takes any number of copies; the sideboard three
    expect(addTo(deck, 'main', lookup.get('bolt'), lookup).deck.main).toHaveLength(4);
    expect(canAddCopy(deck, 'main', lookup.get('bolt'), lookup)).toBe(true);
    expect(addTo(deck, 'sideboard', lookup.get('bolt'), lookup).error).toMatch(/3 copies/);
    expect(canAddCopy(deck, 'sideboard', lookup.get('bolt'), lookup)).toBe(false);
    expect(addTo(empty, 'main', lookup.get('bf1'), lookup).error).toBeTruthy();
    expect(addTo(empty, 'champion', lookup.get('ahri-c'), lookup).error).toMatch(/legend first/);
  });
  it('removes one copy or all of them', () => {
    const deck = { ...empty, main: ['bolt', 'axe', 'bolt'] };
    expect(removeOne(deck, 'main', 'bolt').main).toEqual(['bolt', 'axe']);
    expect(removeAll(deck, 'main', 'bolt').main).toEqual(['axe']);
  });
});

describe('search results: copies and right-click', () => {
  it('counts and removes any printing of the card in the tab\'s section', () => {
    const alt = { id: 'bolt-alt', name: 'Bolt', _n: { ...lookup.get('bolt')._n, isBase: false } };
    const both = new Map([...lookup, ['bolt-alt', alt]]);
    const deck = { ...empty, main: ['bolt', 'bolt-alt', 'axe'] };
    expect(countIn(deck, 'main', lookup.get('bolt'), both)).toBe(2);
    expect(removeCardFrom(deck, 'main', lookup.get('bolt'), both).main).toEqual(['bolt', 'axe']);
    expect(countIn(deck, 'sideboard', lookup.get('bolt'), both)).toBe(0);
  });
});

describe('deck tables', () => {
  it('one table per section in order, with counts; rows in the order added; the mainboard has the champion', () => {
    const deck = { ...empty, legend: 'ahri', champion: 'ahri-c', main: ['hybrid', 'bolt', 'hybrid', 'ahri-c'] };
    const tables = deckTables(deck, lookup);
    expect(tables.map((s) => s.label)).toEqual(['Legend', 'Champion', 'Battlefields', 'Runes', 'Mainboard', 'Sideboard']);
    const main = tables[4];
    expect(main.rows.map((r) => [r.name, r.qty, r.inSection, r.champion, r.type, r.energy])).toEqual([
      ['Twin Strike', 2, 2, false, 'Spell', 4],
      ['Bolt', 1, 1, false, 'Spell', 1],
      ['Ahri, Nine-Tailed Fox', 2, 1, true, 'Unit', 5],
    ]);
    expect(main).toMatchObject({ count: 5, limit: 40 });
    expect(countIn(deck, 'main', lookup.get('ahri-c'), lookup)).toBe(2);
  });
  it('power: one entry per symbol, both domains for a two-domain card', () => {
    expect(powerSymbols(lookup.get('fire'))).toEqual([['Fury']]);
    expect(powerSymbols(lookup.get('hybrid'))).toEqual([['Mind', 'Body'], ['Mind', 'Body']]);
    expect(powerSymbols(lookup.get('axe'))).toEqual([]);
  });
});

describe('deck tags', () => {
  it('switch on and off, kept in the list’s order; a tag’s colour comes from the list', () => {
    expect(toggleTag([], 'Control')).toEqual(['Control']);
    expect(toggleTag(['Control'], 'Aggro')).toEqual(['Aggro', 'Control']);
    expect(toggleTag(['Jank', 'Combo'], 'Tempo')).toEqual(['Combo', 'Tempo', 'Jank']);
    expect(toggleTag(['Aggro', 'Control', 'mine'], 'aggro')).toEqual(['Control', 'mine']);
    expect([tagColor(DEFAULT_TAGS.DECK_TAGS, 'Jank'), tagColor(DEFAULT_TAGS.DECK_TAGS, 'combo'), tagColor(DEFAULT_TAGS.DECK_TAGS, 'mine')]).toEqual(['#8a5a2b', '#c9a400', '']);
    expect(tagStyle('#112233')).toEqual({ '--tag': '#112233' });
    expect(tagStyle('')).toBeUndefined();
  });
  it('orders by any kind’s list, custom tags included', () => {
    const combos = [...DEFAULT_TAGS.COMBO_TAGS, { name: 'Ramp', color: '#123456' }];
    expect(DEFAULT_TAGS.COMBO_TAGS.map((t) => t.name)).toEqual(['Units', 'Might', 'Moves', 'Draws', 'Energy', 'Power']);
    expect(DEFAULT_TAGS.SYNERGY_TAGS.map((t) => t.name)).toEqual(['Card Draw', 'Combat Tricks', 'Removal', 'Value']);
    expect(toggleTag(['Ramp', 'Power'], 'Units', combos)).toEqual(['Units', 'Power', 'Ramp']);
    expect(tagColor(combos, 'ramp')).toBe('#123456');
  });
  it('converts between hex codes and RGB values', () => {
    expect(hexToRgb('#c0392b')).toEqual({ r: 192, g: 57, b: 43 });
    expect(hexToRgb('C0392B')).toEqual({ r: 192, g: 57, b: 43 });
    expect(hexToRgb('#abc')).toBeNull();
    expect(rgbToHex({ r: 192, g: 57, b: 43 })).toBe('#c0392b');
    expect(rgbToHex({ r: 256, g: 0, b: 0 })).toBeNull();
    expect(formatRgb({ r: 255, g: 0, b: 12 })).toBe('255, 0, 12');
    expect(parseRgb('255, 0, 12')).toEqual({ r: 255, g: 0, b: 12 });
    expect(parseRgb('rgb(1 2 3)')).toEqual({ r: 1, g: 2, b: 3 });
    expect(parseRgb('256, 0, 0')).toBeNull();
    expect(parseRgb('1, 2')).toBeNull();
  });
  it('goes round between RGB and the picker’s hue, saturation and brightness', () => {
    for (const hex of ['#c0392b', '#3f8fd4', '#000000', '#ffffff', '#808080', '#1f9e8f']) {
      expect(rgbToHex(hsvToRgb(rgbToHsv(hexToRgb(hex))))).toBe(hex);
    }
    expect(rgbToHsv({ r: 255, g: 0, b: 0 })).toEqual({ h: 0, s: 1, v: 1 });
    expect(hsvToRgb({ h: 120, s: 1, v: 1 })).toEqual({ r: 0, g: 255, b: 0 });
  });
});

describe('dragging rows', () => {
  it('reorders a section, copies kept together', () => {
    const deck = { ...empty, main: ['bolt', 'axe', 'bolt', 'fire'] };
    expect(moveRow(deck, 'main', 'fire', 'main', 'bolt', lookup).deck.main).toEqual(['fire', 'bolt', 'bolt', 'axe']);
    expect(moveRow(deck, 'main', 'bolt', 'main', null, lookup).deck.main).toEqual(['axe', 'fire', 'bolt', 'bolt']);
    const bfs = { ...empty, battlefields: ['bf1', 'bf2', 'bf3'] };
    expect(moveRow(bfs, 'battlefields', 'bf3', 'battlefields', 'bf1', lookup).deck.battlefields).toEqual(['bf3', 'bf1', 'bf2']);
  });
  it('moves copies between the mainboard and sideboard', () => {
    const deck = { ...empty, main: ['bolt', 'axe', 'bolt'], sideboard: ['fire', 'bolt'] };
    const r = moveRow(deck, 'main', 'bolt', 'sideboard', 'fire', lookup).deck;
    expect(r.main).toEqual(['axe']);
    expect(r.sideboard).toEqual(['bolt', 'bolt', 'bolt', 'fire']);
    expect(moveRow(deck, 'sideboard', 'fire', 'main', null, lookup).deck).toMatchObject({ main: ['bolt', 'bolt', 'axe', 'fire'], sideboard: ['bolt'] });
  });
  it('refuses a fourth sideboard copy, and moves to other sections', () => {
    const deck = { ...empty, main: ['bolt', 'bolt'], sideboard: ['bolt', 'bolt'] };
    expect(moveRow(deck, 'main', 'bolt', 'sideboard', null, lookup).error).toMatch(/3 copies/);
    expect(moveRow({ ...empty, battlefields: ['bf1'] }, 'battlefields', 'bf1', 'main', null, lookup).error).toBeTruthy();
  });
});

describe("the mainboard's champion row", () => {
  const deck = { ...empty, legend: 'ahri', champion: 'ahri-c', main: ['bolt', 'axe', 'axe'] };
  const names = (d) => deckTables(d, lookup)[4].rows.map((r) => `${r.id}:${r.qty}`);
  it('with no other copies: a row of its own, at the top unless dragged elsewhere', () => {
    expect(names(deck)).toEqual(['ahri-c:1', 'bolt:1', 'axe:2']);
    expect(names({ ...deck, championAt: 2 })).toEqual(['bolt:1', 'axe:2', 'ahri-c:1']);
    expect(names({ ...deck, championAt: 9 })).toEqual(['bolt:1', 'axe:2', 'ahri-c:1']);
  });
  it('drags like any row, within the mainboard only', () => {
    const r = moveRow(deck, 'main', 'ahri-c', 'main', 'axe', lookup).deck;
    expect(r).toMatchObject({ champion: 'ahri-c', main: ['bolt', 'axe', 'axe'], championAt: 1 });
    expect(names(r)).toEqual(['bolt:1', 'ahri-c:1', 'axe:2']);
    expect(names(moveRow(r, 'main', 'ahri-c', 'main', null, lookup).deck)).toEqual(['bolt:1', 'axe:2', 'ahri-c:1']);
    expect('championAt' in moveRow(r, 'main', 'ahri-c', 'main', 'bolt', lookup).deck).toBe(false);
    // other rows move around it, and can drop before it
    expect(names(moveRow(r, 'main', 'bolt', 'main', null, lookup).deck)).toEqual(['ahri-c:1', 'axe:2', 'bolt:1']);
    expect(names(moveRow(r, 'main', 'axe', 'main', 'ahri-c', lookup).deck)).toEqual(['bolt:1', 'axe:2', 'ahri-c:1']);
    expect(moveRow(deck, 'main', 'ahri-c', 'sideboard', null, lookup).error).toMatch(/stays in the mainboard/);
  });
  it('right-click or −: the last copy removes the champion; × removes every copy and the champion', () => {
    expect(removeMainCopy(deck, 'ahri-c')).toMatchObject({ champion: null, main: ['bolt', 'axe', 'axe'] });
    const two = { ...deck, main: ['bolt', 'ahri-c', 'axe'] };
    expect(removeMainCopy(two, 'ahri-c')).toMatchObject({ champion: 'ahri-c', main: ['bolt', 'axe'] });
    expect(removeMainRow(two, 'ahri-c')).toMatchObject({ champion: null, main: ['bolt', 'axe'] });
    expect(removeMainRow(deck, 'axe')).toMatchObject({ champion: 'ahri-c', main: ['bolt'] });
    expect(removeMainCopy(deck, 'bolt').main).toEqual(['axe', 'axe']);
    expect(removeCardFrom(deck, 'main', lookup.get('ahri-c'), lookup).champion).toBe(null);
  });
  it("keeps its place when its card's other copies leave", () => {
    const merged = { ...deck, main: ['bolt', 'ahri-c', 'axe'] };
    expect(names(removeMainCopy(merged, 'ahri-c'))).toEqual(['bolt:1', 'ahri-c:1', 'axe:1']);
    expect(names(moveRow(merged, 'main', 'ahri-c', 'sideboard', null, lookup).deck)).toEqual(['bolt:1', 'ahri-c:1', 'axe:1']);
    // and when rows above it go
    expect(names(removeMainRow({ ...deck, championAt: 2 }, 'bolt'))).toEqual(['axe:2', 'ahri-c:1']);
  });
});

describe('the order a deck is saved in', () => {
  const deck = { ...empty, legend: 'ahri', champion: 'ahri-c', main: ['bolt', 'axe'], championAt: 1 };
  const rows = (d) => deckTables(d, lookup)[4].rows.map((r) => `${r.id}:${r.qty}`);
  it("a second copy of the champion joins its row where it is; other copies go beside theirs", () => {
    const r = addTo(deck, 'main', lookup.get('ahri-c'), lookup).deck;
    expect(r.main).toEqual(['bolt', 'ahri-c', 'axe']);
    expect('championAt' in r).toBe(false);
    expect(rows(r)).toEqual(['bolt:1', 'ahri-c:2', 'axe:1']);
    expect(addTo({ ...deck, championAt: 0 }, 'main', lookup.get('ahri-c'), lookup).deck.main).toEqual(['ahri-c', 'bolt', 'axe']);
    expect(addTo(r, 'main', lookup.get('bolt'), lookup).deck.main).toEqual(['bolt', 'bolt', 'ahri-c', 'axe']);
  });
  it('tidyDeck: copies together in the order shown, runes most copies first', () => {
    const t = tidyDeck({ ...empty, main: ['bolt', 'axe', 'bolt'], sideboard: ['fire', 'axe', 'fire'], runes: ['mind-rune', 'fury-rune', 'fury-rune'] }, lookup);
    expect(t).toMatchObject({ main: ['bolt', 'bolt', 'axe'], sideboard: ['fire', 'fire', 'axe'], runes: ['fury-rune', 'fury-rune', 'mind-rune'] });
  });
  it('swapPrinting: the row becomes the chosen version, in place', () => {
    expect(swapPrinting({ ...deck, main: ['bolt', 'axe', 'bolt'] }, 'main', 'bolt', 'bolt-alt').main).toEqual(['bolt-alt', 'axe', 'bolt-alt']);
    expect(swapPrinting(deck, 'main', 'ahri-c', 'ahri-c-alt')).toMatchObject({ champion: 'ahri-c-alt', main: ['bolt', 'axe'] });
    expect(swapPrinting(deck, 'legend', 'ahri', 'ahri-alt').legend).toBe('ahri-alt');
    expect(swapPrinting({ ...empty, battlefields: ['bf1', 'bf2'] }, 'battlefields', 'bf2', 'bf2-alt').battlefields).toEqual(['bf1', 'bf2-alt']);
  });
});

describe('rune rows', () => {
  it('most copies first, whatever the order added', () => {
    const deck = { ...empty, runes: ['mind-rune', 'fury-rune', 'fury-rune'] };
    expect(deckTables(deck, lookup).find((t) => t.id === 'runes').rows.map((r) => [r.id, r.qty])).toEqual([['fury-rune', 2], ['mind-rune', 1]]);
  });
});

describe('adding a combo', () => {
  it('puts each card in its own section, times over, and counts what it skips', () => {
    const deck = { ...empty, legend: 'jinx', battlefields: ['bf1'] };
    const r = addCombo(deck, ['bolt', 'bf1', 'mind-rune', 'ahri', 'nope'], 2, lookup);
    expect(r.deck.main).toEqual(['bolt', 'bolt']);
    expect(r.deck.runes).toEqual(['mind-rune', 'mind-rune']);
    expect(r.deck.legend).toBe('jinx');
    expect(r.added).toBe(4);
    expect(r.skipped).toEqual({ 'abandoned hall is already one of the battlefields': 2, 'the deck already has a legend': 2, 'unknown card': 2 });
  });
});
