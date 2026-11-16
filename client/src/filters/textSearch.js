// Free-text search. Every word must appear in the card's name, or in its name or
// rules text. Value: { query: string, nameOnly: boolean }.
export default {
  id: 'text',
  label: 'Search',
  control: 'text',
  placement: 'toolbar',
  defaultValue: () => ({ query: '', nameOnly: false }),
  isActive: (value) => Boolean(value?.query?.trim()),
  test(card, { query, nameOnly }) {
    const haystack = nameOnly ? card._n.name : card._n.search;
    return query
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
      .every((word) => haystack.includes(word));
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
