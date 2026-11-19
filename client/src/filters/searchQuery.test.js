import { describe, expect, it } from 'vitest';
import { matchesSearch, parseSearch } from './searchQuery.js';
import textSearch from './textSearch.js';
import { searchDeckCards } from '../library/deck.js';
import { buildPrintingGroups, normalizeCard } from './normalize.js';

const card = (name, text, type = 'Spell') =>
  normalizeCard({
    id: name, name, public_code: 'OGN-001/298',
    classification: { type, supertype: null, domain: ['Fury'], rarity: 'Common' },
    attributes: {}, text: { plain: text }, set: { set_id: 'OGN' }, tags: [],
    metadata: { alternate_art: false, overnumbered: false, signature: false },
  });

describe('search syntax', () => {
  it('splits quoted phrases from loose words', () => {
    expect(parseSearch('deal "3 damage" stun')).toEqual({ words: ['deal', 'stun'], phrases: ['3 damage'] });
    expect(parseSearch('"Deal  3"')).toEqual({ words: [], phrases: ['deal 3'] });
    expect(parseSearch('kill "a unit')).toEqual({ words: ['kill'], phrases: ['a unit'] }); // unclosed: to the end
    expect(parseSearch('“smart quotes”')).toEqual({ words: [], phrases: ['smart quotes'] });
    expect(parseSearch('"" spare')).toEqual({ words: ['spare'], phrases: [] });
  });
  it('needs each phrase exactly, and each loose word anywhere', () => {
    const text = 'cleave deal 3 damage to a unit. stun it.';
    expect(matchesSearch(text, 'deal "3 damage" stun')).toBe(true);
    expect(matchesSearch(text, '"3 damage to"')).toBe(true);
    expect(matchesSearch(text, '"damage 3"')).toBe(false); // the words are there, not the phrase
    expect(matchesSearch(text, 'damage 3')).toBe(true); // unquoted: any order
    expect(matchesSearch(text, '"deal 3 damage" frost')).toBe(false);
    expect(matchesSearch(text, '')).toBe(true);
  });
  it('the name searches keep loose words together, as before', () => {
    expect(matchesSearch('jinx - loose cannon', 'loose cannon', { words: 'together' })).toBe(true);
    expect(matchesSearch('jinx - loose cannon', 'cannon loose', { words: 'together' })).toBe(false);
    expect(matchesSearch('jinx - loose cannon', '"cannon" jinx', { words: 'together' })).toBe(true);
  });
  it('works in the Card Gallery search and the deck builder search', () => {
    const cards = [card('Cleave', 'Deal 3 damage to a unit.'), card('Stupefy', 'Deal 1 damage. 3 cards.'), card('Rune Prison', 'Stun a unit.')];
    cards.forEach((c, i) => (c.public_code = `OGN-00${i + 1}/298`));
    buildPrintingGroups(cards);
    const gallery = (query) => cards.filter((c) => textSearch.test(c, { query, nameOnly: false })).map((c) => c.name);
    expect(gallery('deal 3')).toEqual(['Cleave', 'Stupefy']);
    expect(gallery('"deal 3"')).toEqual(['Cleave']);
    expect(gallery('"a unit" stun')).toEqual(['Rune Prison']);
    expect(searchDeckCards(cards, '"rune p"').map((c) => c.name)).toEqual(['Rune Prison']);
  });
});
