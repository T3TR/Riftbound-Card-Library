import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TINY_TILE, ZOOM_KEY, clampZoom, loadZoom, saveZoom, tileWidth } from './cardZoom.js';

const memory = (init = {}) => {
  const data = { ...init };
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => (data[k] = String(v)), removeItem: (k) => delete data[k] };
};
const src = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

describe('gallery zoom', () => {
  it('keeps the zoom within 10%-200% on 5% steps; nonsense is 100%', () => {
    expect([5, 10, 12, 99, 100, 200, 250].map(clampZoom)).toEqual([10, 10, 10, 100, 100, 200, 200]);
    expect([NaN, 'abc', undefined, Infinity].map(clampZoom)).toEqual([100, 100, 100, 100]);
    expect(clampZoom('150')).toBe(150);
  });
  it('remembers the zoom per viewer; 100% clears it', () => {
    const s = memory();
    expect(loadZoom(s)).toBe(100);
    saveZoom(40, s);
    expect(s.data[ZOOM_KEY]).toBe('40');
    expect(loadZoom(s)).toBe(40);
    saveZoom(100, s);
    expect(ZOOM_KEY in s.data).toBe(false);
    expect(loadZoom(memory({ [ZOOM_KEY]: '999' }))).toBe(200); // a stored value out of range is clamped
  });
  it('a blocked storage never throws', () => {
    const blocked = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => { throw new Error('denied'); } };
    expect(loadZoom(blocked)).toBe(100);
    expect(() => saveZoom(50, blocked)).not.toThrow();
    expect(loadZoom(null)).toBe(100);
  });
  it('tile width follows the zoom; badges hide below the tiny size', () => {
    expect([10, 50, 100, 200].map(tileWidth)).toEqual([16, 80, 160, 320]);
    expect(tileWidth(50) < TINY_TILE).toBe(true);
    expect(tileWidth(60) < TINY_TILE).toBe(false);
  });
  it('the gallery has the magnifier between the count and the sort, and hover previews', () => {
    const bar = src('components/FilterBar.vue');
    expect(bar.indexOf('<ZoomControl />')).toBeGreaterThan(bar.indexOf('class="result-count"'));
    expect(bar.indexOf('<ZoomControl />')).toBeLessThan(bar.indexOf('<SortControl'));
    expect(src('views/CardsView.vue')).toMatch(/<CardGrid :cards="visibleCards" zoomable preview /);
    const grid = src('components/CardGrid.vue');
    expect(grid).toMatch(/hoverPreview\.enter\(card, at\(e\), hovered\)/);
    expect(grid).toMatch(/onBeforeUnmount\(\(\) => hovered && hoverPreview\.leaveIf\(hovered\)\)/);
    // Zoom never re-renders the tiles: set on the grid element, badges hidden by CSS
    expect(grid).toMatch(/watch\(zoom, applyZoom/);
    expect(grid).not.toMatch(/:style="gridStyle"/);
    expect(src('style.css')).toMatch(/\.card-grid\.tiny \.price-labels,\s*\.card-grid\.tiny \.variant-labels \{\s*display: none;/);
  });
});
