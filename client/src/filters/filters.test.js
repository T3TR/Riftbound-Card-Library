import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyFilters, defaultValues, filters, valuesFromQuery, valuesToQuery, activeChips } from './index.js';
import { buildPrintingGroups, buildSetOrder, normalizeCard, parseKeywords, printingKey } from './normalize.js';
import textSearch from './textSearch.js';
import domain from './domain.js';
import cardType from './cardType.js';
import supertype from './supertype.js';
import energy from './energy.js';
import keywords from './keywords.js';
import tags from './tags.js';
import set from './set.js';
import printings, { groupPrintings, printingCodes } from './printings.js';
import { sortCards } from '../sorting.js';
import { legalityOf } from '../legality.js';

// --- fixtures -----------------------------------------------------------------

const sample = (file) => JSON.parse(readFileSync(new URL(`../../../samples/riftcodex/${file}`, import.meta.url), 'utf8'));
const sets = sample('sets.json').items;
const setOrder = buildSetOrder(sets);

const legend = sample('jinx-loose-cannon-legend.json')[0];
const demolitionist = sample('jinx-demolitionist-champion.json');
const rebel = sample('jinx-rebel-champion.json');
const jinxPrintings = sample('name-jinx.json').items;

/** Hand-made card with sensible defaults. */
function makeCard({ name = 'Test Card', type = 'Unit', supertype = null, domain = ['Fury'], energy = 2, might = 2, power = 1, text = '', set = 'OGN', number = 1, tags = [], meta = {} } = {}) {
  return {
    id: `${set}-${number}-${name}`,
    name,
    collector_number: number,
    attributes: { energy, might, power },
    classification: { type, supertype, rarity: 'Common', domain },
    text: { rich: `<p>${text}</p>`, plain: text, flavour: null },
    set: { set_id: set, label: set },
    media: { image_url: '', artist: 'Someone' },
    tags,
    metadata: { alternate_art: false, overnumbered: false, signature: false, ...meta },
  };
}

const prep = (cards) => {
  const out = cards.map((c) => normalizeCard(structuredClone(c), { setOrder }));
  buildPrintingGroups(out);
  return out;
};

const values = (overrides = {}) => ({ ...defaultValues(), ...overrides });
const names = (cards) => cards.map((c) => c.name);

// --- normalize ----------------------------------------------------------------

describe('normalize', () => {
  it('parses bracketed keywords and strips numbers', () => {
    expect(parseKeywords('[Accelerate] (pay...)[Assault 2] (+2 :rb_might:)')).toEqual(['accelerate', 'assault']);
    expect(parseKeywords('[NO TEXT]')).toEqual([]);
  });

  it('gives every printing of a card the same key', () => {
    expect(printingKey('Jinx - Rebel (Alternate Art)')).toBe('jinx rebel');
    expect(printingKey('Jinx, Demolitionist (Overnumbered)')).toBe(printingKey('Jinx - Demolitionist'));
  });
});

// --- individual filters -------------------------------------------------------

describe('text search', () => {
  const [card] = prep([demolitionist]);
  it('matches name and rules text, every word', () => {
    expect(textSearch.test(card, { query: 'jinx discard', nameOnly: false })).toBe(true);
    expect(textSearch.test(card, { query: 'jinx ganking', nameOnly: false })).toBe(false);
  });
  it('can match the name only', () => {
    expect(textSearch.test(card, { query: 'discard', nameOnly: true })).toBe(false);
    expect(textSearch.test(card, { query: 'demolition', nameOnly: true })).toBe(true);
  });
});

