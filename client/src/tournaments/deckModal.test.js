// The Tournaments page's decklist popup: every card shows the hover preview (a larger image
// by the pointer) and still opens its details on click.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const modal = readFileSync(new URL('../components/DeckListModal.vue', import.meta.url), 'utf8');
const view = readFileSync(new URL('../components/DeckView.vue', import.meta.url), 'utf8');
const tile = readFileSync(new URL('../components/DeckTile.vue', import.meta.url), 'utf8');

describe('decklist popup cards', () => {
  it('every card tile (top sections, battlefields and the rest) has the hover preview and opens the details', () => {
    const tiles = view.match(/<DeckTile [^>]*\/>/g);
    expect(tiles.length).toBe(5); // Legend, Champion; the rune pile; battlefields 1-3; any extra battlefields; then Main deck, Sideboard
    for (const t of tiles) {
      expect(t).toMatch(/\spreview\s/);
      expect(t).toMatch(/@open="emit\('open', [rb]\.card\)"/);
    }
    expect(modal).toMatch(/@open="selected = \$event"/);
  });
  it('the preview prop drives the shared hover preview', () => {
    expect(tile).toMatch(/@mouseenter="preview && card && hoverPreview\.enter\(card, at\(\$event\), root\)"/);
    expect(tile).toMatch(/@mouseleave="preview && hoverPreview\.leave\(\)"/);
  });
});

describe('decklist popup header', () => {
  it('uses the shared deck view: the legend as the name, the tournament, place and player under it, Add to decks, no rename', () => {
    expect(modal).toMatch(/<DeckView[\s\S]*:name="entry\.leader \|\| 'Tournament deck'"/);
    expect(modal).toMatch(/:subtitle="subtitle"/);
    expect(modal).toMatch(/duplicate-label="Add to decks"/);
    expect(modal).not.toMatch(/\brenamable\b/);
    expect(modal).not.toMatch(/\beditable\b|\bdeletable\b/);
  });
});
