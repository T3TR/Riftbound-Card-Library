// Collection tiles: click adds a copy, right-click removes one, Shift+click opens the details;
// the bin in Search and Add; the foil shimmer's random timing per tile.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CYCLE, SWEEP, foilTiming, keyframesFor, randomUnit } from './foilTiming.js';
import { addTiles, addToCollection, copyView, entryKey, setQuantity, withDefaults } from './collection.js';

const src = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const view = src('views/CollectionView.vue');

describe('tile clicks', () => {
  it('one constant maps the clicks: left adds, right removes (swap it to swap them)', () => {
    expect(view).toMatch(/const TILE_CLICKS = \{ primary: 'add', secondary: 'remove' \}; \/\/ left click, right click/);
    expect(view).toMatch(/tileAction\(TILE_CLICKS\.primary, card\)/);
    expect(view).toMatch(/const onTileSecondary = \(card\) => tileAction\(TILE_CLICKS\.secondary, card\)/);
  });
  it('both grids (Search and Add) take the clicks; right-click never shows the browser menu there', () => {
    expect((view.match(/@select="onTileClick"/g) ?? []).length).toBe(2);
    expect((view.match(/@secondary="onTileSecondary"/g) ?? []).length).toBe(2);
    const grid = src('components/CardGrid.vue');
    // Only the tile button handles right-click (price links and the rest keep the normal menu)
    expect(grid).toMatch(/class="card-tile"[\s\S]*?@contextmenu="secondary && \(\$event\.preventDefault\(\), \$emit\('secondary', card, \$event\)\)"/);
    expect(grid).toMatch(/@click="\$emit\('select', card, \$event\)"/);
  });
  it('Shift+click opens the details instead', () => {
    expect(view).toMatch(/if \(e\?\.shiftKey\) \{\s*selected\.value = card;\s*return;/);
  });
  it('removing the last copy removes the entry; in Add the tile stays to add again', () => {
    let c = addToCollection(withDefaults({}), 'c', 1, new Date('2026-01-01'), false);
    c = setQuantity(c, 'c', 0, false); // what a right-click on ×1 does
    expect(c.entries).toEqual([]);
    const common = { id: 'c', _n: { rarity: 'Common' } };
    expect(addTiles([common], false, () => 0).map((t) => t.id)).toEqual(['c']); // still offered
    expect(view).toMatch(/function removeOne\(card\) \{\s*const n = entryQty\(card\);\s*if \(!n\) return;\s*update\(setQuantity\(col\.value, card\.id, n - 1, foilOf\(card\), card\._lang\)\)/);
  });
  it('the bin (remove all, with the confirm) on owned Add tiles too', () => {
    const add = view.slice(view.indexOf(':cards="addVisible"'), view.indexOf('</CardGrid>', view.indexOf(':cards="addVisible"')));
    expect(add).toMatch(/<template v-if="entryQty\(card\)">[\s\S]*class="tile-ctl remove"[\s\S]*class="tile-confirm"/);
  });
  it('each change shows the new count', () => {
    expect(view).toMatch(/say\(`\$\{card\.name\}\$\{foil \? ' \(foil\)' : ''\}\$\{inLang\}: ×\$\{foil \? foils : regular\}`\)/);
  });
});

describe('the foil shimmer timing per tile', () => {
  it('a random cycle (4.5 to 11 s), sweep (1.7 to 2.2 s) and start per tile, the same every time for one tile', () => {
    let i = 0;
    const seq = [0.5, 0.25, 0.99, 0.6, 0.0, 0.0, 0.999];
    const rnd = () => seq[i++ % seq.length];
    const a = foilTiming('tile-a', rnd);
    // cycle 4.5 + 0.5 x 6.5 = 7.75 s; sweep 1.7 + 0.25 x 0.5 = 1.825 s (23.55%); start -0.99 x 7.75
    expect(a).toEqual({ '--foil-anim': 'foil-sweep-23_55', '--foil-cycle': '7.75s', '--foil-delay': '-7.67s' });
    expect(foilTiming('tile-a', rnd)).toBe(a); // kept
    const b = foilTiming('tile-b', rnd);
    expect(b['--foil-cycle']).toBe('8.4s'); // 4.5 + 0.6 x 6.5
    for (const k of ['x', 'y', 'z']) {
      const t = foilTiming(k); // the real random source
      const cycle = Number.parseFloat(t['--foil-cycle']);
      expect(cycle).toBeGreaterThanOrEqual(CYCLE.min);
      expect(cycle).toBeLessThanOrEqual(CYCLE.max);
      expect(Number.parseFloat(t['--foil-delay'])).toBeLessThanOrEqual(0);
      expect(-Number.parseFloat(t['--foil-delay'])).toBeLessThanOrEqual(cycle);
      const share = Number(t['--foil-anim'].replace('foil-sweep-', '').replace('_', '.'));
      const sweep = (share / 100) * cycle;
      expect(sweep).toBeGreaterThan(SWEEP.min - 0.01);
      expect(sweep).toBeLessThan(SWEEP.max + 0.01);
    }
    expect(randomUnit()).toBeGreaterThanOrEqual(0);
    expect(src('library/foilTiming.js')).toMatch(/crypto\.getRandomValues/);
  });
  it('the keyframes sweep from the bottom right to the top left and move only transform', () => {
    const css = keyframesFor('foil-sweep-23_55', 23.55);
    expect(css).toBe('@keyframes foil-sweep-23_55{0%{transform:translate3d(50%,50%,0)}23.55%{transform:translate3d(-50%,-50%,0)}100%{transform:translate3d(-50%,-50%,0)}}');
    expect(css).not.toMatch(/background|filter|opacity/);
  });
  it('the grid and pets set it on foil tiles only', () => {
    expect(src('components/CardGrid.vue')).toMatch(/:style="card\._foil \? foilTiming\(card\._key \?\? card\.id\) : undefined"/);
    expect(src('components/DeckTile.vue')).toMatch(/:style="foil \? foilTiming\(`pet:\$\{id\}`\) : undefined"/);
  });
});