describe('domain', () => {
  const cards = prep([legend, demolitionist, rebel]); // Fury+Chaos, Fury, Chaos
  const run = (values, mode) => names(cards.filter((c) => domain.test(c, { values, mode })));

  it('and/or: any selected domain (one, the other, or both)', () => {
    expect(run(['Fury'], 'or')).toEqual(['Jinx - Loose Cannon', 'Jinx - Demolitionist']);
    expect(run(['Fury', 'Chaos'], 'or')).toEqual(['Jinx - Loose Cannon', 'Jinx - Demolitionist', 'Jinx - Rebel']);
  });
  it("an old saved 'includes' (or no mode) counts as and/or", () => {
    expect(run(['Fury', 'Chaos'], 'includes')).toEqual(['Jinx - Loose Cannon', 'Jinx - Demolitionist', 'Jinx - Rebel']);
    expect(run(['Chaos'], undefined)).toEqual(['Jinx - Loose Cannon', 'Jinx - Rebel']);
    expect(valuesToQuery(values({ domain: { values: ['Fury'], mode: 'includes' } })).toString()).toBe('domain=Fury');
    expect(activeChips(values({ domain: { values: ['Fury'], mode: 'includes' } }))[0].label).toBe('Domain: Fury');
  });
  it('exactly: only the selected domains', () => {
    expect(run(['Fury'], 'exact')).toEqual(['Jinx - Demolitionist']);
    expect(run(['Chaos', 'Fury'], 'exact')).toEqual(['Jinx - Loose Cannon']);
  });
  it('defaults to and/or, with only and/or and exactly offered', () => {
    expect(domain.defaultValue().mode).toBe('or');
    expect(domain.modes.map((m) => m.label)).toEqual(['And/Or', 'Exactly']);
    expect(valuesFromQuery(new URLSearchParams('domain=Fury&domainMode=includes')).domain).toEqual({ values: ['Fury'], mode: 'or' });
    expect(domain.control).toBe('icons');
  });
});

describe('type and supertype', () => {
  const cards = prep([legend, demolitionist, makeCard({ name: 'Token', supertype: 'Token' })]);
  it('filters by type', () => expect(names(cards.filter((c) => cardType.test(c, { values: ['Legend'], mode: 'any' })))).toEqual(['Jinx - Loose Cannon']));
  it('filters by supertype', () =>
    expect(names(cards.filter((c) => supertype.test(c, { values: ['Champion', 'Token'], mode: 'any' })))).toEqual(['Jinx - Demolitionist', 'Token']));
});

describe('stat filters (energy, might, power)', () => {
  const cards = prep([legend, demolitionist, rebel, makeCard({ name: 'Four', energy: 4 })]); // energy null, 3, 5, 4
  const run = (op, n) => names(cards.filter((c) => energy.test(c, { op, n })));
  it('equal, greater-or-equal, less-or-equal', () => {
    expect(run('eq', 4)).toEqual(['Four']);
    expect(run('gte', 4)).toEqual(['Jinx - Rebel', 'Four']);
    expect(run('lte', 4)).toEqual(['Jinx - Demolitionist', 'Four']);
  });
  it('is off until a number is set, and only then drops cards without the stat', () => {
    expect(energy.defaultValue()).toEqual({ op: 'eq', n: null });
    expect(energy.isActive({ op: 'gte', n: null })).toBe(false);
    expect(applyFilters(cards, values({ energy: { op: 'gte', n: null } }))).toHaveLength(4);
    expect(applyFilters(cards, values({ energy: { op: 'gte', n: 0 } }))).toHaveLength(3);
  });
  it('makes chips and URL params', () => {
    expect(activeChips(values({ energy: { op: 'gte', n: 3 } }))[0].label).toBe('Energy ≥ 3');
    expect(activeChips(values({ energy: { op: 'eq', n: 0 } }))[0].label).toBe('Energy = 0');
    expect(valuesToQuery(values({ energy: { op: 'eq', n: 3 } })).toString()).toBe('energy=3');
    expect(valuesFromQuery(new URLSearchParams('energy=3&energyOp=lte')).energy).toEqual({ op: 'lte', n: 3 });
    expect(valuesFromQuery(new URLSearchParams('energy=abc&energyOp=bogus')).energy).toEqual({ op: 'eq', n: null });
  });
});

