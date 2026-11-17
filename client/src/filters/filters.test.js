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
import printings, { groupPrintings } from './printings.js';
import { sortCards } from '../sorting.js';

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

  it('includes: every selected domain, others allowed', () => {
    expect(run(['Fury'], 'includes')).toEqual(['Jinx - Loose Cannon', 'Jinx - Demolitionist']);
    expect(run(['Fury', 'Chaos'], 'includes')).toEqual(['Jinx - Loose Cannon']);
  });
  it('exactly: only the selected domains', () => {
    expect(run(['Fury'], 'exact')).toEqual(['Jinx - Demolitionist']);
    expect(run(['Chaos', 'Fury'], 'exact')).toEqual(['Jinx - Loose Cannon']);
  });
  it('defaults to includes, with only includes and exactly offered', () => {
    expect(domain.defaultValue().mode).toBe('includes');
    expect(domain.modes.map((m) => m.label)).toEqual(['Includes', 'Exactly']);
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
  it('any of', () =>
    expect(names(cards.filter((c) => keywords.test(c, { values: ['Assault'], mode: 'any' })))).toEqual(['Jinx - Demolitionist', 'Shielded']));
  it('all of, case-insensitive', () =>
    expect(names(cards.filter((c) => keywords.test(c, { values: ['assault', 'ACCELERATE'], mode: 'all' })))).toEqual(['Jinx - Demolitionist']));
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

  it('always groups to one tile per card, using the base printing', () => {
    for (const v of [values(), withShown(allShown)]) {
      const grouped = applyFilters(cards, v);
      expect(names(grouped).sort()).toEqual(['Jinx - Demolitionist', 'Jinx - Loose Cannon', 'Jinx - Rebel']);
      for (const card of grouped) expect(card._n.isAlt || card._n.isOver || card._n.isSig || card._n.isPromo).toBe(false);
    }
  });

  it('counts only eligible printings in the group size', () => {
    const lc = (v) => applyFilters(cards, v).find((c) => c.name === 'Jinx - Loose Cannon')._n.groupSize;
    expect(lc(values())).toBe(1);
    expect(lc(withShown({ showPromo: true }))).toBe(2); // OGN + OPP
    expect(lc(withShown(allShown))).toBe(4);
    expect(groupPrintings(cards).find((c) => c.name === 'Jinx - Loose Cannon')._n.printingCount).toBe(4); // all printings
  });

  it('uses a variant printing when it is the only eligible match', () => {
    const showcase = { rarity: { values: ['Showcase'], mode: 'any' } };
    expect(applyFilters(cards, values(showcase))).toHaveLength(0);
    expect(names(applyFilters(cards, { ...withShown({ showAlt: true }), ...showcase }))).toEqual(['Jinx - Rebel (Alternate Art)']);
  });

  it('offers only the Show options in its dropdown', () => {
    expect(printings.toggles.map((t) => t.value)).toEqual(['showAlt', 'showOver', 'showSig', 'showPromo']);
    expect(valuesFromQuery(new URLSearchParams('group=1')).printings).toEqual(printings.defaultValue());
  });
});

// --- registry -----------------------------------------------------------------------

describe('registry', () => {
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
    expect(valuesToQuery(values({ domain: { values: ['Fury'], mode: 'includes' } })).toString()).toBe('domain=Fury');
    expect(valuesToQuery(values()).toString()).toBe('');
  });

  it('makes one chip per selected value', () => {
    const chips = activeChips(values({ domain: { values: ['Fury', 'Chaos'], mode: 'includes' } }));
    expect(chips.map((c) => c.label)).toEqual(['Domain: Fury', 'Domain: Chaos']);
    expect(chips[0].value).toEqual({ values: ['Chaos'], mode: 'includes' });
    expect(activeChips(values({ domain: { values: ['Fury'], mode: 'exact' } }))[0].label).toBe('Domain (Exactly): Fury');
    expect(activeChips(values({ printings: { ...printings.defaultValue(), showAlt: true } }))[0].label).toBe('Showing: Alternate art');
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
    expect(jinx.map((c) => c._n.groupSize)).toEqual([1, 1, 1]); // variants not eligible by default
    const all = values({ text: { query: 'jinx', nameOnly: true }, printings: { showAlt: true, showOver: true, showSig: true, showPromo: true } });
    expect(applyFilters(riotCards, all).map((c) => c._n.groupSize)).toEqual([3, 2, 3]);
    const annie = applyFilters(riotCards, values({ text: { query: 'dark child', nameOnly: true } }));
    expect(names(annie)).toEqual(['Annie - Dark Child (Starter)']);
  });

  it('domain, type, supertype, stats, keywords and tags work on the new data', () => {
    const run = (v) => names(applyFilters(riotCards, values(v)));
    expect(run({ domain: { values: ['Fury', 'Chaos'], mode: 'includes' } })).toEqual(['Jinx - Loose Cannon', 'Annie - Dark Child (Starter)']);
    expect(run({ domain: { values: ['Chaos'], mode: 'exact' } })).toEqual(['Jinx - Rebel', 'Boots of Swiftness']);
    expect(run({ type: { values: ['Legend'], mode: 'any' }, text: { query: 'jinx', nameOnly: false } })).toEqual(['Jinx - Loose Cannon']);
    expect(run({ supertype: { values: ['Champion'], mode: 'any' }, energy: { op: 'gte', n: 5 } })).toEqual(['Jinx - Rebel', 'Annie - Fiery']);
    expect(run({ keyword: { values: ['Ganking'], mode: 'any' } })).toEqual(['Boots of Swiftness']); // from recovered Gear effect text
    expect(run({ tag: { values: ['Zaun'], mode: 'any' } })).toEqual(['Jinx - Demolitionist', 'Jinx - Rebel']);
  });

  it('offers only the printing options the data has (no promo sets in Riot data)', () => {
    expect(printings.options({ cards: riotCards }).map((o) => o.value)).toEqual(['showAlt', 'showOver', 'showSig']);
  });
});
