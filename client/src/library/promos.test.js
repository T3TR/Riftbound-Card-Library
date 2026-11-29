// Promo printings (from OpenRift, added by the sync): they're printings of the card like any
// other, so the printings list, the Deck Builder's printing choice and Owned/Missing include
// them; most are foil only; they show a PROMO badge, and OpenRift's images come in fixed sizes.
import { readFileSync } from 'node:fs';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { describe, expect, it } from 'vitest';
import CardBadges from '../components/CardBadges.vue';
import { buildPrintingGroups, normalizeCard } from '../filters/normalize.js';
import { badgeCodes } from '../filters/printings.js';
import { imageSrcset, sizedImage } from '../images.js';
import { addTiles, asFoil, finishFor, foilOnly, printingKinds } from './collection.js';
import { ownedMissing } from '../builder/owned.js';

const card = (id, name, extra = {}) =>
  normalizeCard({
    id,
    name,
    public_code: extra.code ?? 'SFD-R01/221',
    set: { set_id: extra.set ?? 'SFD', label: 'Spiritforged' },
    classification: { type: 'Rune', supertype: null, rarity: 'Common', domain: ['Fury'] },
    media: { image_url: extra.image ?? 'https://cmsassets.rgpub.io/sanity/images/x/rune.png' },
    metadata: extra.metadata ?? {},
    tags: [],
  });
const base = card('sfd-r01-221', 'Fury Rune');
const promo = card('sfd-r01-221-promo-nexus-sfd-altart', 'Fury Rune (Promo)', {
  code: 'SFD-R01b',
  image: 'https://openrift.app/media/cards/abc-full.webp',
  metadata: { alternate_art: true, promo: true, promo_label: 'Nexus Night · Spiritforged', foil_only: true },
});
const prizeWall = card('sfd-r01-221-prize-wall', 'Fury Rune (Promo)', { code: 'SFD-R01c', metadata: { alternate_art: true, promo: true, promo_label: 'Regional Qualifier · Prize Wall', foil_only: false } });
buildPrintingGroups([base, promo, prizeWall]);

describe('promo printings', () => {
  it('are printings of their card: the base stays the base, the promos group with it', () => {
    expect([base, promo, prizeWall].map((c) => c._n.printingKey)).toEqual(['fury rune', 'fury rune', 'fury rune']);
    expect(base._n.isBase).toBe(true);
    expect(promo._n.isPromo).toBe(true);
    expect(promo._n.promoLabel).toBe('Nexus Night · Spiritforged');
    expect(printingKinds(promo)).toEqual(['alt', 'promo']);
    expect(badgeCodes(promo)).toEqual(['ALT', 'PROMO']);
  });
  it('are foil only when OpenRift says so: copies of them are always foil', () => {
    expect(foilOnly(promo)).toBe(true);
    expect(finishFor(promo, false)).toBe(true);
    expect(foilOnly(prizeWall)).toBe(false); // made in both finishes
    expect(foilOnly(base)).toBe(false);
    // Add mode: a foil-only promo shows one tile, foil
    const tiles = addTiles([promo, prizeWall], false, () => 0);
    expect(tiles.map((t) => [t.id, Boolean(t._foil)])).toEqual([
      [promo.id, true],
      [prizeWall.id, false],
    ]);
  });
  it('count for the Deck Builder\'s Owned/Missing like any printing of the card', () => {
    const lookup = new Map([base, promo, prizeWall].map((c) => [c.id, c]));
    const deck = { runes: [base.id, base.id] };
    const collection = { entries: [{ id: promo.id, qty: 1, foil: true, lang: 'en' }] };
    const { owned, missing } = ownedMissing(deck, collection, lookup);
    const rows = owned.sections.flatMap((s) => s.rows);
    expect(rows[0].have).toBe(1); // the promo copy counts for the deck's base printing
    expect(rows[0].lines.find((l) => l.id === promo.id).version).toBe('ALT PROMO');
    expect(missing.sections.flatMap((s) => s.rows)[0].need).toBe(1);
  });
  it('show a PROMO badge, with where it came from as its title', async () => {
    const html = await renderToString(createSSRApp({ render: () => h(CardBadges, { card: asFoil(promo) }) }));
    expect(html).toContain('PROMO');
    expect(html).toContain('title="Nexus Night · Spiritforged"');
  });
});

describe('OpenRift images', () => {
  it('come at the smallest fixed size that fits (120w, 240w, 400w, else full)', () => {
    const url = 'https://openrift.app/media/cards/abc-full.webp';
    expect(sizedImage(url, 100)).toBe('https://openrift.app/media/cards/abc-120w.webp');
    expect(sizedImage(url, 360)).toBe('https://openrift.app/media/cards/abc-400w.webp');
    expect(sizedImage(url, 800)).toBe(url);
    expect(imageSrcset(url, [240, 360, 720])).toBe('https://openrift.app/media/cards/abc-240w.webp 240w, https://openrift.app/media/cards/abc-400w.webp 400w, https://openrift.app/media/cards/abc-full.webp 744w');
    expect(sizedImage('https://example.com/a.png', 300)).toBe('https://example.com/a.png');
  });
});

describe('the Collection\'s Add mode', () => {
  it('has a Promo toggle next to Foil, and lists promos only when it\'s on', () => {
    const src = readFileSync(new URL('../views/CollectionView.vue', import.meta.url), 'utf8');
    expect(src).toMatch(/<input v-model="addFoil" type="checkbox" \/> Foil\s*<\/label>\s*<label class="inline-check add-promo"[^>]*>\s*<input v-model="addPromo" type="checkbox" \/> Promo/);
    expect(src).toMatch(/\(addPromo\.value \|\| !c\._n\.isPromo\)/);
  });
});
