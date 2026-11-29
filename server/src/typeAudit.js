// Checking every card's type, supertype and tags (as the app shows them, corrections applied)
// against the other sources there are: the type Riot's own image description gives ("Riftbound
// Spell: Rally for War. ..."), OpenRift's catalog and Riftcodex (older sets only). Riot's
// Radiance feed swaps some cards' types (a Fury spell listed as Gear), and gives many no tags.
// Pure functions, unit-tested; npm run audit:types (audit-types.js) fetches and prints.

/** "spell" -> "Spell". */
const title = (s) => (s ? String(s).charAt(0).toUpperCase() + String(s).slice(1).toLowerCase() : s);
/** Tags compared without curly apostrophes or case: "Kai’Sa" is "Kai'Sa". */
export const tagKey = (t) => String(t).replace(/[’‘]/g, "'").trim().toLowerCase();
const sameTags = (a = [], b = []) => {
  const x = [...new Set(a.map(tagKey))].sort();
  const y = [...new Set(b.map(tagKey))].sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

/** The card type(s) Riot's image description names ("Riftbound Unit, Gear: ..." -> ['Unit', 'Gear']), or null. */
export function altTypes(alt) {
  const m = String(alt ?? '').match(/^Riftbound ([A-Za-z ,]+):/);
  if (!m) return null;
  const types = m[1].split(',').map((s) => title(s.trim())).filter((s) => s && s !== 'None');
  return types.length ? types : null;
}

/** The printing code without the set size: "RAD-007/167" -> "RAD-007". */
export const codeOf = (c) => {
  const code = c.public_code ?? c.publicCode ?? c.shortCode;
  if (code) return String(code).split('/')[0].toUpperCase();
  // Riftcodex: riftbound_id "ogn-235-298"
  const m = String(c.riftbound_id ?? '').match(/^([a-z0-9]+)-([a-z0-9*]+)-/i);
  return m ? `${m[1]}-${m[2]}`.toUpperCase() : '';
};

/**
 * OpenRift's catalog by printing code: Map(code -> { types, superTypes, tags }), every type title
 * cased. `catalog` is GET /api/v1/catalog (cards and printings as objects or arrays).
 */
export function openriftByCode(catalog) {
  const cards = catalog?.cards ?? {};
  const byId = new Map(Array.isArray(cards) ? cards.map((c) => [c.id, c]) : Object.entries(cards));
  const out = new Map();
  for (const p of Array.isArray(catalog?.printings) ? catalog.printings : Object.values(catalog?.printings ?? {})) {
    const card = byId.get(p.cardId);
    const code = codeOf(p);
    if (!card || !code || out.has(code)) continue;
    out.set(code, { types: (card.types ?? []).map(title), superTypes: (card.superTypes ?? []).map(title), tags: card.tags ?? [] });
  }
  return out;
}

/** Riftcodex's cards by printing code: Map(code -> { type, supertype, tags }). */
export function riftcodexByCode(cards) {
  const out = new Map();
  for (const c of cards ?? []) {
    const code = codeOf(c);
    if (code && !out.has(code)) out.set(code, { type: c.classification?.type ?? null, supertype: c.classification?.supertype ?? null, tags: c.tags ?? [] });
  }
  return out;
}

const isToken = (c) => /-T\d+/i.test(codeOf(c)) || /token/i.test(c.classification?.type ?? '');

/**
 * Every disagreement: [{ code, name, set, field, ours, sources: { riot?, openrift?, riftcodex? },
 * fix }] where field is 'type', 'supertype' or 'tags'. `fix` is the value two sources agree on
 * against ours (types), or OpenRift's tags when ours has none (tags), else null (to look at).
 * Cards with two types (Riot and OpenRift both say "Unit, Gear") and tokens are left out: the app
 * keeps one type per card.
 */
export function auditTypes(cards, { openrift = new Map(), riftcodex = new Map() } = {}) {
  const out = [];
  for (const c of cards) {
    if (isToken(c) || c.metadata?.promo) continue; // promos copy their card's classification
    const code = codeOf(c);
    const cls = c.classification ?? {};
    const base = { code, name: c.name, set: c.set?.set_id ?? code.split('-')[0] };
    const alt = altTypes(c.media?.accessibility_text ?? c.image?.alt);
    const or = openrift.get(code);
    const rc = riftcodex.get(code);
    // Type
    const votes = { riot: alt?.length === 1 ? alt[0] : null, openrift: or?.types?.length === 1 ? or.types[0] : null, riftcodex: rc?.type ?? null };
    const multi = (alt?.length ?? 0) > 1 || (or?.types?.length ?? 0) > 1;
    if (!multi) {
      const others = Object.values(votes).filter(Boolean);
      if (others.some((t) => t !== cls.type)) {
        const counts = new Map();
        for (const t of others) counts.set(t, (counts.get(t) ?? 0) + 1);
        const [best, n] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [];
        const fix = n >= 2 && best !== cls.type ? best : null;
        // Another source agreeing with ours and no fix: one source's quirk, not listed
        if (fix || !others.includes(cls.type)) out.push({ ...base, field: 'type', ours: cls.type ?? null, sources: votes, fix });
      }
    }
    // Supertype (Champion, Signature, Token): OpenRift and Riftcodex
    if (or || rc) {
      const orSuper = or ? or.superTypes.join(' ') || null : undefined;
      const rcSuper = rc ? rc.supertype ?? null : undefined;
      const theirs = [orSuper, rcSuper].filter((x) => x !== undefined);
      if (theirs.some((s) => (s ?? null) !== (cls.supertype ?? null))) {
        const agree = theirs.length === 2 && theirs[0] === theirs[1];
        if (agree || !theirs.some((x) => (x ?? null) === (cls.supertype ?? null))) out.push({ ...base, field: 'supertype', ours: cls.supertype ?? null, sources: { openrift: orSuper, riftcodex: rcSuper }, fix: agree ? theirs[0] : null });
      }
    }
    // Tags: where OpenRift and Riftcodex agree against ours, theirs; OpenRift's fill in a card that
    // has none (Riftcodex has no Radiance); other differences are listed to look at
    if (or && !sameTags(c.tags ?? [], or.tags)) {
      const clean = (tags) => tags.map((t) => t.replace(/[’‘]/g, "'"));
      const agreed = rc && sameTags(rc.tags, or.tags);
      const rcAgreesWithOurs = rc && sameTags(rc.tags, c.tags ?? []);
      const fix = agreed || (!(c.tags ?? []).length && or.tags.length && !rcAgreesWithOurs) ? clean(or.tags) : null;
      // Riftcodex agreeing with ours (OpenRift adds regions Riot doesn't give champions): not listed
      if (fix || !(rc && sameTags(rc.tags, c.tags ?? []))) out.push({ ...base, field: 'tags', ours: c.tags ?? [], sources: { openrift: or.tags, ...(rc ? { riftcodex: rc.tags } : {}) }, fix });
    }
  }
  return out;
}

/**
 * Add the fixes to a corrections file's entries (shared/card-corrections.json), by name and set:
 * a new entry, or the field added to the card's existing one. `riot` records what Riot said.
 * Returns the number of entries added or changed.
 */
export function addFixes(corrections, findings) {
  const entries = (corrections.cards ??= []);
  const key = (set, name) => `${set}#${String(name).toLowerCase()}`;
  const byKey = new Map(entries.map((e) => [key(e.set, e.name), e]));
  let changed = 0;
  for (const f of findings) {
    if (!f.fix) continue;
    const field = f.field;
    let e = byKey.get(key(f.set, f.name));
    if (!e) {
      e = { set: f.set, name: f.name, riot: {} };
      entries.push(e);
      byKey.set(key(f.set, f.name), e);
    }
    if (JSON.stringify(e[field]) === JSON.stringify(f.fix)) continue;
    e.riot ??= {};
    if (!(field in e.riot)) e.riot[field] = f.ours;
    e[field] = f.fix;
    changed++;
  }
  return changed;
}
