import { describe, expect, it, vi } from 'vitest';
import { PREVIEW_DELAY_MS, anchoredPosition, bindPreviewCleanup, createHoverPreview, previewPosition, previewSize } from './hoverPreview.js';

const viewport = { width: 1200, height: 800 };
const size = previewSize({ orientation: 'portrait' }); // 300 x 419

describe('hover preview position', () => {
  it('sits to the right of the pointer, level with it', () => {
    expect(size).toEqual({ width: 300, height: 419 });
    expect(previewPosition({ x: 100, y: 400 }, size, viewport)).toEqual({ left: 116, top: 191 });
  });
  it('flips to the left when there is no room on the right', () => {
    expect(previewPosition({ x: 1000, y: 400 }, size, viewport)).toEqual({ left: 684, top: 191 });
  });
  it('stays inside the window at the top and bottom', () => {
    expect(previewPosition({ x: 100, y: 20 }, size, viewport).top).toBe(8);
    expect(previewPosition({ x: 100, y: 790 }, size, viewport).top).toBe(800 - 8 - 419);
  });
  it('never covers the pointer when either side has room', () => {
    for (const x of [50, 300, 700, 900, 1150]) {
      const p = previewPosition({ x, y: 300 }, size, viewport);
      expect(p.left + size.width <= x || p.left > x).toBe(true);
    }
  });
  it('in a window too narrow for either side, uses the roomier side and stays inside', () => {
    const narrow = { width: 520, height: 700 };
    expect(previewPosition({ x: 200, y: 300 }, size, narrow).left).toBe(212); // right side, pushed in to fit
    expect(previewPosition({ x: 330, y: 300 }, size, narrow).left).toBe(14); // left side
  });
  it('is wider for landscape cards (battlefields)', () => {
    expect(previewSize({ orientation: 'landscape' })).toEqual({ width: 419, height: 300 });
  });
});

describe('hover preview delay', () => {
  it('shows after the delay, follows the pointer, and hides on leave', () => {
    vi.useFakeTimers();
    const p = createHoverPreview();
    const card = { id: 'c1' };
    p.enter(card, { x: 10, y: 20 });
    expect(p.state.visible).toBe(false);
    vi.advanceTimersByTime(PREVIEW_DELAY_MS - 1);
    expect(p.state.visible).toBe(false);
    vi.advanceTimersByTime(1);
    expect(p.state).toMatchObject({ visible: true, card, x: 10, y: 20 });
    p.move({ x: 30, y: 40 });
    expect([p.state.x, p.state.y]).toEqual([30, 40]);
    p.leave();
    expect(p.state).toMatchObject({ visible: false, card: null });
    vi.useRealTimers();
  });
  it('never shows if the pointer leaves (or a drag starts) before the delay', () => {
    vi.useFakeTimers();
    const p = createHoverPreview();
    p.enter({ id: 'c1' }, { x: 0, y: 0 });
    vi.advanceTimersByTime(100);
    p.leave();
    vi.advanceTimersByTime(1000);
    expect(p.state.visible).toBe(false);
    // moving to another card restarts the delay
    p.enter({ id: 'c2' }, { x: 0, y: 0 });
    vi.advanceTimersByTime(200);
    p.enter({ id: 'c3' }, { x: 0, y: 0 });
    vi.advanceTimersByTime(200);
    expect(p.state.visible).toBe(false);
    vi.advanceTimersByTime(100);
    expect(p.state).toMatchObject({ visible: true, card: { id: 'c3' } });
    vi.useRealTimers();
  });
});

