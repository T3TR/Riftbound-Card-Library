// The collection polish: entries keyed by printing + finish, the quantity bubbles, the badge
// order, and the Add mode's search clearing on focus (Ctrl+Z brings it back).
import { readFileSync } from 'node:fs';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { describe, expect, it } from 'vitest';
import CardBadges from '../components/CardBadges.vue';
import { BADGE_ORDER, badgeCodes } from '../filters/printings.js';
import { addToCollection, entryKey, mergeDuplicates, qtyOf, removeEntry, setQuantity, withDefaults } from './collection.js';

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
  it('left to right: BANNED, FOIL, SIG, OVN, ALT', async () => {
    expect(BADGE_ORDER).toEqual(['SIG', 'OVN', 'ALT', 'PRM']);
    expect(badgeCodes({ _n: { isAlt: true, isSig: true, isOver: true } })).toEqual(['SIG', 'OVN', 'ALT']);
    expect(texts(await render({ card: { ...card(), _foil: true } }), 'variant-label')).toEqual(['BANNED', 'FOIL', 'SIG', 'OVN', 'ALT']);
    // No BANNED where legality doesn't apply (the collection)
    expect(texts(await render({ card: { ...card(), _foil: true }, legality: false }), 'variant-label')).toEqual(['FOIL', 'SIG', 'OVN', 'ALT']);
  });
  it('the collection: quantity bubbles under the tags, ×1 included; in the corner without tags', async () => {
    const html = await render({ card: { ...card(), _foil: true }, legality: false, bubbles: [{ label: '×1' }] });
    expect(html.indexOf('variant-stack')).toBeLessThan(html.indexOf('variant-labels'));
    expect(html.indexOf('variant-labels')).toBeLessThan(html.indexOf('qty-bubbles')); // under the tags
    expect(texts(html, 'qty-bubble')).toEqual(['×1']);
    expect(has(html, 'printing-badge')).toBe(false);
    const plain = await render({ card: { id: 'p', _n: { isVariant: false, isBase: true } }, legality: false, bubbles: [{ label: '×2' }, { label: 'FOIL ×1', foil: true }] });
    expect(has(plain, 'variant-labels')).toBe(false); // no tags: the bubbles take the corner
    expect(texts(plain, 'qty-bubble')).toEqual(['×2', 'FOIL ×1']);
    expect(plain).toMatch(/class="qty-bubble foil"[^>]*>FOIL ×1/);
  });
  it('elsewhere a count of 1 still shows nothing (only the collection shows ×1)', async () => {
    const plain = { id: 'p', _n: { isVariant: false, isBase: true } };
    expect(has(await render({ card: plain, count: 1 }), 'variant-labels')).toBe(false);
    expect(texts(await render({ card: plain, count: 3 }), 'printing-badge')).toEqual(['×3']);
  });
});

describe('the collection page', () => {
  const view = src('views/CollectionView.vue');
  it('Add mode: no "owned" text or hint, the Foil tick in the bar row, regular and foil counts apart, FOIL previewed', () => {
    expect(view).not.toMatch(/class="owned"/);
    expect(view).not.toMatch(/Any printing: click a card/);
    expect(view).not.toMatch(/\(Rare and above are always foil\)<\/small>/);
    expect(view).toMatch(/<label v-if="mode === 'add'" class="inline-check add-foil"/);
    expect(view).toMatch(/label: `FOIL ×\$\{foil\}`/);
    expect(view).toMatch(/finishFor\(c, addFoil\.value\) \? asFoil\(c\) : c/);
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
