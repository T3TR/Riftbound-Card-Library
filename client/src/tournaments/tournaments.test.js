import { describe, expect, it } from 'vitest';
import { buildPrintingGroups, normalizeCard } from '../filters/normalize.js';
import SAMPLE from '../../../server/test/fixtures/topdeck-tournament.json';
import { depthButtons, placeTier, DEFAULT_RANGE, RANGES, cardIndex, countryCode, deckLayout, deckText, filterTournaments, rangeOf, sinceOf, flagUrl, standingsForSearch, hasDecklists, leaderInfo, legendIndex, ordinal, parseDeck, record, toLibraryDeck, tournamentDeckName, uniqueName } from './tournaments.js';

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
    expect(['Espanya', 'Suomi', 'Deutschland', 'Italia', 'България', 'Ελλάδα', 'México'].map(countryCode)).toEqual(['ES', 'FI', 'DE', 'IT', 'BG', 'GR', 'MX']);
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
  const t = (tid, daysAgo, extra = {}) => ({ tid, name: `Cup ${tid}`, endDate: now - daysAgo * day, startDate: now - daysAgo * day, country: 'Germany', city: 'Berlin', state: null, top: [{ leader: 'Jinx, Loose Cannon', hasDeck: true }], ...extra });
  const list = [t('recent', 3), t('month', 40, { country: 'France', city: 'Paris', top: [{ leader: 'Ahri, Nine-Tailed Fox', hasDeck: true }] }), t('old', 400), t('noend', 5, { endDate: null })];
  const ids = (f) => filterTournaments(list, f, now).map((x) => x.tid);
  it('offers 1 month (the default), 6 months and all time; old values open at 1 month', () => {
    expect(RANGES.map((r) => r.label)).toEqual(['1 month', '6 months', 'All time']);
    expect(DEFAULT_RANGE).toBe('1m');
    expect(['1m', '6m', 'all', '2w', null, 'junk'].map(rangeOf)).toEqual(['1m', '6m', 'all', '1m', '1m', '1m']);
    expect(sinceOf('1m', now)).toBe(now - 31 * day);
    expect(sinceOf('all', now)).toBe(-Infinity);
    expect(ids({})).toEqual(['recent', 'noend']); // default range
    expect(ids({ range: '2w' })).toEqual(['recent', 'noend']);
  });
  it('filters by end date (start date when there is none)', () => {
    expect(ids({ range: '1m' })).toEqual(['recent', 'noend']);
    expect(ids({ range: '6m' })).toEqual(['recent', 'month', 'noend']);
    expect(ids({ range: 'all' })).toEqual(['recent', 'month', 'old', 'noend']);
  });
  it('searches legends and places', () => {
    expect(ids({ range: 'all', query: 'ahri' })).toEqual(['month']);
    expect(ids({ range: 'all', query: 'france' })).toEqual(['month']);
    expect(filterTournaments([t('es', 1, { country: 'Espanya', city: 'Girona' }), t('us', 1, { country: 'United States' }), t('usa', 1, { country: 'USA' })], { range: 'all', query: 'spain' }, now).map((x) => x.tid)).toEqual(['es']);
    expect(filterTournaments([t('us', 1, { country: 'United States' }), t('usa', 1, { country: 'USA' })], { range: 'all', query: 'usa' }, now).map((x) => x.tid)).toEqual(['us', 'usa']);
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

describe('a real (anonymised) TopDeck deck', () => {
  let m = 0;
  const real = (name, type, domain, extra = {}) =>
    normalizeCard({
      id: `r${++m}`, name, public_code: `SFD-${String(m).padStart(3, '0')}/221`,
      classification: { type, supertype: extra.supertype ?? null, domain, rarity: 'Common' },
      attributes: {}, text: { plain: '' }, set: { set_id: 'SFD' }, tags: [],
      metadata: { alternate_art: false, overnumbered: false, signature: false }, // like /api/cards: no subtitle
    });
  const ours = [
    real('Azir - Emperor of the Sands', 'Legend', ['Calm', 'Order']),
    real('Azir - Sovereign', 'Unit', ['Calm']),
    real('Calm Rune', 'Rune', ['Calm']),
    real('Hall of Legends', 'Battlefield', []),
    real("Doran's Shield", 'Gear', ['Order']),
    real('Icathian Rain - Kai\'Sa', 'Spell', ['Fury'], { supertype: 'Signature', subtitle: "Kai'Sa" }),
  ];
  buildPrintingGroups(ours);
  const index = cardIndex(ours);
  const [first] = SAMPLE.standings;
  it('reads deckObj: TopDeck section names, {id, count} entries, and metadata as the source link', () => {
    const deck = parseDeck(first, index);
    expect(deck.sections.map((s) => s.id)).toEqual(['legend', 'champion', 'battlefields', 'runes', 'main', 'sideboard']);
    expect(deck.source).toBe('https://piltoverarchive.com/decks/view/sample');
    const rows = Object.fromEntries(deck.sections.flatMap((s) => s.rows.map((r) => [r.name, r])));
    expect(rows['Azir, Emperor of the Sands'].card.name).toBe('Azir - Emperor of the Sands');
    expect(rows['Calm Rune'].qty).toBe(7);
    expect(rows["Doran's Shield"].card).toBe(ours[4]);
    expect(deck.sections.find((s) => s.id === 'main').rows.reduce((n, r) => n + r.qty, 0)).toBe(39);
    expect(rows.game).toBeUndefined();
  });
  it('reads the text list with its literal \\n escapes the same way', () => {
    const fromText = parseDeck({ decklist: first.decklist }, index);
    expect(deckText(fromText)).toBe(deckText(parseDeck({ deckObj: first.deckObj }, index)));
  });
  it('matches signature spells by their title ("Icathian Rain")', () => {
    expect(index.get('icathian rain')).toBe(ours[5]);
    expect(leaderInfo(first.leader, legendIndex(ours))[0].card.name).toBe('Azir - Emperor of the Sands');
  });
});

describe('decklist filter', () => {
  const now = 2_000_000_000;
  const t = (tid, top, topCut = 0) => ({ tid, name: tid, endDate: now - 86400, top, topCut });
  const s = (hasDeck) => ({ leader: hasDeck ? 'Jinx, Loose Cannon' : null, hasDeck });
  const list = [
    t('decks', [s(false), s(true)]),
    t('none', [s(false), s(false)]),
    t('cut-small', [s(false), s(false), s(true)], 2), // only the top 2 made the cut
    t('cut-big', [s(false), ...Array(7).fill(s(false)), s(true)], 16), // 9th place doesn't count
    t('empty', []),
  ];
  it('counts a tournament when its top 8 (or a smaller top cut) published a decklist', () => {
    expect(list.map(hasDecklists)).toEqual([true, false, false, false, false]);
  });
  it('hides the rest unless Show no decklist is on', () => {
    expect(filterTournaments(list, { range: 'all' }, now).map((x) => x.tid)).toEqual(['decks']);
    expect(filterTournaments(list, { range: 'all', withoutDecks: true }, now).map((x) => x.tid)).toEqual(['decks', 'none', 'cut-small', 'cut-big', 'empty']);
  });
});

describe('adding a tournament deck to the Library', () => {
  const index = cardIndex(cards);
  it('names it after the legend and the record, and never repeats a name', () => {
    expect(tournamentDeckName({ leader: 'Riven, The Exile', wins: 9, losses: 0, draws: 2 })).toBe('Riven, The Exile 9-0-2');
    expect(uniqueName('Riven, The Exile 9-0-2', ['Other'])).toBe('Riven, The Exile 9-0-2');
    expect(uniqueName('Riven, The Exile 9-0-2', ['riven, the exile 9-0-2', 'Riven, The Exile 9-0-2 (2)'])).toBe('Riven, The Exile 9-0-2 (3)');
  });
  it('puts each section in its slot, repeats ids for copies, and lists what has no card', () => {
    const deck = parseDeck({
      deckObj: {
        Legend: { 'Jinx, Loose Cannon': { count: 1 } },
        Champion: { 'Jinx, Demolitionist': { count: 2 } },
        Runes: { 'Fury Rune': { count: 3 } },
        Mainboard: { Cleave: { count: 3 }, Mystery: { count: 2 } },
        Sideboard: { Cleave: { count: 1 } },
        Tokens: { Cleave: { count: 1 } },
        metadata: { game: 'Riftbound' },
      },
    }, index);
    const { deck: out, missing } = toLibraryDeck(deck);
    expect(out.legend).toBe('c1'); // base printing
    expect(out.champion).toBe('c4');
    expect(out.runes).toEqual(['c6', 'c6', 'c6']);
    expect(out.battlefields).toEqual([]);
    expect(out.main).toEqual(['c4', 'c5', 'c5', 'c5', 'c5']); // the second champion copy, Cleave x3, and the unknown section's card
    expect(out.sideboard).toEqual(['c5']);
    expect(missing).toEqual(['2 Mystery']);
  });
  it('falls back to the leader for the legend when the list has none', () => {
    const { deck: out } = toLibraryDeck({ sections: [] }, cards[0]);
    expect(out.legend).toBe('c1');
    expect(toLibraryDeck(null).deck.main).toEqual([]);
  });
});

describe('decklist popup layout', () => {
  const sec = (id) => ({ id, label: id, rows: [] });
  it('puts Legend, Champion, Battlefields and Runes in the top row, in that order, then the rest', () => {
    const layout = deckLayout({ sections: ['legend', 'champion', 'battlefields', 'runes', 'main', 'sideboard', 'other'].map(sec) });
    expect(layout.top.map((s) => s.id)).toEqual(['legend', 'champion', 'battlefields', 'runes']);
    expect(layout.rows.map((s) => s.id)).toEqual(['main', 'sideboard', 'other']);
  });
  it('leaves out what a deck doesn\'t have', () => {
    expect(deckLayout({ sections: ['main', 'legend'].map(sec) })).toEqual({ top: [sec('legend')], rows: [sec('main')] });
    expect(deckLayout(null)).toEqual({ top: [], rows: [] });
  });
});

describe('standings tiers and depth', () => {
  it('colours placings by tier: diamond, gold, silver, bronze, then none', () => {
    expect([1, 2, 8, 9, 16, 17, 32, 33, 200].map(placeTier)).toEqual(['diamond', 'gold', 'gold', 'silver', 'silver', 'bronze', 'bronze', null, null]);
    expect(placeTier(0)).toBe(null);
    expect(placeTier(undefined)).toBe(null);
  });
  it('offers Show top 32 past 8 players, Show all past 32, and Show top 8 to go back', () => {
    const labels = (players, depth) => depthButtons(players, depth).map((b) => b.label);
    expect(labels(8, 8)).toEqual([]);
    expect(labels(20, 8)).toEqual(['Show top 32']);
    expect(labels(20, 32)).toEqual(['Show top 8']);
    expect(labels(100, 8)).toEqual(['Show top 32', 'Show all (100)']);
    expect(labels(100, 32)).toEqual(['Show all (100)', 'Show top 8']);
    expect(labels(100, Infinity)).toEqual(['Show top 8']);
    expect(depthButtons(100, 8).map((b) => b.depth)).toEqual([32, Infinity]);
  });
});

describe('an open tournament under a legend search', () => {
  const st = (standing, leader) => ({ standing, name: `P${standing}`, leader });
  const rows = [st(1, 'Ornn, Fire Below the Mountain'), st(2, 'Irelia, Blade Dancer'), st(3, null), st(46, 'Ornn, Fire Below the Mountain'), st(52, 'Irelia, Fervent')];
  const places = (r) => r.rows.map((s) => s.standing);
  it("shows only that legend's players, in their real places", () => {
    const r = standingsForSearch(rows, 'Ornn');
    expect(places(r)).toEqual([1, 46]);
    expect([r.filtered, r.label]).toEqual([true, 'Ornn']);
    expect(places(standingsForSearch(rows, 'irelia'))).toEqual([2, 52]); // both Irelias
    expect(standingsForSearch(rows, 'irelia').label).toBe('Irelia');
    expect(places(standingsForSearch(rows, 'blade dancer'))).toEqual([2]);
  });
  it('place and tournament words are left out of the legend match', () => {
    expect(places(standingsForSearch(rows, 'budapest ornn'))).toEqual([1, 46]);
  });
  it('a place search, no search, or no one legend: everyone', () => {
    for (const q of ['budapest', '', '   ', 'ornn irelia']) {
      const r = standingsForSearch(rows, q);
      expect([r.filtered, r.rows]).toEqual([false, rows]);
    }
    expect(standingsForSearch([], 'ornn').filtered).toBe(false);
  });
});
