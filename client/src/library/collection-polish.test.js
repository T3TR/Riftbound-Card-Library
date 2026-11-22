// The collection polish: entries keyed by printing + finish, the quantity bubbles, the badge
// order, and the Add mode's search clearing on focus (Ctrl+Z brings it back).
import { readFileSync } from 'node:fs';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { describe, expect, it } from 'vitest';
import CardBadges from '../components/CardBadges.vue';
import { BADGE_ORDER, badgeCodes } from '../filters/printings.js';
import { addTiles, addToCollection, collectionOptions, defaultPrefs, entryKey, filterCollection, mergeDuplicates, sortCollection, qtyOf, removeEntry, setQuantity, withDefaults } from './collection.js';

const src = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const at = '2026-01-01T00:00:00.000Z';
const later = '2026-02-01T00:00:00.000Z';

describe('entries keyed by printing + finish', () => {
  it('a foil and a regular copy of the same printing are separate entries that never clash', () => {
    let c = withDefaults({});
    c = addToCollection(c, 'ogn-001-298', 2, new Date(at), true);
    c = addToCollection(c, 'ogn-001-298', 1, new Date(at), false);
    c = addToCollection(c, 'ogn-001-298', 1, new Date(at), true);
    expect(c.entries.map((e) => [entryKey(e.id, e.foil), e.qty])).toEqual([['ogn-001-298#foil', 3], ['ogn-001-298', 1]]);
    expect([qtyOf(c, 'ogn-001-298', true), qtyOf(c, 'ogn-001-298', false), qtyOf(c, 'ogn-001-298')]).toEqual([3, 1, 4]);
    c = setQuantity(c, 'ogn-001-298', 1, true);
    expect(qtyOf(c, 'ogn-001-298', true)).toBe(1);
    c = removeEntry(c, 'ogn-001-298', false);
    expect(c.entries).toEqual([{ id: 'ogn-001-298', qty: 1, addedAt: at, foil: true }]);
  });
  it('duplicate entries (same printing and finish) merge into one: quantities added, earliest date, first place', () => {
    const entries = [
      { id: 'a', qty: 1, addedAt: later },
      { id: 'b', qty: 2, addedAt: at, foil: true },
      { id: 'a', qty: 2, addedAt: at },
      { id: 'b', qty: 1, addedAt: at },
      { id: 'b', qty: 3, addedAt: later, foil: true },
    ];
    const r = mergeDuplicates(entries);
    expect(r.merged).toBe(2);
    expect(r.entries).toEqual([
      { id: 'a', qty: 3, addedAt: at },
      { id: 'b', qty: 5, addedAt: at, foil: true },
      { id: 'b', qty: 1, addedAt: at },
    ]);
    expect(withDefaults({ entries }).entries).toEqual(r.entries); // on load and on every save
    expect(mergeDuplicates([{ id: 'a', qty: 1, addedAt: at }]).merged).toBe(0);
  });
});

const card = (extra = {}) => ({ id: 'x', name: 'X', _n: { isVariant: true, isBase: false, banned: true, isAlt: true, isSig: true, isOver: true, ...extra } });
// Server-render the component (no DOM needed) and read the HTML
const render = (props) => renderToString(createSSRApp({ render: () => h(CardBadges, props) }));
const texts = (html, cls) => [...html.matchAll(new RegExp(`<span[^>]*class="(?:[^"]* )?${cls}(?: [^"]*)?"[^>]*>([^<]*)</span>`, 'g'))].map((m) => m[1].trim());
const has = (html, cls) => new RegExp(`class="(?:[^"]* )?${cls}(?: [^"]*)?"`).test(html);