describe('keywords', () => {
  const cards = prep([demolitionist, rebel, makeCard({ name: 'Shielded', text: '[Shield 2] [Assault]' })]);
  it('matches cards that have every selected keyword (like Domain "Includes"), case-insensitive', () => {
    const run = (values) => names(cards.filter((c) => keywords.test(c, { values, mode: 'includes' })));
    expect(run(['Assault'])).toEqual(['Jinx - Demolitionist', 'Shielded']);
    expect(run(['assault', 'ACCELERATE'])).toEqual(['Jinx - Demolitionist']);
    expect(run(['Assault', 'Shield'])).toEqual(['Shielded']);
  });
  it('has no match-mode choice and ignores old kwMode URL params', () => {
    expect(keywords.modes).toBeNull();
    expect(keywords.defaultValue()).toEqual({ values: [], mode: 'includes' });
    expect(valuesFromQuery(new URLSearchParams('kw=Assault&kwMode=any')).keyword).toEqual({ values: ['Assault'], mode: 'includes' });
    expect(valuesToQuery(values({ keyword: { values: ['Assault', 'Shield'], mode: 'includes' } })).toString()).toBe('kw=Assault&kw=Shield');
    // "any" from an old link is not a choice any more: the stored mode is ignored
    expect(names(cards.filter((c) => keywords.test(c, { values: ['Assault', 'Shield'], mode: 'any' })))).toEqual(['Shielded']);
  });
  it('builds options from the cards', () => {
    const opts = keywords.options({ cards });
    expect(opts.map((o) => o.value)).toEqual(['Accelerate', 'Assault', 'Shield']);
    expect(opts.find((o) => o.value === 'Assault').count).toBe(2);
  });
});

describe('tags and set', () => {
  const cards = prep([legend, demolitionist, makeCard({ name: 'Piltover thing', tags: ['Piltover'], set: 'SFD' })]);
  it('tags', () => expect(names(cards.filter((c) => tags.test(c, { values: ['Zaun'], mode: 'any' })))).toEqual(['Jinx - Demolitionist']));
  it('set', () => expect(names(cards.filter((c) => set.test(c, { values: ['SFD'], mode: 'any' })))).toEqual(['Piltover thing']));
  it('set options use names from /api/sets', () => {
    const opts = set.options({ cards, sets, setOrder });
    expect(opts.map((o) => o.label)).toEqual(['Origins (OGN)', 'Spiritforged (SFD)']);
  });
});

// --- printings ------------------------------------------------------------------

