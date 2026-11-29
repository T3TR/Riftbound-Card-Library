import { describe, expect, it } from 'vitest';
import { linesText, ownedMissing, versionLabel } from './owned.js';

const card = (id, name, { key = name.toLowerCase(), alt = false, usd = null, eur = null, usdFoil = null, rarity = 'Common' } = {}) => [
  id,
  { id, name, public_code: id.toUpperCase(), price: { usd, eur, usdFoil }, _n: { printingKey: key, isBase: !alt, isAlt: alt, isSig: false, isOver: false, isPromo: false, rarity } },
];
const lookup = new Map([
  card('legend', 'Jinx, Loose Cannon', { usd: 1, eur: 2, rarity: 'Rare' }),
  card('bolt', 'Bolt', { usd: 0.5, eur: 0.4, usdFoil: 2 }),
  card('bolt-alt', 'Bolt', { key: 'bolt', alt: true, usd: 10, eur: 9 }),
  card('axe', 'Axe', { usd: 1, eur: 1 }),
  card('rune', 'Fury Rune'),
]);
const deck = { legend: 'legend', champion: null, battlefields: [], runes: ['rune', 'rune'], main: ['bolt', 'bolt', 'bolt', 'axe', 'axe'], sideboard: ['bolt'] };

describe('owned / missing', () => {
  const collection = {
    entries: [
      { id: 'bolt', qty: 1 },
      { id: 'bolt', qty: 1, foil: true },
      { id: 'bolt-alt', qty: 2 },
      { id: 'axe', qty: 1 },
      { id: 'legend', qty: 1, foil: true },
    ],
  };
  const r = ownedMissing(deck, collection, lookup);
  it('the deck by section, top to bottom, empty sections left out', () => {
    expect(r.owned.sections.map((s) => s.label)).toEqual(['Legend', 'Runes', 'Mainboard', 'Sideboard']);
    expect(r.missing.sections.map((s) => s.label)).toEqual(['Runes', 'Mainboard']);
  });
  it("uses the deck's printing first, then other versions, each on its own line with its price", () => {
    const bolt = r.owned.sections[2].rows[0];
    expect(bolt).toMatchObject({ name: 'Bolt', need: 3, have: 3, status: 'all' });
    expect(bolt.lines.map((l) => [l.qty, l.version, l.usd, l.eur])).toEqual([
      [1, 'REG', 0.5, 0.4],
      [1, 'FOIL', 2, 0.4],
      [1, 'ALT', 10, 9],
    ]);
    // the sideboard gets what the mainboard left
    expect(r.owned.sections[3].rows[0]).toMatchObject({ have: 1, status: 'all' });
    expect(r.owned.sections[3].rows[0].lines[0]).toMatchObject({ id: 'bolt-alt', qty: 1 });
  });
  it('some or none owned; the missing copies in the deck printing', () => {
    const [axe] = r.owned.sections[2].rows.slice(1);
    expect(axe).toMatchObject({ need: 2, have: 1, status: 'some' });
    const rune = r.owned.sections[1].rows[0];
    expect(rune).toMatchObject({ status: 'none', have: 0 });
    expect(rune.lines).toMatchObject([{ qty: 0, usd: null }]);
    expect(r.missing.sections[1].rows).toMatchObject([{ id: 'axe', need: 1, lines: [{ qty: 1, version: 'REG', usd: 1 }] }]);
  });
  it('totals and copy lists', () => {
    expect(r.owned.totals).toEqual({ count: 6, need: 9, usd: 24.5, eur: 21.8 });
    expect(r.missing.totals).toEqual({ count: 3, need: 3, usd: 1, eur: 1 });
    expect(linesText(r.missing.sections)).toBe('2 Fury Rune\n1 Axe');
    expect(linesText(r.owned.sections)).toBe('1 Jinx, Loose Cannon\n2 Bolt\n2 Bolt (ALT)\n1 Axe');
  });
  it('version labels', () => {
    expect(versionLabel(lookup.get('bolt'), false)).toBe('REG');
    expect(versionLabel(lookup.get('bolt'), true)).toBe('FOIL');
    expect(versionLabel(lookup.get('bolt-alt'), true)).toBe('ALT');
  });
});