describe('badges', () => {
  it('left to right: BANNED, SIG, OVN, ALT; foil copies have no badge (they shimmer)', async () => {
    expect(BADGE_ORDER).toEqual(['SIG', 'OVN', 'ALT', 'PRM']);
    expect(badgeCodes({ _n: { isAlt: true, isSig: true, isOver: true } })).toEqual(['SIG', 'OVN', 'ALT']);
    expect(texts(await render({ card: { ...card(), _foil: true } }), 'variant-label')).toEqual(['BANNED', 'SIG', 'OVN', 'ALT']);
    // No BANNED where legality doesn't apply (the collection)
    expect(texts(await render({ card: { ...card(), _foil: true }, legality: false }), 'variant-label')).toEqual(['SIG', 'OVN', 'ALT']);
    expect(src('components/CardBadges.vue')).not.toMatch(/FOIL|foil-label/);
    expect(src('style.css')).not.toMatch(/\.foil-label|\.qty-bubble\.foil/);
  });
  it('the collection: quantity bubbles under the tags, ×1 included; in the corner without tags', async () => {
    const html = await render({ card: { ...card(), _foil: true }, legality: false, bubbles: [{ label: '×1' }] });
    expect(html.indexOf('variant-stack')).toBeLessThan(html.indexOf('variant-labels'));
    expect(html.indexOf('variant-labels')).toBeLessThan(html.indexOf('qty-bubbles')); // under the tags
    expect(texts(html, 'qty-bubble')).toEqual(['×1']);
    expect(has(html, 'printing-badge')).toBe(false);
    const plain = await render({ card: { id: 'p', _n: { isVariant: false, isBase: true } }, legality: false, bubbles: [{ label: '×2' }] });
    expect(has(plain, 'variant-labels')).toBe(false); // no tags: the bubble takes the corner
    expect(texts(plain, 'qty-bubble')).toEqual(['×2']);
    expect(plain).toMatch(/<span class="qty-bubble"[^>]*>×2<\/span>/); // plain styling, never foil-coloured
    // A true circle: equal width and height, border-radius 50%
    expect(src('style.css')).toMatch(/\.qty-bubble \{[^}]*width: 34px;\s*height: 34px;[^}]*border-radius: 50%;/);
  });
  it('elsewhere a count of 1 still shows nothing (only the collection shows ×1)', async () => {
    const plain = { id: 'p', _n: { isVariant: false, isBase: true } };
    expect(has(await render({ card: plain, count: 1 }), 'variant-labels')).toBe(false);
    expect(texts(await render({ card: plain, count: 3 }), 'printing-badge')).toEqual(['×3']);
  });
});