describe('printings', () => {
  const cards = prep(jinxPrintings); // 10 printings of 3 Jinx cards
  const withShown = (extra = {}) => values({ printings: { ...printings.defaultValue(), ...extra } });
  const allShown = { showAlt: true, showOver: true, showSig: true, showPromo: true };

  it('excludes variants and promos by default, and is not "active"', () => {
    expect(names(cards.filter((c) => printings.test(c, printings.defaultValue()))).sort()).toEqual([
      'Jinx - Demolitionist',
      'Jinx - Loose Cannon',
      'Jinx - Rebel',
    ]);
    expect(printings.isActive(printings.defaultValue())).toBe(false); // no chip, no URL param
  });

  it('makes each kind of printing eligible when its option is on', () => {
    const eligible = (extra) => names(cards.filter((c) => printings.test(c, { ...printings.defaultValue(), ...extra })));
    expect(eligible({ showAlt: true })).toContain('Jinx - Rebel (Alternate Art)');
    expect(eligible({ showOver: true })).toContain('Jinx - Loose Cannon (Overnumbered)');
    expect(eligible({ showSig: true })).toContain('Jinx - Loose Cannon (Signature)');
    expect(eligible({ showPromo: true }).filter((n) => n === 'Jinx - Rebel')).toHaveLength(3); // OGN + PR + OPP
    expect(eligible(allShown)).toHaveLength(10);
  });

  it('shows one base tile per card by default', () => {
    const tiles = applyFilters(cards, values());
    expect(names(tiles).sort()).toEqual(['Jinx - Demolitionist', 'Jinx - Loose Cannon', 'Jinx - Rebel']);
    for (const card of tiles) expect(card._n.isBase).toBe(true);
  });

  it('adds each enabled kind of variant as its own tile', () => {
    const count = (extra) => applyFilters(cards, withShown(extra)).length;
    expect(count({})).toBe(3);
    expect(count({ showAlt: true })).toBe(4); // + Jinx - Rebel (Alternate Art)
    expect(count({ showOver: true })).toBe(5); // + Demolitionist (Overnumbered), Loose Cannon (Overnumbered); Riftcodex flags the Signature one as signature only
    expect(count({ showSig: true })).toBe(4); // + Loose Cannon (Signature)
    expect(count({ showPromo: true })).toBe(6); // + Rebel PR, Rebel OPP, Loose Cannon OPP
    expect(count(allShown)).toBe(10); // every printing
    const tiles = applyFilters(cards, withShown({ showAlt: true }));
    expect(names(tiles)).toContain('Jinx - Rebel (Alternate Art)');
    expect(tiles.find((c) => c.name === 'Jinx - Rebel')._n.isBase).toBe(true); // base tile stays
  });

  it('counts standard reprints in the base tile, not variants', () => {
    for (const card of applyFilters(cards, withShown(allShown))) expect(card._n.groupSize).toBe(1);
    expect(groupPrintings(cards).find((c) => c.name === 'Jinx - Loose Cannon')._n.printingCount).toBe(4); // all printings
  });

  it('shows a variant that matches other filters once its option is on', () => {
    const showcase = { rarity: { values: ['Showcase'], mode: 'any' } };
    expect(applyFilters(cards, values(showcase))).toHaveLength(0);
    expect(names(applyFilters(cards, { ...withShown({ showAlt: true }), ...showcase }))).toEqual(['Jinx - Rebel (Alternate Art)']);
  });

  it('keeps a card that only exists as a variant, using its best variant as the base', () => {
    const only = prep([makeCard({ name: 'Lonely - Alt', meta: { alternate_art: true }, number: 54 })]);
    expect(only[0]._n.isBase).toBe(true);
    expect(applyFilters(only, values())).toHaveLength(1);
  });

  it('labels options with short codes, which tiles and the printings list reuse', () => {
    expect(printings.toggles.map((t) => `${t.label} -> ${t.short}`).slice(0, 3)).toEqual([
      'Show alt art (ALT) -> ALT',
      'Show overnumbered (OVN) -> OVN',
      'Show signature (SIG) -> SIG',
    ]);
    const code = (name) => printingCodes(cards.find((c) => c.name === name));
    expect(code('Jinx - Rebel (Alternate Art)')).toEqual(['ALT']);
    expect(code('Jinx - Loose Cannon (Overnumbered)')).toEqual(['OVN']);
    expect(printingCodes(cards.find((c) => c.name === 'Jinx - Rebel' && c.set.set_id === 'OGN'))).toEqual([]);
    expect(printingCodes(cards.find((c) => c.name === 'Jinx - Rebel' && c.set.set_id === 'PR'))).toEqual(['PROMO']);
    expect(printingCodes({ metadata: { signature: true, overnumbered: true } })).toEqual(['SIG', 'OVN']);
    expect(printingCodes({ metadata: { alternate_art: true, special: true } })).toEqual(['ALT']); // SP printings count as ALT
  });

  it('Hide default printings leaves only variants (all kinds, or the shown ones)', () => {
    const run = (extra) => applyFilters(cards, withShown({ hideDefaults: true, ...extra }));
    const kinds = (list) => list.map((c) => printingCodes(c).join('+')).sort();
    // No Show option on: every variant printing, no standard ones
    expect(run({}).every((c) => c._n.isVariant)).toBe(true);
    expect(run({})).toHaveLength(7); // 10 Jinx printings - 3 standard
    // With Show options on: only those kinds
    expect(kinds(run({ showAlt: true }))).toEqual(['ALT']);
    expect(kinds(run({ showOver: true }))).toEqual(['OVN', 'OVN']);
    expect(run({ showPromo: true }).map((c) => c.set.set_id).sort()).toEqual(['OPP', 'OPP', 'PR']);
    // chip + URL
    const v = withShown({ hideDefaults: true });
    expect(activeChips(v).map((c) => c.label)).toEqual(['Hiding: default printings']);
    expect(valuesToQuery(v).toString()).toBe('hide=default');
    expect(valuesFromQuery(new URLSearchParams('hide=default')).printings.hideDefaults).toBe(true);
  });

  it('offers only the Show options in its dropdown', () => {
    expect(printings.toggles.map((t) => t.value)).toEqual(['showAlt', 'showOver', 'showSig', 'showPromo', 'hideDefaults']);
    expect(valuesFromQuery(new URLSearchParams('group=1')).printings).toEqual(printings.defaultValue());
  });
});

