// The deck tags you can switch on in the deck page's Edit tab, each with its colour. A deck's
// `tags` keep the label; other tags (from older decks) still show, in the plain style.
export const DECK_TAGS = [
  { id: 'Aggro', slug: 'aggro' }, // red
  { id: 'Midrange', slug: 'midrange' }, // green
  { id: 'Control', slug: 'control' }, // blue
  { id: 'Combo', slug: 'combo' }, // yellow
  { id: 'Tempo', slug: 'tempo' }, // purple
  { id: 'Jank', slug: 'jank' }, // brown
];
const BY_NAME = new Map(DECK_TAGS.map((t) => [t.id.toLowerCase(), t]));

/** The CSS class for a tag's colour ('' for a tag that isn't one of DECK_TAGS). */
export const tagClass = (tag) => {
  const t = BY_NAME.get(String(tag ?? '').trim().toLowerCase());
  return t ? `tag-${t.slug}` : '';
};

/** The deck's tags with `tag` switched on or off, in DECK_TAGS order (other tags kept, after). */
export function toggleTag(tags, tag) {
  const has = (list, x) => list.some((t) => t.toLowerCase() === x.toLowerCase());
  const next = has(tags ?? [], tag) ? (tags ?? []).filter((t) => t.toLowerCase() !== tag.toLowerCase()) : [...(tags ?? []), tag];
  const known = DECK_TAGS.map((t) => t.id).filter((id) => has(next, id));
  const others = next.filter((t) => !BY_NAME.has(t.toLowerCase()));
  return [...known, ...others];
}
