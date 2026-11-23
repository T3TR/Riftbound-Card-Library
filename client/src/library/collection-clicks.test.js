// Collection tiles: click adds a copy, right-click removes one, Shift+click opens the details;
// the bin in Search and Add; the foil shimmer's random timing per tile.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CYCLE_SECONDS, SWEEP_SECONDS, foilTiming, randomUnit } from './foilTiming.js';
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
    expect(add).toMatch(/<button v-if="entryQty\(card\)"[^>]*class="tile-ctl remove"/); // the bin: owned tiles only
    expect(add).toMatch(/<template v-if="entryQty\(card\)">[\s\S]*class="tile-confirm"/); // its confirm
  });
  it('Add tiles: a Card information button opens the details', () => {
    const add = view.slice(view.indexOf(':cards="addVisible"'), view.indexOf('</CardGrid>', view.indexOf(':cards="addVisible"')));
    expect(add).toMatch(/<button[^>]*class="tile-ctl info"[^>]*title="Card information"[^>]*@click="selected = card"/);
  });
  it('each change shows the new count', () => {
    expect(view).toMatch(/say\(`\$\{card\.name\}\$\{foil \? ' \(foil\)' : ''\}\$\{inLang\}: ×\$\{foil \? foils : regular\}`\)/);
  });
});

describe('the foil shimmer timing per tile', () => {
  it('every tile repeats every 3 s, from its own random start (crypto), the same every time for one tile', () => {
    let i = 0;
    const seq = [0.5, 0.999, 0];
    const rnd = () => seq[i++ % seq.length];
    const a = foilTiming('tile-a', rnd);
    expect(a).toEqual({ '--foil-delay': '-1.50s' });
    expect(foilTiming('tile-a', rnd)).toBe(a); // kept
    expect(foilTiming('tile-b', rnd)).toEqual({ '--foil-delay': '-3.00s' });
    for (const k of ['x', 'y', 'z']) {
      const d = -Number.parseFloat(foilTiming(k)['--foil-delay']); // the real random source
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThanOrEqual(CYCLE_SECONDS);
    }
    expect([CYCLE_SECONDS, SWEEP_SECONDS]).toEqual([3, 1.9]);
    expect(Math.abs((63.33 / 100) * CYCLE_SECONDS - SWEEP_SECONDS)).toBeLessThan(0.01);
    expect(randomUnit()).toBeGreaterThanOrEqual(0);
    expect(src('library/foilTiming.js')).toMatch(/crypto\.getRandomValues/);
  });
  it('the grid and pets set it on foil tiles only', () => {
    expect(src('components/CardGrid.vue')).toMatch(/:style="card\._foil \? foilTiming\(card\._key \?\? card\.id\) : undefined"/);
    expect(src('components/DeckTile.vue')).toMatch(/:style="foil \? foilTiming\(`pet:\$\{id\}`\) : undefined"/);
  });
});
