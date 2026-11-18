// The side nav's structure and helpers (plain JS, unit-tested in tree.test.js).
//
//   RBDB
//   ├─ Cards                  #/cards
//   └─ Library
//      ├─ Decks               a searchable list: + Add new, then the decks
//      └─ Groupings
//         ├─ Combos           (stored type "combo")
//         └─ Synergies        (stored type "mechanical", the old name)
//
// The nav drills down: `path` is the ids from the root to the open level, and the
// breadcrumbs trace back up it.

export const NAV = {
  id: 'root',
  label: 'RBDB',
  children: [
    { id: 'cards', label: 'Cards', href: '#/cards' },
    {
      id: 'library',
      label: 'Library',
      children: [
        { id: 'decks', label: 'Decks', list: 'decks', noun: 'deck' },
        {
          id: 'groupings',
          label: 'Groupings',
          children: [
            { id: 'combos', label: 'Combos', list: 'combos', noun: 'combo' },
            { id: 'synergies', label: 'Synergies', list: 'synergies', noun: 'synergy' },
          ],
        },
      ],
    },
  ],
};

/** The node at a path of ids (the root for []); null if the path doesn't exist. */
export function nodeAt(path, root = NAV) {
  let node = root;
  for (const id of path) {
    node = node.children?.find((c) => c.id === id);
    if (!node) return null;
  }
  return node;
}

/** Breadcrumbs for a path: [{ id, label, path }] from the root down to the open level. */
export function crumbs(path, root = NAV) {
  const out = [{ id: root.id, label: root.label, path: [] }];
  let node = root;
  path.forEach((id, i) => {
    node = node.children?.find((c) => c.id === id);
    if (node) out.push({ id, label: node.label, path: path.slice(0, i + 1) });
  });
  return out;
}

/** The library lists and where they live in the nav. */
export const LIST_PATHS = { decks: ['library', 'decks'], combos: ['library', 'groupings', 'combos'], synergies: ['library', 'groupings', 'synergies'] };

/** Where the nav opens for the current page: the list of the open library page, else the top. */
export function pathForRoute(tab, sub) {
  if (tab === 'library') return LIST_PATHS[sub] ?? ['library'];
  return [];
}

/** The hash for a library item ("#/library/combos/burn"), or the list page without an id. */
export const itemHref = (list, id) => `#/library/${list}${id ? `/${encodeURIComponent(id)}` : ''}`;

/** Which groupings list a synergy belongs to, from its stored type. */
export const listOfType = (type) => (type === 'combo' ? 'combos' : 'synergies');
export const typeOfList = (list) => (list === 'combos' ? 'combo' : 'mechanical');
