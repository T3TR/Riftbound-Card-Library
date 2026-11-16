// Sorting. Cards without a value for the sort field (e.g. Legends have no energy)
// always go last, whichever direction is chosen. Ties fall back to set order, then name.

const bySet = (a, b) => a._n.setOrder - b._n.setOrder || a._n.collectorNumber - b._n.collectorNumber;
const byName = (a, b) => a.name.localeCompare(b.name);

export const SORTS = [
  { value: 'set', label: 'Set & number', compare: bySet },
  { value: 'name', label: 'Name', compare: byName },
  { value: 'energy', label: 'Energy', field: 'energy' },
  { value: 'might', label: 'Might', field: 'might' },
  { value: 'power', label: 'Power', field: 'power' },
  { value: 'rarity', label: 'Rarity', field: 'rarityOrder' },
];
export const DEFAULT_SORT = { sort: 'set', dir: 'asc' };

export function sortCards(cards, sort = DEFAULT_SORT.sort, dir = DEFAULT_SORT.dir) {
  const def = SORTS.find((s) => s.value === sort) ?? SORTS[0];
  const sign = dir === 'desc' ? -1 : 1;
  return [...cards].sort((a, b) => {
    if (def.field) {
      const va = a._n[def.field];
      const vb = b._n[def.field];
      if (va === null && vb !== null) return 1;
      if (vb === null && va !== null) return -1;
      if (va !== vb) return sign * (va - vb);
      return bySet(a, b) || byName(a, b);
    }
    return sign * def.compare(a, b) || bySet(a, b) || byName(a, b);
  });
}