// --- registry -----------------------------------------------------------------------

describe('registry', () => {
  it('lists filters in the filter bar order', () => {
    expect(filters.map((f) => f.id)).toEqual([
      'text', 'domain', 'type', 'supertype', 'keyword', 'tag', 'energy', 'power', 'might', 'set', 'rarity', 'printings',
    ]);
  });

  it('has no artist filter', () => {
    expect(filters.map((f) => f.id)).not.toContain('artist');
    expect(valuesFromQuery(new URLSearchParams('artist=Someone'))).not.toHaveProperty('artist');
  });
});

// --- combined, URL state, chips, sorting --------------------------------------------

describe('combined filters', () => {
  const cards = prep([legend, demolitionist, rebel, ...jinxPrintings]);

  it('Champion units with energy 3 or more', () => {
    const v = values({
      type: { values: ['Unit'], mode: 'any' },
      supertype: { values: ['Champion'], mode: 'any' },
      energy: { op: 'gte', n: 3 },
    });
    expect(names(applyFilters(cards, v)).sort()).toEqual(['Jinx - Demolitionist', 'Jinx - Rebel']);
  });

  it('round-trips through the URL query', () => {
    const v = values({
      text: { query: 'jinx', nameOnly: true },
      domain: { values: ['Fury', 'Chaos'], mode: 'exact' },
      energy: { op: 'gte', n: 3 },
      printings: { ...printings.defaultValue(), showPromo: true },
    });
    const params = valuesToQuery(v);
    expect(params.toString()).toBe('q=jinx&qn=1&domain=Fury&domain=Chaos&domainMode=exact&energy=3&energyOp=gte&show=promo');
    expect(valuesFromQuery(new URLSearchParams(params.toString()))).toEqual(v);
  });

  it('leaves default values out of the URL', () => {
    expect(valuesToQuery(values({ domain: { values: ['Fury'], mode: 'or' } })).toString()).toBe('domain=Fury');
    expect(valuesToQuery(values()).toString()).toBe('');
  });

  it('makes one chip per selected value', () => {
    const chips = activeChips(values({ domain: { values: ['Fury', 'Chaos'], mode: 'or' } }));
    expect(chips.map((c) => c.label)).toEqual(['Domain: Fury', 'Domain: Chaos']);
    expect(chips[0].value).toEqual({ values: ['Chaos'], mode: 'or' });
    expect(activeChips(values({ domain: { values: ['Fury'], mode: 'exact' } }))[0].label).toBe('Domain (Exactly): Fury');
    expect(activeChips(values({ printings: { ...printings.defaultValue(), showAlt: true } }))[0].label).toBe('Showing: ALT');
  });
});

