// The Tournaments page's decklist popup: every card shows the hover preview (a larger image
// by the pointer) and still opens its details on click.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const modal = readFileSync(new URL('../components/DeckListModal.vue', import.meta.url), 'utf8');
const tile = readFileSync(new URL('../components/DeckTile.vue', import.meta.url), 'utf8');

describe('decklist popup cards', () => {
  it('every card tile (top sections and the rest) has the hover preview and opens the details', () => {
    const tiles = modal.match(/<DeckTile [^>]*\/>/g);
    expect(tiles.length).toBe(2); // Legend, Champion, Battlefields; then Runes, Main deck, Sideboard
    for (const t of tiles) {
      expect(t).toMatch(/\spreview\s/);
      expect(t).toMatch(/@open="selected = r\.card"/);
    }
  });
  it('the preview prop drives the shared hover preview', () => {
    expect(tile).toMatch(/@mouseenter="preview && card && hoverPreview\.enter\(card, at\(\$event\), root\)"/);
    expect(tile).toMatch(/@mouseleave="preview && hoverPreview\.leave\(\)"/);
  });
});

describe('decklist popup header', () => {
  it('the legend is the title, with the tournament, place and player beside it', () => {
    expect(modal).toMatch(/<div class="deck-modal-title">\s*<h2><LegendLabel [^>]*\/><\/h2>\s*<p class="deck-note">\{\{ tournament \}\} · \{\{ ordinal\(entry\.standing\) \}\} · \{\{ entry\.name \}\}<\/p>\s*<\/div>/);
    const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.deck-modal-title \{\s*display: flex;/);
  });
});