describe('the collection page', () => {
  const view = src('views/CollectionView.vue');
  it('Add mode: no "owned" text or hint, the Foil tick in the bar row, one tile per finish', () => {
    expect(view).not.toMatch(/class="owned"/);
    expect(view).not.toMatch(/Any printing: click a card/);
    expect(view).not.toMatch(/\(Rare and above are always foil\)<\/small>/);
    expect(view).toMatch(/<label v-if="mode === 'add'" class="inline-check add-foil"/);
    expect(view).not.toMatch(/FOIL ×/);
    expect(view).toMatch(/addTiles\(\s*addResults\.value/);
    expect(view).toMatch(/const foil = Boolean\(card\._foil\) \|\| finishFor\(card, false\)/); // a tile adds its own finish
  });
  it('every card has the hover preview: showcase, grid, Add results and pets', () => {
    expect((view.match(/^\s+preview( |$)/gm) ?? []).length + (view.match(/ preview @select/g) ?? []).length).toBeGreaterThanOrEqual(4);
  });
  it('Add mode: focusing the search clears it; Ctrl/Cmd+Z right after restores it', () => {
    expect(view).toMatch(/@focus="onSearchFocus"/);
    expect(view).toMatch(/if \(mode\.value !== 'add' \|\| !filters\.query\) return;/);
    expect(view).toMatch(/e\.key\.toLowerCase\(\) !== 'z' \|\| !\(e\.ctrlKey \|\| e\.metaKey\)/);
  });
});

describe('Add mode tiles, one per finish', () => {
  const common = { id: 'c', _n: { rarity: 'Common' } };
  const rare = { id: 'r', _n: { rarity: 'Rare' } };
  const tiles = (cards, tick, own = {}) => addTiles(cards, tick, (id, foil) => own[`${id}${foil ? '#foil' : ''}`] ?? 0).map((t) => `${t.id}${t._foil ? ' foil' : ''}`);
  it('an unowned card shows one tile, its finish following the Foil tick (Rare and above always foil)', () => {
    expect(tiles([common, rare], false)).toEqual(['c', 'r foil']);
    expect(tiles([common, rare], true)).toEqual(['c foil', 'r foil']);
  });
  it('a card owned in both finishes shows both tiles; an owned finish always shows', () => {
    expect(tiles([common], false, { c: 1, 'c#foil': 2 })).toEqual(['c', 'c foil']);
    expect(tiles([common], true, { c: 1, 'c#foil': 2 })).toEqual(['c', 'c foil']);
    expect(tiles([common], false, { 'c#foil': 2 })).toEqual(['c', 'c foil']); // the regular tile adds a regular copy
    expect(tiles([common], true, { c: 1 })).toEqual(['c', 'c foil']); // the foil tile adds a foil copy
    expect(tiles([common], false, { c: 1 })).toEqual(['c']);
  });
});

describe('the foil shimmer', () => {
  const css = src('style.css');
  it('one pseudo-element per card, animating only transform, on its own random cycle, bottom right to top left', () => {
    expect(css).toMatch(/\.foil-shimmer::after \{[^}]*will-change: transform;[^}]*animation: var\(--foil-anim, foil-sweep-55\) var\(--foil-cycle, 5\.5s\) linear var\(--foil-delay, 0s\) infinite;/);
    // One set of keyframes per cycle, the sweep about 1.9 s in each (47.5% of 4 s, 34.5% of 5.5 s, 27% of 7 s)
    for (const [name, pct, secs] of [['foil-sweep-4', 47.5, 4], ['foil-sweep-55', 34.5, 5.5], ['foil-sweep-7', 27, 7]]) {
      const keyframes = css.match(new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n\\}`))[1];
      expect(keyframes).not.toMatch(/background|filter|opacity/);
      expect(keyframes).toMatch(/0% \{\s*transform: translate3d\(50%, 50%, 0\);/); // from the bottom right
      expect(keyframes).toMatch(new RegExp(`${pct}% \\{\\s*transform: translate3d\\(-50%, -50%, 0\\);`));
      expect(Math.abs((pct / 100) * secs - 1.9)).toBeLessThan(0.05);
    }
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.foil-shimmer::after \{\s*animation: none;/);
  });
  it('foil copies shimmer in the grid and on pets', () => {
    expect(src('components/CardGrid.vue')).toMatch(/\{ 'foil-shimmer': card\._foil \}/);
    expect(src('components/DeckTile.vue')).toMatch(/\{ 'foil-shimmer': foil \}/);
    expect(src('views/CollectionView.vue')).toMatch(/:foil="petFoil\(p\.id\)"/);
  });
});

describe('Min price by market', () => {
  const cards = new Map([
    ['a', { id: 'a', name: 'A', _n: { name: 'a' }, price: { usd: 10, eur: 2 } }],
    ['b', { id: 'b', name: 'B', _n: { name: 'b' }, price: { usd: 3, eur: 6.5 } }],
  ]);
  const c = { entries: [{ id: 'a', qty: 1, addedAt: at }, { id: 'b', qty: 1, addedAt: later }], pets: [], prefs: {} };
  const f = (n) => ({ query: '', price: { op: 'gte', n }, quantity: { op: 'gte', n: null } });
  it('the minimum applies to the chosen market (TCGplayer by default), in whole units', () => {
    expect(filterCollection(c, cards, f(5)).map((i) => i.card.id)).toEqual(['a']);
    expect(filterCollection(c, cards, f(5), 'eur').map((i) => i.card.id)).toEqual(['b']);
    expect(filterCollection(c, cards, f(6), 'eur').map((i) => i.card.id)).toEqual(['b']); // €6.50 counts as 6
  });
  it('the price sort and the counter range follow the same market', () => {
    const items = filterCollection(c, cards, f(null));
    expect(sortCollection(items, 'price', 'desc').map((i) => i.card.id)).toEqual(['a', 'b']);
    expect(sortCollection(items, 'price', 'desc', 'eur').map((i) => i.card.id)).toEqual(['b', 'a']);
    expect(collectionOptions(c, cards, { cards: [], indexes: {}, sets: [], setOrder: new Map() }, 'eur').price.max).toBe(7);
    expect(defaultPrefs().priceMarket).toBe('usd');
  });
  it('two stacked checkboxes, TCGplayer on top, one checked; the choice is kept in the prefs', () => {
    const view = src('views/CollectionView.vue');
    const tcg = view.indexOf('title="TCGplayer market price"');
    const cm = view.indexOf('title="Cardmarket low price"');
    expect(tcg).toBeGreaterThan(0);
    expect(cm).toBeGreaterThan(tcg);
    expect(view).toMatch(/prefs: \{ \.\.\.col\.value\.prefs, priceMarket: m \}/);
    // Left to right: the label (no currency), the checkboxes, then the counter
    const label = view.indexOf('>Min price</label>');
    const counter = view.indexOf('<StatControl :filter="priceFilter"');
    expect(label).toBeGreaterThan(0);
    expect(label).toBeLessThan(tcg);
    expect(cm).toBeLessThan(counter);
  });
});
