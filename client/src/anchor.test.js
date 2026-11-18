import { describe, expect, it } from 'vitest';
import { placePopover } from './anchor.js';

const view = { width: 240, viewW: 1440, viewH: 900 };
const rect = (left, top, w = 30, h = 30) => ({ left, top, right: left + w, bottom: top + h, width: w, height: h });

describe('anchored popover placement', () => {
  it('opens below the anchor, right-aligned to it, when there is room', () => {
    expect(placePopover(rect(600, 100), view)).toEqual({ left: 390, top: 136, maxHeight: 420, up: false });
  });
  it('flips above near the bottom, and is never taller than the room it has', () => {
    const p = placePopover(rect(600, 700), view);
    expect(p.up).toBe(true);
    expect(p.bottom).toBe(900 - 700 + 6);
    expect(p.maxHeight).toBe(420);
    const tight = placePopover(rect(600, 300, 30, 30), { ...view, viewH: 500 }); // 156 below, 286 above
    expect(tight).toMatchObject({ up: true, maxHeight: 286 });
    const below = placePopover(rect(600, 100), { ...view, viewH: 400 }); // 256 below, 86 above
    expect(below).toMatchObject({ up: false, maxHeight: 256 });
  });
  it('stays inside the viewport horizontally', () => {
    expect(placePopover(rect(10, 100), view).left).toBe(8);
    expect(placePopover(rect(1420, 100, 30), view).left).toBe(1440 - 240 - 8);
  });
  it('reports an anchor scrolled out of view', () => {
    expect(placePopover(rect(600, -40), view)).toBeNull();
    expect(placePopover(rect(600, 905), view)).toBeNull();
  });
});
