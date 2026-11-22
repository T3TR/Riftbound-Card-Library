import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PAGE_KEYS } from './pageQuery.js';

const src = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

describe('each page keeps its own search text', () => {
  it("the Tournaments search uses ?tq=, never the Card Gallery's ?q=", () => {
    const s = src('views/TournamentsView.vue');
    expect(s).toMatch(/const SEARCH_KEY = 'tq'/);
    expect(s).toMatch(/readQuery\(SEARCH_KEY\)/);
    expect(s).not.toMatch(/readQuery\('q'\)|writeQuery\('q'/);
    expect(PAGE_KEYS.tournaments).not.toContain('q');
    expect(PAGE_KEYS.breakdown).not.toContain('q');
  });
  it("no other page reads the gallery's ?q=", () => {
    for (const f of ['views/CollectionView.vue', 'views/BreakdownView.vue', 'views/LibraryView.vue', 'components/CardSearch.vue', 'components/DeckBuilder.vue']) {
      expect(src(f)).not.toMatch(/readQuery\('q'\)|searchParams\.get\('q'\)/);
    }
  });
  it("the Meta Breakdown legends show their card on hover (the deck builder's preview)", () => {
    expect(src('components/LegendsTable.vue')).toMatch(/class="breakdown-legend"[\s\S]*?@mouseenter="legendCardOf\(r\) && hoverPreview\.enter\(/);
    // Both tables use it: the top 8's and every legend's
    expect(src('views/BreakdownView.vue').match(/<LegendsTable /g)).toHaveLength(2);
  });
  it('the legend popup: image-only previews, the copy breakdown on the label only', () => {
    const modal = src('components/LegendBreakdownModal.vue');
    expect(modal).not.toMatch(/<figure[^>]*:title=/); // no tooltip over the card image
    expect(modal).toMatch(/<figcaption :title="`\$\{c\.card\.name\}: in \$\{c\.decks\} of \$\{data\.decks\} decks\. \$\{spreadLabel\(c\)\}`">/);
    expect(modal).toMatch(/recordLabel\(data\.record\)/);
    expect((modal.match(/ preview @open/g) ?? []).length).toBe(4); // legend, champion, cards, battlefields
  });
  it('the legend popup: a long caption never widens its card (legend and champion the same size)', () => {
    const css = src('style.css');
    expect(css).toMatch(/\.legend-hero-card \{\s*min-width: 0;\s*width: 200px;\s*\}/);
  });
  it('the Tournaments standings: tier classes, Show top 32 / Show all', () => {
    const view = src('views/TournamentsView.vue');
    expect(view).toMatch(/placeTier\(s\.standing\) \? `tier-\$\{placeTier\(s\.standing\)\}` : 'tier-none'/);
    expect(view).toMatch(/v-for="b in depthButtons\(t\.players, depthOf\(t\.tid\)\)"/);
    expect(view).toMatch(/\/api\/tournaments\/\$\{encodeURIComponent\(t\.tid\)\}\/standings/);
  });
});
