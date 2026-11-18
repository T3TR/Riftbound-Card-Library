import { describe, expect, it } from 'vitest';
import { buildPrintingGroups, normalizeCard } from '../filters/normalize.js';
import { cardIndex, countryCode, deckText, filterTournaments, flagUrl, leaderInfo, legendIndex, ordinal, parseDeck, record } from './tournaments.js';

let n = 0;
const card = (name, type = 'Unit', domain = ['Fury'], meta = {}) =>
  normalizeCard({
    id: `c${++n}`,
    name,
    public_code: `OGN-${String(n).padStart(3, '0')}/298`,
    classification: { type, supertype: null, domain, rarity: 'Common' },
    attributes: {},
    text: { plain: '' },
    set: { set_id: 'OGN' },
    tags: [],
    metadata: { alternate_art: false, overnumbered: false, signature: false, ...meta },
  });
const cards = [
  card('Jinx - Loose Cannon', 'Legend', ['Fury', 'Chaos']),
  card('Jinx - Loose Cannon', 'Legend', ['Fury', 'Chaos'], { signature: true, overnumbered: true }),
  card('Ahri - Nine-Tailed Fox', 'Legend', ['Calm', 'Mind']),
  card('Jinx - Demolitionist'),
  card('Cleave', 'Spell'),
  card('Fury Rune', 'Rune'),
];
buildPrintingGroups(cards);

describe('countries', () => {
  it('maps TopDeck country names to flags', () => {
    expect(['Germany', 'United States', 'USA', 'United Kingdom', 'England', 'South Korea', 'Czech Republic', 'Türkiye', 'de'].map(countryCode)).toEqual(['DE', 'US', 'US', 'GB', 'GB-ENG', 'KR', 'CZ', 'TR', 'DE']);
    expect(countryCode('Atlantis')).toBeNull();
    expect(countryCode(null)).toBeNull();
    expect(flagUrl('DE')).toBe('/flags/DE.svg');
  });
});

describe('legends', () => {
  const index = legendIndex(cards);
  it('matches TopDeck leader names to our legends (base printing)', () => {
    const [jinx] = leaderInfo('Jinx, Loose Cannon', index);
    expect(jinx.name).toBe('Jinx, Loose Cannon');
    expect(jinx.card.id).toBe('c1');
    expect(jinx.card._n.domains).toEqual(['Fury', 'Chaos']);
    expect(leaderInfo('Ahri, Nine-Tailed Fox', index)[0].card.name).toBe('Ahri - Nine-Tailed Fox');
    expect(leaderInfo('Someone, New', index)).toEqual([{ name: 'Someone, New', card: null }]);
    expect(leaderInfo('A / B', index).map((l) => l.name)).toEqual(['A', 'B']);
    expect(leaderInfo(null, index)).toEqual([]);
  });
  it('records and places', () => {
    expect(record({ wins: 8, losses: 1, draws: 1 })).toBe('8-1-1');
    expect([1, 2, 3, 4, 8, 11, 12, 13, 21, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '8th', '11th', '12th', '13th', '21st', '22nd']);
  });
});

describe('search and time', () => {
  const day = 86400;
  const now = 2_000_000_000;
  const t = (tid, daysAgo, extra = {}) => ({ tid, name: `Cup ${tid}`, endDate: now - daysAgo * day, startDate: now - daysAgo * day, country: 'Germany', city: 'Berlin', state: null, top: [{ leader: 'Jinx, Loose Cannon' }], ...extra });
  const list = [t('recent', 3), t('month', 40, { country: 'France', city: 'Paris', top: [{ leader: 'Ahri, Nine-Tailed Fox' }] }), t('old', 400), t('noend', 5, { endDate: null })];
  const ids = (f) => filterTournaments(list, f, now).map((x) => x.tid);
  it('filters by end date (start date when there is none)', () => {
    expect(ids({ range: '2w' })).toEqual(['recent', 'noend']);
    expect(ids({ range: '6m' })).toEqual(['recent', 'month', 'noend']);
    expect(ids({ range: 'all' })).toEqual(['recent', 'month', 'old', 'noend']);
  });
  it('searches legends and places', () => {
    expect(ids({ range: 'all', query: 'ahri' })).toEqual(['month']);
    expect(ids({ range: 'all', query: 'france' })).toEqual(['month']);
    expect(ids({ range: 'all', query: 'berlin jinx' })).toEqual(['recent', 'old', 'noend']);
    expect(ids({ range: 'all', query: 'loose cannon' })).toEqual(['recent', 'old', 'noend']);
  });
});

describe('decklists', () => {
  const index = cardIndex(cards);
  it('reads the structured deckObj into deck sections, matching our cards', () => {
    const deck = parseDeck({
      deckObj: { 'Main Deck': { Cleave: { count: 3 }, 'Jinx, Demolitionist': { count: 2 } }, Legend: { 'Jinx, Loose Cannon': { count: 1 } }, Runes: { 'Fury Rune': 12 }, Sideboard: { Mystery: 1 } },
    }, index);
    expect(deck.sections.map((s) => [s.id, s.rows.length])).toEqual([['legend', 1], ['runes', 1], ['main', 2], ['sideboard', 1]]);
    expect(deck.sections[2].rows).toEqual([
      { qty: 3, name: 'Cleave', card: cards[4] },
      { qty: 2, name: 'Jinx, Demolitionist', card: cards[3] },
    ]);
    expect(deck.sections[3].rows[0].card).toBeNull(); // unmatched: shown as text
    expect(deckText(deck)).toContain('Main deck:\n3 Cleave\n2 Jinx - Demolitionist');
  });
  it('falls back to the text list, and links', () => {
    const deck = parseDeck({ decklist: '~~Legend~~\n1 Jinx, Loose Cannon\n\n~~Main Deck~~\n3x Cleave\n2 Jinx, Demolitionist\nOdd line' }, index);
    expect(deck.sections.map((s) => s.id)).toEqual(['legend', 'main']);
    expect(deck.sections[1].rows.map((r) => `${r.qty} ${r.name}`)).toEqual(['3 Cleave', '2 Jinx, Demolitionist', '1 Odd line']);
    expect(parseDeck({ decklist: 'https://example.com/deck/1' })).toEqual({ url: 'https://example.com/deck/1' });
    expect(parseDeck({ decklist: null, deckObj: null })).toBeNull();
    expect(parseDeck({ deckObj: {} })).toBeNull();
  });
});