describe('sorting', () => {
  const cards = prep([legend, demolitionist, rebel]);
  it('sorts by energy with blanks last in both directions', () => {
    expect(names(sortCards(cards, 'energy', 'asc'))).toEqual(['Jinx - Demolitionist', 'Jinx - Rebel', 'Jinx - Loose Cannon']);
    expect(names(sortCards(cards, 'energy', 'desc'))).toEqual(['Jinx - Rebel', 'Jinx - Demolitionist', 'Jinx - Loose Cannon']);
  });
  it('sorts by set and collector number by default', () => {
    expect(names(sortCards(cards))).toEqual(['Jinx - Demolitionist', 'Jinx - Rebel', 'Jinx - Loose Cannon']);
  });
});

// --- Riot scraper data (the default card source) ------------------------------------

describe('with Riot scraper data', () => {
  const riotSample = (file) => JSON.parse(readFileSync(new URL(`../../../samples/riot-scraper/${file}`, import.meta.url), 'utf8'));
  const riotSets = riotSample('mapped-sets.json');
  const riotOrder = buildSetOrder(riotSets);
  const riotCards = riotSample('mapped-cards.json').map((c) => normalizeCard(structuredClone(c), { setOrder: riotOrder }));
  buildPrintingGroups(riotCards);

  it('orders sets by the source order (no release dates in Riot data)', () => {
    expect([...riotOrder.keys()]).toEqual(['OGN', 'OGS', 'SFD', 'UNL', 'VEN', 'RAD']);
  });

  it('groups printings by name, including Legends and their Starter printings', () => {
    const jinx = applyFilters(riotCards, values({ text: { query: 'jinx', nameOnly: true } }));
    expect(names(jinx)).toEqual(['Jinx - Demolitionist', 'Jinx - Rebel', 'Jinx - Loose Cannon']);
    const all = values({ text: { query: 'jinx', nameOnly: true }, printings: { showAlt: true, showOver: true, showSig: true, showPromo: true } });
    expect(applyFilters(riotCards, all).map((c) => c.public_code)).toEqual([
      'OGN-030/298',
      'OGN-030a/298',
      'OGN-202/298',
      'OGN-202a/298',
      'OGN-251/298',
      'OGN-301*/298',
      'OGN-301/298',
      'VEN-168/166',
    ]);
    const annie = applyFilters(riotCards, values({ text: { query: 'dark child', nameOnly: true } }));
    expect(names(annie)).toEqual(['Annie - Dark Child (Starter)']);
  });

  it('uses the standard printing as the default art (Ahri - Confident is RAD-038/167, not RAD-SP1/005)', () => {
    const ahri = (extra = {}) =>
      applyFilters(riotCards, values({ text: { query: 'confident', nameOnly: true }, printings: { ...printings.defaultValue(), ...extra } }));
    expect(ahri().map((c) => c.public_code)).toEqual(['RAD-038/167']);
    expect(ahri()[0]._n.isBase).toBe(true);
    expect(ahri({ showAlt: true }).map((c) => c.public_code)).toEqual(['RAD-038/167', 'RAD-SP1/005']);
  });

  it('printing options change the tiles while a tag filter is active', () => {
    const jinxTag = (extra = {}) =>
      applyFilters(riotCards, values({ tag: { values: ['Jinx'], mode: 'any' }, printings: { ...printings.defaultValue(), ...extra } })).length;
    expect(jinxTag()).toBe(3); // the three base printings
    expect(jinxTag({ showAlt: true })).toBe(5); // + OGN-030a, OGN-202a
    expect(jinxTag({ showOver: true })).toBe(6); // + OGN-301*, OGN-301, VEN-168
    expect(jinxTag({ showSig: true })).toBe(4); // + OGN-301*
    expect(jinxTag({ showAlt: true, showOver: true, showSig: true })).toBe(8); // every Jinx printing
  });

  it('domain, type, supertype, stats, keywords and tags work on the new data', () => {
    const run = (v) => names(applyFilters(riotCards, values(v)));
    expect(run({ domain: { values: ['Fury', 'Chaos'], mode: 'exact' } })).toEqual(['Jinx - Loose Cannon', 'Annie - Dark Child (Starter)']);
    // And/Or: the Fury/Chaos cards, and the mono-Fury and mono-Chaos ones too
    expect(run({ domain: { values: ['Fury', 'Chaos'], mode: 'or' } })).toEqual(expect.arrayContaining(['Jinx - Loose Cannon', 'Annie - Dark Child (Starter)', 'Jinx - Rebel', 'Boots of Swiftness']));
    expect(run({ domain: { values: ['Chaos'], mode: 'exact' } })).toEqual(['Jinx - Rebel', 'Boots of Swiftness']);
    expect(run({ type: { values: ['Legend'], mode: 'any' }, text: { query: 'jinx', nameOnly: false } })).toEqual(['Jinx - Loose Cannon']);
    expect(run({ supertype: { values: ['Champion'], mode: 'any' }, energy: { op: 'gte', n: 5 } })).toEqual(['Jinx - Rebel', 'Annie - Fiery', 'Jax - Unmatched']);
    expect(run({ keyword: { values: ['Ganking'], mode: 'includes' } })).toEqual(['Boots of Swiftness']); // from recovered Gear effect text
    expect(run({ tag: { values: ['Zaun'], mode: 'any' } })).toEqual(['Jinx - Demolitionist', 'Jinx - Rebel']);
  });

  it('offers only the printing options the data has (no promo sets in Riot data)', () => {
    expect(printings.options({ cards: riotCards }).map((o) => o.value)).toEqual(['showAlt', 'showOver', 'showSig', 'hideDefaults']);
  });
});

