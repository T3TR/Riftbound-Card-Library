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

describe('click-to-add and the deck search buttons', () => {
  it('Add mode adds a copy when a card is clicked, with no Add button', () => {
    const s = src('views/CollectionView.vue');
    expect(s).toMatch(/:cards="addVisible"[\s\S]{0,200}?@select="addCopies\(\$event\)"/);
    expect(s).not.toMatch(/\+ Add<\/button>/);
  });
  it('the deck builder search has SB and ×1 ×2 ×3, no details button, and no Show more', () => {
    expect(src('components/DeckBuilder.vue')).toMatch(/<CardSearch[\s\S]*?\btimes\b[\s\S]*?@add-many="addMany"/);
    const s = src('components/CardSearch.vue');
    expect(s).toMatch(/v-for="n in 3"[^>]*@click="emit\('add-many', c, n\)"/);
    expect(s).toMatch(/<button v-else[^>]*emit\('details', c\)/); // the "i" button only without `times`
    expect(s).not.toMatch(/Show more/);
  });
});
