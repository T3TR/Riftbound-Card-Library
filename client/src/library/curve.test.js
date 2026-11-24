import { describe, expect, it } from 'vitest';
import { normalizeCard } from '../filters/normalize.js';
import { emptyDeck } from './deck.js';
import { energyCurve, powerCosts, trimBars } from './curve.js';

let n = 0;
const card = (id, energy, domain = ['Fury'], type = 'Unit') =>
  normalizeCard({
    id,
    name: id,
    public_code: `OGN-${String(++n).padStart(3, '0')}/298`,
    classification: { type, supertype: null, domain, rarity: 'Common' },
    attributes: { energy },
    text: { plain: '' },
    set: { set_id: 'OGN' },
    tags: [],
    metadata: {},
  });
const cards = [
  card('f1', 1),
  card('f3', 3),
  card('c3', 3, ['Chaos']),
  card('fc3', 3, ['Chaos', 'Fury']),
  card('g2', 2, ['Colorless'], 'Gear'),
  card('big', 14),
  card('zero', 0, ['Mind']),
  card('nocost', null),
  card('legend', null, ['Fury', 'Chaos'], 'Legend'),
  card('side', 5),
];
const lookup = new Map(cards.map((c) => [c.id, c]));

describe('energy curve', () => {
  const deck = { ...emptyDeck(), legend: 'legend', champion: 'f3', battlefields: [], runes: [], main: ['f1', 'f1', 'f3', 'c3', 'fc3', 'fc3', 'g2', 'big', 'zero', 'nocost', 'gone'], sideboard: ['side'] };
  const curve = energyCurve(deck, lookup);

  it('has a bar for every cost 0 to 12, empty ones included', () => {
    expect(curve.bars.map((b) => b.energy)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(curve.bars[4].total).toBe(0);
  });

  it('counts the main deck plus the champion only, each card once', () => {
    expect(curve.bars.map((b) => b.total)).toEqual([1, 2, 1, 5, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    expect(curve.counted).toBe(10);
    expect(curve.noCost).toBe(1); // no energy cost: not in a bar
    expect(curve.max).toBe(5);
    expect(curve.bars[5].total).toBe(0); // the sideboard card isn't counted
  });

  it('stacks by domain; a dual-domain card is one segment for the combination', () => {
    expect(curve.bars[3].segments.map((s) => [s.key, s.count])).toEqual([
      ['Fury', 2],
      ['Chaos', 1],
      ['Fury+Chaos', 2],
    ]);
    expect(curve.bars[3].segments[2].domains).toEqual(['Fury', 'Chaos']);
    expect(curve.bars[3].segments[2].names).toEqual(['2× fc3']);
    expect(curve.bars[2].segments[0].key).toBe('Colorless');
    expect(curve.domains).toEqual(['Fury', 'Mind', 'Chaos', 'Colorless']);
  });

  it('puts costs above 12 in the last bar', () => {
    expect(curve.bars[12].label).toBe('12+');
    expect(curve.bars[12].segments[0].names).toEqual(['big']);
  });
});

describe('power costs', () => {
  const pc = (id, power, domain) =>
    normalizeCard({
      id, name: id, public_code: `OGN-${String(++n).padStart(3, '0')}/298`,
      classification: { type: 'Spell', supertype: null, domain, rarity: 'Common' },
      attributes: { energy: 2, power }, text: { plain: '' }, set: { set_id: 'OGN' }, tags: [], metadata: {},
    });
  const pcs = [pc('p-fury1', 1, ['Fury']), pc('p-fury2', 2, ['Fury']), pc('p-mind', 1, ['Mind']), pc('p-dual', 3, ['Mind', 'Fury']), pc('p-none', null, ['Fury']), pc('p-any', 1, ['Colorless']), pc('p-side', 4, ['Calm'])];
  const look = new Map(pcs.map((c) => [c.id, c]));
  it('adds up each domain\'s power symbols over the main deck and champion, every copy', () => {
    const deck = { ...emptyDeck(), champion: 'p-fury2', main: ['p-fury1', 'p-fury1', 'p-fury2', 'p-mind', 'p-dual', 'p-none', 'p-any'], sideboard: ['p-side'] };
    expect(powerCosts(deck, look)).toEqual([
      { key: 'Fury', domains: ['Fury'], count: 6 }, // 1 + 1 + 2 + champion 2
      { key: 'Mind', domains: ['Mind'], count: 1 },
      { key: 'Fury+Mind', domains: ['Fury', 'Mind'], count: 3 }, // either domain pays: its own entry, in domain order
      { key: 'Any', domains: [], count: 1 }, // Colorless
    ]);
    // the sideboard, and cards without power, don't count
    expect(powerCosts({ ...emptyDeck(), sideboard: ['p-side'], main: ['p-none'] }, look)).toEqual([]);
    expect(powerCosts(null, look)).toEqual([]);
  });
});

describe('trimmed curve', () => {
  const bars = (totals) => totals.map((total, energy) => ({ energy, total }));
  it('drops empty costs outside the deck’s range and keeps gaps inside it', () => {
    expect(trimBars(bars([0, 0, 3, 4, 0, 0, 2, 0, 0, 0, 0, 0, 0])).map((b) => b.energy)).toEqual([2, 3, 4, 5, 6]);
    expect(trimBars(bars([1, 0, 0]))).toEqual([{ energy: 0, total: 1 }]);
    expect(trimBars(bars([0, 0, 0]))).toEqual([]);
  });
});