// --- legality ------------------------------------------------------------------------

describe('legality', () => {
  const ban = (format, effective) => ({ format, formatLabel: format === 'standard' ? 'Standard Constructed' : '2v2 Constructed', effective });
  const now = new Date('2026-11-17T12:00:00Z');

  it('is banned in Standard from the effective date', () => {
    const card = { bans: [ban('standard', '2026-03-31'), ban('2v2', '2026-03-31')] };
    const l = legalityOf(card, now);
    expect(l.banned).toBe(true);
    expect(l.summary).toBe('Banned in Standard Constructed and 2v2 Constructed');
  });

  it('shows announced bans as upcoming until they take effect', () => {
    const card = { bans: [ban('standard', '2026-11-23'), ban('2v2', '2026-11-23')] };
    expect(legalityOf(card, now).banned).toBe(false);
    expect(legalityOf(card, now).summary).toMatch(/^Legal · banned in Standard Constructed and 2v2 Constructed from /);
    expect(legalityOf(card, new Date('2026-11-23T12:00:00Z')).banned).toBe(true);
  });

  it('a 2v2-only ban does not mark the card banned (Standard)', () => {
    const l = legalityOf({ bans: [ban('2v2', '2026-09-18')] }, now);
    expect(l.banned).toBe(false);
    expect(l.summary).toBe('Legal in Standard Constructed · Banned in 2v2 Constructed');
    expect(legalityOf({ bans: [] }, now).summary).toBe('Legal');
  });

  it('marks every printing of a banned card, including alternate art', () => {
    const banned = [ban('standard', '2026-03-31')];
    const list = prep([
      { ...makeCard({ name: 'Draven - Vanquisher', number: 20 }), bans: banned },
      { ...makeCard({ name: 'Draven - Vanquisher', number: 20, meta: { alternate_art: true } }), bans: banned },
    ]);
    expect(list.map((c) => c._n.banned)).toEqual([true, true]);
  });
});
