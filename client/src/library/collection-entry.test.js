// Cards reach the collection only from the Cards page's + menu and the Collection
// page's own Add mode, never from decks, combos or synergies.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const src = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

describe('where cards can be added to the collection', () => {
  it('the Cards page + menu offers the collection', () => {
    expect(src('views/CardsView.vue')).toMatch(/<AddToLibrary[^>]*\bcollection\b/);
  });
  it('decks, combos and synergies do not', () => {
    for (const file of ['components/DeckBuilder.vue', 'components/GroupBuilder.vue', 'views/LibraryView.vue']) {
      const s = src(file);
      expect(s).not.toMatch(/collectionStore|addToCollection/);
      expect(s).not.toMatch(/<AddToLibrary[^>]*\bcollection\b/);
    }
    // The deck builder's owned count only reads the collection
    expect(src('components/DeckOwned.vue')).not.toMatch(/addToCollection|collectionStore\.(add|update)/);
    // The synergy cards' + lists decks only, and the menu hides the collection there
    expect(src('components/GroupBuilder.vue')).toMatch(/<AddToLibrary[^>]*decks-only/);
    expect(src('components/AddToLibrary.vue')).toMatch(/v-if="collection && !decksOnly"/);
  });
});
