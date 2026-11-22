// Copies in other languages: entries keyed by printing + finish + language, the Language filter,
// the tiles' images (that language's, or the English one with a badge) and the dropdowns.
import { readFileSync } from 'node:fs';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { describe, expect, it } from 'vitest';
import CardBadges from '../components/CardBadges.vue';
import { addTiles, addToCollection, copyView, entryKey, filterCollection, mergeDuplicates, qtyOf, removeEntry, setQuantity, withDefaults } from './collection.js';

const src = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const at = '2026-01-01T00:00:00.000Z';
const ID = 'ogn-001-298';

describe('entries keyed by printing + finish + language', () => {
  it('English and Simplified Chinese copies of the same printing are separate entries', () => {
    let c = withDefaults({});
    c = addToCollection(c, ID, 1, new Date(at), false);
    c = addToCollection(c, ID, 2, new Date(at), false, 'zh-CN');
    c = addToCollection(c, ID, 1, new Date(at), true, 'zh-CN');
    c = addToCollection(c, ID, 1, new Date(at), false, 'en'); // "en" is the default: same entry as no language
    expect(c.entries.map((e) => [entryKey(e.id, e.foil, e.lang), e.qty])).toEqual([
      [ID, 2],
      [`${ID}@zh-CN`, 2],
      [`${ID}#foil@zh-CN`, 1],
    ]);
    expect(c.entries[0].lang).toBeUndefined(); // English copies carry no language
    expect([qtyOf(c, ID), qtyOf(c, ID, false, 'zh-CN'), qtyOf(c, ID, undefined, 'zh-CN'), qtyOf(c, ID, undefined, 'en')]).toEqual([5, 2, 3, 2]);
    c = setQuantity(c, ID, 5, false, 'zh-CN');
    expect(qtyOf(c, ID, false, 'zh-CN')).toBe(5);
    c = removeEntry(c, ID, false, 'en');
    expect(c.entries.map((e) => entryKey(e.id, e.foil, e.lang))).toEqual([`${ID}@zh-CN`, `${ID}#foil@zh-CN`]);
  });
  it('existing entries need no migration: no language means English; "en" and bad codes are dropped', () => {
    const c = withDefaults({ entries: [{ id: ID, qty: 1, addedAt: at }, { id: 'b', qty: 1, addedAt: at, lang: 'en' }, { id: 'c', qty: 1, addedAt: at, lang: 'Chinese!' }, { id: 'd', qty: 1, addedAt: at, lang: 'zh-CN' }] });
    expect(c.entries.map((e) => e.lang ?? null)).toEqual([null, null, null, 'zh-CN']);
  });
  it('duplicates merge per language, never across', () => {
    const r = mergeDuplicates([
      { id: ID, qty: 1, addedAt: at, lang: 'zh-CN' },
      { id: ID, qty: 1, addedAt: at },
      { id: ID, qty: 2, addedAt: at, lang: 'zh-CN' },
    ]);
    expect(r.merged).toBe(1);
    expect(r.entries.map((e) => [e.lang ?? 'en', e.qty])).toEqual([['zh-CN', 3], ['en', 1]]);
  });
});

describe('the Language filter', () => {
  const lookup = new Map([[ID, { id: ID, name: 'A', _n: { name: 'a' } }]]);
  const c = { entries: [{ id: ID, qty: 1, addedAt: at }, { id: ID, qty: 2, addedAt: at, lang: 'zh-CN' }], pets: [], prefs: {} };
  const f = (lang) => ({ query: '', lang, price: { op: 'gte', n: null }, quantity: { op: 'gte', n: null } });
  it('All languages (the Search default), or one language', () => {
    expect(filterCollection(c, lookup, f('all')).map((i) => i.entry.qty)).toEqual([1, 2]);
    expect(filterCollection(c, lookup, f('en')).map((i) => i.entry.qty)).toEqual([1]);
    expect(filterCollection(c, lookup, f('zh-CN')).map((i) => i.entry.qty)).toEqual([2]);
  });
});

describe('copy tiles', () => {
  const card = { id: ID, name: 'A', media: { image_url: 'https://cmsassets.rgpub.io/en.png' }, _n: { isVariant: false, isBase: true } };
  it("a Chinese copy shows the Chinese image and a ZH badge; without one, the English image (badge kept)", async () => {
    const zh = copyView(card, { lang: 'zh-CN', tag: 'ZH', image: 'https://openrift.app/media/cards/x-400w.webp' });
    expect([zh.media.image_url, zh._langTag, zh._key]).toEqual(['https://openrift.app/media/cards/x-400w.webp', 'ZH', `${ID}@zh-CN`]);
    const none = copyView(card, { lang: 'zh-CN', tag: 'ZH', image: null });
    expect(none.media.image_url).toBe('https://cmsassets.rgpub.io/en.png');
    expect(copyView(card, { lang: 'en' })).toBe(card); // English, not foil: the card itself
    expect(copyView(card, { lang: 'zh-CN', tag: 'ZH', image: null })).toBe(none); // cached
    const html = await renderToString(createSSRApp({ render: () => h(CardBadges, { card: { ...none, _n: { isVariant: true, isBase: false, isAlt: true } }, legality: false }) }));
    expect([...html.matchAll(/class="variant-label[^"]*"[^>]*>([^<]*)</g)].map((m) => m[1]).filter(Boolean)).toEqual(['ALT', 'ZH']); // after ALT
  });
  it('Add mode tiles follow the language being added', () => {
    const common = { id: 'c', _n: { rarity: 'Common' } };
    const own = { 'c@zh-CN': 1 };
    const tiles = addTiles([common], false, (id, foil) => own[entryKey(id, foil, 'zh-CN')] ?? 0, (cc, foil) => copyView(cc, { foil, lang: 'zh-CN', tag: 'ZH' }));
    expect(tiles.map((t) => t._key)).toEqual(['c@zh-CN']);
  });
});

describe('the collection page and the server', () => {
  it('a Language dropdown in Search (All languages first) and Add; the OpenRift credit', () => {
    const view = src('views/CollectionView.vue');
    expect(view).toMatch(/<select id="collection-lang" v-model="filters\.lang"[^>]*>\s*<option value="all">All languages<\/option>/);
    expect(view).toMatch(/<select id="add-lang" v-model="addLang"/);
    expect(view).toMatch(/const addLang = ref\('en'\)/);
    expect(src('library/collection.js')).toMatch(/lang: 'all', \/\/ 'all', or one language/);
    expect(src('components/AppFooter.vue')).toMatch(/Chinese card images from <a href="https:\/\/openrift\.app"/);
  });
});
