// Matches the query against the card's name and rules text (case-insensitive).
// Every word in the query must appear somewhere in the card.
export default {
  id: 'text',
  label: 'Search',
  test(card, value) {
    const haystack = `${card.name ?? ''} ${card.text?.plain ?? ''}`.toLowerCase();
    return value
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
      .every((word) => haystack.includes(word));
  },
};
