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
    expect(s).toMatch(/:cards="addVisible"[\s\S]{0,300}?@select="onTileClick"/);
    expect(s).not.toMatch(/\+ Add<\/button>/);
  });
  it('the deck builder search: a click adds, a "Sideboard" button, no ×1-3, no details button, no Show more', () => {
    const db = src('components/DeckBuilder.vue');
    expect(db).toMatch(/<CardSearch[\s\S]*?alt-label="\+ Sideboard"[\s\S]*?:details="false"[\s\S]*?@add="add\(\$event\)"/);
    expect(db).not.toMatch(/addMany|×\{\{ n \}\}" *\n? *<\/button>\s*<\/template>\s*<\/CardSearch/);
    const s = src('components/CardSearch.vue');
    expect(s).toMatch(/const onTile = \(e, c\) => emit\(e\.shiftKey && props\.altLabel \? 'alt' : 'add', c\)/);
    expect(s).toMatch(/<button v-if="details"/);
    expect(s).not.toMatch(/add-many|Show more/);
  });
  it('collection tiles: no + / − buttons (clicks do that); remove all sits on the card (on hover) and asks in the app', () => {
    const s = src('views/CollectionView.vue');
    expect(s).not.toMatch(/tile-ctl (add|minus)/);
    expect((s.match(/class="tile-ctl remove"/g) ?? []).length).toBe(2); // Search and Add
    expect(s).not.toMatch(/window\.confirm/);
  });
  it('the collection shows no BANNED badges; the deck search button reads "+ Sideboard"', () => {
    const s = src('views/CollectionView.vue');
    expect((s.match(/:legality="false"/g) ?? []).length).toBeGreaterThanOrEqual(4); // showcase, add, grid, pets
    expect(src('components/CardBadges.vue')).toMatch(/const banned = computed\(\(\) => props\.legality && props\.card\._n\.banned\)/);
    expect(src('components/DeckBuilder.vue')).toMatch(/alt-label="\+ Sideboard"/);
  });

});
