// The page titles' logo, the Card Gallery's count / zoom / sort on the top row, and the
// collection's info button under the bin.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const src = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

describe('page titles', () => {
  it('every title has the logo first: PageBar (gallery, builder, collection, tournaments, breakdown), deck and group pages, the empty Library', () => {
    const logo = '<img class="page-logo" src="/rbdb-logo.png" alt="" width="480" height="772" />';
    expect(src('components/PageBar.vue')).toContain(`<h1 v-if="title" class="page-title">${logo}<span>{{ title }}</span></h1>`);
    expect(src('components/ItemHeader.vue')).toContain(`${logo}<span>{{ item.name }}</span>`);
    expect(src('views/LibraryView.vue')).toContain(`${logo}<span>{{ label }}</span>`);
    const css = src('style.css');
    expect(css).toMatch(/\.page-logo \{\s*flex: none;\s*width: auto;\s*height: 1em;/);
    expect(css).toMatch(/\.page-title,\s*\.item-title \{\s*display: flex;\s*align-items: center;\s*gap: 9px;/);
  });
});

describe('the Card Gallery bar', () => {
  it('count, zoom and sort sit in the top row (after Filters) and wrap to their own right-aligned line', () => {
    const bar = src('components/FilterBar.vue');
    expect(bar).toMatch(/<template #after>\s*<div class="bar-results">[\s\S]*<ZoomControl \/>[\s\S]*<SortControl/);
    expect(bar).toMatch(/<template v-if="chips\.length" #end>\s*<ActiveFilters/); // the bottom row only for chips
    expect(src('style.css')).toMatch(/\.page-bar-row > \.bar-results \{\s*margin-left: auto;/);
    expect(src('style.css')).toMatch(/\.page-bar-row \{\s*display: flex;\s*flex-wrap: wrap;/);
  });
});

describe('the collection grid (Search)', () => {
  it('has the info button under the bin, outside the tile (so no add or remove)', () => {
    const view = src('views/CollectionView.vue');
    const grid = view.slice(view.indexOf(':cards="gridCards"'), view.indexOf('</CardGrid>', view.indexOf(':cards="gridCards"')));
    expect(grid).toMatch(/class="tile-ctl remove"[\s\S]*?class="tile-ctl info"[^>]*@click="selected = card" @contextmenu\.prevent/);
    expect(src('style.css')).toMatch(/\.tile-ctl\.remove ~ \.tile-ctl\.info \{\s*top: 42px;/);
  });
});

describe('the footer price credit', () => {
  it('credits each price source the server names (OpenRift, and PokéWallet when it is used), PokéWallet alone for older servers', () => {
    const footer = src('components/AppFooter.vue');
    expect(footer).toMatch(/if \(Array\.isArray\(p\?\.sources\) && p\.sources\.length\) return p\.sources;/);
    expect(footer).toContain("return [{ name: 'PokéWallet', url: 'https://pokewallet.io' }];");
    expect(footer).toContain('<template v-for="(s, i) in priceSources" :key="s.name"><template v-if="i > 0"> and </template><a :href="s.url"');
  });
});
