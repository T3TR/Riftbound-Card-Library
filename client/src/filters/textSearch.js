// Free-text search. Every word must appear in the card's name, or in its name or
// rules text; text in "double quotes" must appear exactly as written (searchQuery.js).
// Value: { query: string, nameOnly: boolean }.
import { matchesSearch } from './searchQuery.js';

export default {
  id: 'text',
  label: 'Search',
  control: 'text',
  placement: 'toolbar',
  defaultValue: () => ({ query: '', nameOnly: false }),
  isActive: (value) => Boolean(value?.query?.trim()),
  test(card, { query, nameOnly }) {
    return matchesSearch(nameOnly ? card._n.name : card._n.search, query);
  },
  chips(value) {
    return [
      {
        key: 'text',
        label: `${value.nameOnly ? 'Name' : 'Search'}: “${value.query.trim()}”`,
        value: { ...value, query: '' },
      },
    ];
  },
  toQuery(value, params) {
    params.set('q', value.query.trim());
    if (value.nameOnly) params.set('qn', '1');
  },
  fromQuery(params) {
    return { query: params.get('q') ?? '', nameOnly: params.get('qn') === '1' };
  },
};