describe('hover preview cleanup (it never stays stuck)', () => {
  it('a tile that goes away (page change, unmount) hides its preview, before or after it shows', () => {
    vi.useFakeTimers();
    const p = createHoverPreview();
    const tile = { isConnected: true };
    p.enter({ id: 'c1' }, { x: 0, y: 0 }, tile);
    tile.isConnected = false; // the page changed under the pointer before mouseleave
    vi.advanceTimersByTime(PREVIEW_DELAY_MS);
    expect(p.state).toMatchObject({ visible: false, card: null });
    // shown, then its tile unmounts
    const tile2 = { isConnected: true };
    p.enter({ id: 'c2' }, { x: 0, y: 0 }, tile2);
    vi.advanceTimersByTime(PREVIEW_DELAY_MS);
    expect(p.state.visible).toBe(true);
    p.leaveIf({ isConnected: true }); // another tile unmounting: not ours
    expect(p.state.visible).toBe(true);
    p.leaveIf(tile2);
    expect(p.state).toMatchObject({ visible: false, card: null });
    vi.useRealTimers();
  });
  it('a route change, blur, scroll or a press anywhere hides it', () => {
    vi.useFakeTimers();
    const listeners = {};
    const target = { addEventListener: (t, f) => (listeners[t] = f), removeEventListener: (t) => delete listeners[t] };
    const p = createHoverPreview();
    const unbind = bindPreviewCleanup(p, target);
    expect(Object.keys(listeners).sort()).toEqual(['blur', 'hashchange', 'keydown', 'pointerdown', 'pointerover', 'popstate', 'rbdb:nav-open', 'scroll', 'wheel']);
    for (const type of Object.keys(listeners).filter((t) => t !== 'pointerover')) {
      p.enter({ id: 'c' }, { x: 0, y: 0 });
      vi.advanceTimersByTime(PREVIEW_DELAY_MS);
      expect(p.state.visible).toBe(true);
      listeners[type]();
      expect(p.state.visible, type).toBe(false);
    }
    // a pending preview is cancelled too (the nav closing over a card, then the page changing)
    p.enter({ id: 'c' }, { x: 0, y: 0 });
    listeners.hashchange();
    vi.advanceTimersByTime(PREVIEW_DELAY_MS * 2);
    expect(p.state.visible).toBe(false);
    unbind();
    expect(Object.keys(listeners)).toEqual([]);
    vi.useRealTimers();
  });
  it('hides when the pointer is over something outside the hovered card (the side nav opening over it)', () => {
    vi.useFakeTimers();
    const inside = {};
    const tile = { isConnected: true, contains: (el) => el === inside || el === tile };
    const p = createHoverPreview();
    p.enter({ id: 'c' }, { x: 0, y: 0 }, tile);
    vi.advanceTimersByTime(PREVIEW_DELAY_MS);
    p.leaveOutside(inside);
    expect(p.state.visible).toBe(true);
    p.leaveOutside({}); // the nav panel
    expect(p.state).toMatchObject({ visible: false, card: null });
    vi.useRealTimers();
  });
});

describe('still previews', () => {
  const size = { width: 300, height: 419 };
  const viewport = { width: 1600, height: 1000 };
  it('sits centred over a card image, inside the window', () => {
    expect(anchoredPosition({ left: 500, top: 300, width: 100, height: 140 }, size, viewport, true)).toEqual({ left: 400, top: 161 });
    expect(anchoredPosition({ left: 0, top: 0, width: 100, height: 140 }, size, viewport, true)).toEqual({ left: 8, top: 8 });
  });
  it('sits beside a name: right, or left when the right has no room', () => {
    expect(anchoredPosition({ left: 100, top: 400, width: 80, height: 20 }, size, viewport, false)).toEqual({ left: 192, top: 201 });
    expect(anchoredPosition({ left: 1400, top: 400, width: 80, height: 20 }, size, viewport, false)).toEqual({ left: 1088, top: 201 });
  });
  it("doesn't follow the pointer once it has an element", () => {
    const p = createHoverPreview({ setTimer: (f) => (f(), 1), clearTimer: () => {} });
    const tile = { isConnected: true, getBoundingClientRect: () => ({ left: 10, top: 20, width: 100, height: 140 }), querySelector: () => ({}) };
    p.enter({ id: 'c', media: { image_url: 'x' } }, { x: 50, y: 60 }, tile);
    p.move({ x: 500, y: 600 });
    expect([p.state.x, p.state.y, p.state.over]).toEqual([50, 60, true]);
    expect(p.state.box).toEqual({ left: 10, top: 20, width: 100, height: 140 });
  });
});
