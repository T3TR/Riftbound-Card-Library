// Cards reach the collection only from the Cards page's + menu, the Collection page's own Add
// mode and the deck page's Owned / Missing + (Daniel, 2026-11-29); never from combos or synergies.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const src = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

describe('where cards can be added to the collection', () => {
  it('the Cards page + menu offers the collection', () => {
    expect(src('views/CardsView.vue')).toMatch(/<AddToLibrary[^>]*\bcollection\b/);
  });
  it('decks, combos and synergies do not', () => {
    for (const file of ['components/DeckEdit.vue', 'components/GroupBuilder.vue', 'views/LibraryView.vue']) {
      const s = src(file);
      expect(s).not.toMatch(/collectionStore|addToCollection/);
      expect(s).not.toMatch(/<AddToLibrary[^>]*\bcollection\b/);
    }
    // The deck page's Owned / Missing tab adds only through its + (one copy of the deck's printing)
    const om = src('components/DeckOwnedMissing.vue');
    expect(om).not.toMatch(/addToCollection|collectionStore\.update/);
    expect(om.match(/collectionStore\.add\(/g)).toHaveLength(1);
    expect(om).toMatch(/collectionStore\.add\(row\.id, 1, \{ foil: finishFor\(card\) \}\)/);
    // The synergy cards' + lists decks only, and the menu hides the collection there
    expect(src('components/GroupBuilder.vue')).toMatch(/<AddToLibrary[^>]*decks-only/);
    expect(src('components/AddToLibrary.vue')).toMatch(/v-if="collection && !decksOnly"/);
  });
});

describe('click-to-add and the deck search buttons', () => {
  it('Add mode adds a copy when a card is clicked, with no Add button', () => {
    const s = src('views/CollectionView.vue');
    expect(s).toMatch(/:cards="addVisible"[\s\S]{0,300}?@select="onTileClick"/);
    expect(s).not.toMatch(/\+ Add<\/button>/);
  });
  it('the card group search: a click adds, a details button, no Show more', () => {
    const s = src('components/CardSearch.vue');
    expect(s).toMatch(/@open="emit\('add', c\)"/);
    expect(s).toMatch(/@click="emit\('details', c\)"/);
    expect(s).not.toMatch(/add-many|Show more/);
  });
  it('collection tiles: no + / − buttons (clicks do that); remove all sits on the card (on hover) and asks in the app', () => {
    const s = src('views/CollectionView.vue');
    expect(s).not.toMatch(/tile-ctl (add|minus)/);
    expect((s.match(/class="tile-ctl remove"/g) ?? []).length).toBe(2); // Search and Add
    expect(s).not.toMatch(/window\.confirm/);
  });
  it('the collection shows no BANNED badges', () => {
    const s = src('views/CollectionView.vue');
    expect((s.match(/:legality="false"/g) ?? []).length).toBeGreaterThanOrEqual(4); // showcase, add, grid, pets
    expect(src('components/CardBadges.vue')).toMatch(/const banned = computed\(\(\) => props\.legality && props\.card\._n\.banned\)/);
  });

});
