// Tags for decks, synergies and combos. Each tag is { name, color }: its colour (a hex code) is
// part of the data, and the app draws the tag from it (a border, a tinted background and lighter
// text: `.b-tag.tinted` in style.css), so tags made with "+ New Tag" need no CSS.
// Each kind has a Default list (shared/default-tags.json) and a Custom list (data/tags.json,
// through stores/tags.js). Tags on a deck, synergy or combo are kept by name.
import DEFAULTS from '../../../shared/default-tags.json';

/** The list used by each Deck Builder kind. */
export const TAG_KIND = { decks: 'DECK_TAGS', synergies: 'SYNERGY_TAGS', combos: 'COMBO_TAGS' };
export const DEFAULT_TAGS = DEFAULTS;
export const DECK_TAGS = DEFAULTS.DECK_TAGS;

const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/** The colour of the tag called `name` in `list` ([{ name, color }]), or '' for a tag it doesn't hold. */
export const tagColor = (list, name) => (list ?? []).find((t) => same(t.name, name))?.color ?? '';

/** The inline style that colours a tag ('--tag': its colour), or nothing without one. */
export const tagStyle = (color) => (color ? { '--tag': color } : undefined);

/**
 * `tags` with `tag` switched on or off, in the order of `list` (the kind's tags), any others
 * kept after them.
 */
export function toggleTag(tags, tag, list = DECK_TAGS) {
  const current = tags ?? [];
  const next = current.some((t) => same(t, tag)) ? current.filter((t) => !same(t, tag)) : [...current, tag];
  const known = list.map((t) => t.name).filter((n) => next.some((t) => same(t, n)));
  const others = next.filter((t) => !list.some((x) => same(x.name, t)));
  return [...known, ...others];
}

/** "#c0392b" -> { r: 192, g: 57, b: 43 } (null for anything else). */
export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** { r, g, b } (0-255 each) -> "#c0392b" (null when a value is out of range). */
export function rgbToHex({ r, g, b } = {}) {
  const ok = (v) => Number.isInteger(v) && v >= 0 && v <= 255;
  if (![r, g, b].every(ok)) return null;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
