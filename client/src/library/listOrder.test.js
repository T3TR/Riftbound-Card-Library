import { describe, expect, it } from 'vitest';
import { deckRowSummary, touchRow } from './listOrder.js';

describe('side nav order: newest saved first', () => {
  const list = [
    { id: 'irelia', name: 'Irelia Quad Conqueror', updatedAt: '2026-11-19T10:00:00.000Z', cardCount: 40 },
    { id: 'ornn', name: 'Ornn', updatedAt: '2026-11-18T10:00:00.000Z', cardCount: 40 },
    { id: 'test', name: 'Test', updatedAt: '2026-11-17T10:00:00.000Z', cardCount: 6 },
  ];
  it('moves a deck to the top when it is saved, with its new name and card count', () => {
    const saved = { id: 'ornn', name: 'Ornn v2', updatedAt: '2026-11-19T12:00:00.000Z', main: Array(38).fill('x'), champion: 'c' };
    const next = touchRow(list, saved, deckRowSummary);
    expect(next.map((r) => r.id)).toEqual(['ornn', 'irelia', 'test']);
    expect(next[0]).toMatchObject({ name: 'Ornn v2', cardCount: 39 });
    expect(list[0].id).toBe('irelia'); // the old list is untouched
  });
  it('keeps the order when the newest is saved again, and ignores unknown ids', () => {
    expect(touchRow(list, { id: 'irelia', name: 'Irelia Quad Conqueror', updatedAt: '2026-11-19T13:00:00.000Z' }).map((r) => r.id)).toEqual(['irelia', 'ornn', 'test']);
    expect(touchRow(list, { id: 'nope', updatedAt: '2030-01-01' }).map((r) => r.id)).toEqual(['irelia', 'ornn', 'test']);
  });
});
