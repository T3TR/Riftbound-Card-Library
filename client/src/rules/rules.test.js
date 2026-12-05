import { describe, expect, it } from 'vitest';
import { baseOf, buildIndex, formatDate, labelOf, numberQuery, pickAnchor, searchRules, segmentsOf, termsOf } from './rules.js';

const rule = (id, text, extra = {}) => ({ id, depth: id.split('.').length - 1, kind: 'rule', p: text ? [{ r: [[text]] }] : [], ...extra });
const RULES = [
  { id: '100', depth: 0, kind: 'section', title: 'Game Concepts', p: [] },
  { id: '101', depth: 0, kind: 'topic', title: 'Deck Construction', p: [] },
  rule('103', 'To play, a player must have a Main Deck.'),
  rule('103.1', 'Cards may indicate choices.', { p: [{ r: [['Cards may indicate choices.']] }, { ex: true, r: [['Example: ', 'i'], ['A Chosen Champion is picked.']] }] }),
  { id: '140', depth: 0, kind: 'topic', title: 'Units', p: [] },
  rule('144', 'Units have the Inherent Ability to perform a Standard Move.'),
  rule('144.3', 'Players may perform multiple Units’ standard move simultaneously.'),
  rule('144.3.c', 'The Costs of Exhausting the Units are also paid Simultaneously.'),
  rule('144.3.c.1', 'See rule 318. Cleanups for more.'),
  rule('145', 'Hide'),
];

describe('Core Rules index', () => {
  const index = buildIndex(RULES);

  it('groups sections > topics > base rules, each base holding its sub-rules', () => {
    expect(index.sections).toHaveLength(1);
    expect(index.sections[0].topics.map((t) => t.rule.title)).toEqual(['Deck Construction', 'Units']);
    expect(index.sections[0].topics[1].bases.map((b) => b.id)).toEqual(['144', '145']);
    expect(index.baseById.get('144').rules.map((r) => r.id)).toEqual(['144', '144.3', '144.3.c', '144.3.c.1']);
    expect(baseOf('144.3.c.1')).toBe('144');
  });

  it('labels a base rule by its heading or the start of its text', () => {
    expect(labelOf(index.byId.get('145'))).toBe('Hide');
    expect(labelOf(index.byId.get('103'))).toBe('To play, a player must have a Main Deck');
    expect(labelOf(index.byId.get('144'))).toBe('Units have the Inherent Ability to perform a Standard Move');
    expect(labelOf(rule('1', 'A very long rule text that goes on and on well past the sixty character limit.'))).toBe('A very long rule text that goes on and on well past the…');
  });

  it('reads a rule number from a query', () => {
    expect(numberQuery('144.3.c.1')).toBe('144.3.c.1');
    expect(numberQuery('rule 144.3.')).toBe('144.3');
    expect(numberQuery('144.3.C')).toBe('144.3.c');
    expect(numberQuery('standard move')).toBeNull();
    expect(termsOf('"Standard Move" units’')).toEqual(['standard move', "units'"]);
  });

  it('a number search shows that rule and the ones under it', () => {
    const r = searchRules(index, '144.3');
    expect(r.mode).toBe('number');
    expect([...r.matches]).toEqual(['144.3', '144.3.c', '144.3.c.1']);
    expect([...r.bases]).toEqual(['144']);
    // A number that isn't a rule: its nearest parent
    const near = searchRules(index, '144.3.c.9');
    expect([near.target, near.exact]).toEqual(['144.3.c', false]);
    expect([...near.context]).toEqual(['144.3', '144']);
    // A topic number: everything under it
    expect([...searchRules(index, '140').bases]).toEqual(['144', '145']);
  });

  it('a word search finds rules containing every word, ignoring case and curly quotes', () => {
    const r = searchRules(index, "units' simultaneously");
    expect(r.mode).toBe('words');
    expect([...r.matches]).toEqual(['144.3']);
    expect([...searchRules(index, 'chosen champion').matches]).toEqual(['103.1']); // examples count
    expect(searchRules(index, '').mode).toBe('all');
    expect(searchRules(index, '999').matches.size).toBe(0);
  });

  it('splits text into rule links and highlighted terms', () => {
    expect(segmentsOf([['See rule 318. Cleanups for more.']])).toEqual([
      { t: 'See rule ', s: '' },
      { t: '318', ref: '318', s: '' },
      { t: '. Cleanups for more.', s: '' },
    ]);
    expect(segmentsOf([['Players’ move', 'b']], ["players'"])).toEqual([
      { t: 'Players’', s: 'b', mark: true },
      { t: ' move', s: 'b' },
    ]);
  });

  it('formats dates', () => {
    expect(formatDate('October 9, 2026')).toBe('October 9, 2026');
    expect(formatDate('2026-10-09')).toBe('October 9, 2026');
  });

  it('Expand all keeps the reader in place: the topmost title on screen, else the section being read', () => {
    const titles = [
      { id: 'rule-300', top: -900 },
      { id: 'rule-301', top: -200 },
      { id: 'rule-318', top: 340 },
      { id: 'rule-325', top: 700 },
    ];
    expect(pickAnchor(titles, 100, 800)).toEqual({ id: 'rule-318', top: 340 });
    // no title on screen: the one above jumps to just under the bar
    expect(pickAnchor(titles.slice(0, 2), 100, 800)).toEqual({ id: 'rule-301', top: 100 });
    expect(pickAnchor([{ id: 'rule-000', top: 900 }], 100, 800)).toBeNull();
  });
});
