// The Deck Builder's Edit tab: the search bar (search, tabs, + Add combo) sticks just below
// the page bar while the page scrolls, on wide screens and in the one-column layout.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const edit = readFileSync(new URL('../components/DeckEdit.vue', import.meta.url), 'utf8');
const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');

describe('Edit tab sticky search bar', () => {
  it('the bar holds the search, the tabs and + Add combo', () => {
    const bar = edit.slice(edit.indexOf('<div class="ed-bar">'), edit.indexOf('<p v-if="message"'));
    expect(bar).toMatch(/class="search ed-search"/);
    expect(bar).toMatch(/class="segmented ed-tabs"/);
    expect(bar).toMatch(/\+ Add combo/);
  });
  it('sticks below the measured page bar, opaque and above the cards', () => {
    expect(css).toMatch(/\.ed-bar \{\s*position: sticky;\s*top: calc\(var\(--header-h\) \+ var\(--ed-top\)\);\s*z-index: 6;[\s\S]*?background: var\(--bg\);/);
    expect(css).toMatch(/\.ed-search-side \{\s*position: sticky;\s*top: calc\(var\(--header-h\) \+ var\(--ed-top\) \+ 12px\);/);
    expect(edit).toMatch(/setProperty\('--ed-top', `\$\{Math\.round\(bar\.getBoundingClientRect\(\)\.height\)\}px`\)/);
    expect(edit).toMatch(/new ResizeObserver\(set\)/);
  });
  it('in one column the bar spans the whole editor (the search side is display: contents)', () => {
    expect(css).toMatch(/@media \(max-width: 1000px\)[\s\S]*?\.ed-search-side \{\s*display: contents;\s*\}/);
  });
});
