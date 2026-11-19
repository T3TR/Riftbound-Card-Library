import { describe, expect, it } from 'vitest';
import { stackGap } from './stack.js';

describe('runes stack fitted to the legend', () => {
  it('spaces or overlaps the tiles so the stack is exactly as tall as the legend', () => {
    expect(stackGap(400, 190, 2)).toBe(20); // 190 + 20 + 190 = 400
    expect(stackGap(400, 190, 3)).toBe(-85); // 3 tiles overlap: 190 - 85 + 190 - 85 + 190 = 400
    expect(stackGap(400, 400, 1)).toBe(0);
    expect(stackGap(0, 190, 2)).toBe(0); // not measured yet
  });
});
