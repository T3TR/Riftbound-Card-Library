// The deck page's Owned / Missing tab (DeckOwnedMissing.vue): the deck matched against the
// collection, section by section (unit-tested in owned.test.js). Read-only.
//
// A deck row (one printing, its copies) takes owned copies of the same card, the deck's own
// printing first, then any other printing (or finish) of it. Sections take copies top to bottom
// (legend, champion, battlefields, runes, mainboard, sideboard), so a card in both the mainboard
// and the sideboard has the mainboard served first. What's left is missing, in the deck's printing.
import { idsOf } from '../library/deck.js';
import { finishFor, priceOf } from '../library/collection.js';
import { badgeCodes } from '../filters/printings.js';
import { listName } from '../library/deck.js';

export const OWNED_SECTIONS = [
  { id: 'legend', label: 'Legend' },
  { id: 'champion', label: 'Champion' },
  { id: 'battlefields', label: 'Battlefields' },
  { id: 'runes', label: 'Runes' },
  { id: 'main', label: 'Mainboard' },
  { id: 'sideboard', label: 'Sideboard' },
];

const round = (v) => Math.round(v * 100) / 100;

/** "REG" / "FOIL" for a base printing (by finish), else its printing codes ("ALT", "OVN", "SIG"…). */
export function versionLabel(card, foil) {
  const codes = card ? badgeCodes(card) : [];
  return codes.length ? codes.join(' ') : foil ? 'FOIL' : 'REG';
}

/** One line: `qty` copies of a printing in one finish, priced per copy on each market (null: no price). */
function line(card, id, foil, qty) {
  const usd = priceOf(card, 'usd', foil);
  const eur = priceOf(card, 'eur', foil);
  return {
    id,
    card,
    foil,
    qty,
    version: versionLabel(card, foil),
    code: card?.public_code ?? id,
    usd: usd === null ? null : round(usd * qty),
    eur: eur === null ? null : round(eur * qty),
  };
}

/** A section's rows in the deck's order (runes: most copies first, as the Edit tab shows them). */
function deckRows(deck, section, lookup) {
  const ids = idsOf(deck, section);
  const rows = [...new Set(ids)].map((id) => ({ id, card: lookup.get(id) ?? null, need: ids.filter((x) => x === id).length }));
  if (section === 'runes') rows.sort((a, b) => b.need - a.need || (a.card?.name ?? '').localeCompare(b.card?.name ?? ''));
  return rows;
}

function totals(sections) {
  let usd = 0;
  let eur = 0;
  let count = 0;
  let need = 0;
  for (const s of sections) for (const r of s.rows) need += r.need;
  for (const s of sections) for (const r of s.rows) for (const l of r.lines) {
    count += l.qty;
    if (l.usd !== null) usd += l.usd;
    if (l.eur !== null) eur += l.eur;
  }
  return { count, need, usd: round(usd), eur: round(eur) };
}

/**
 * @param collection { entries: [{ id, qty, foil }] }
 * @returns {{ owned: { sections, totals }, missing: { sections, totals } }}
 *   owned rows: { id, name, need, have, status: 'all' | 'some' | 'none', lines } (a line per
 *   version used; none owned: one line of 0 in the deck's printing, unpriced);
 *   missing rows: { id, name, need: missing copies, lines: [one line in the deck's printing] }.
 *   Sections without rows are left out.
 */
export function ownedMissing(deck, collection, lookup) {
  // what's left to use: copies by card, per printing and finish
  const pool = new Map(); // printingKey -> [{ id, foil, qty }]
  for (const e of collection?.entries ?? []) {
    const card = lookup.get(e.id);
    if (!card || !(e.qty > 0)) continue;
    const key = card._n.printingKey;
    const list = pool.get(key) ?? [];
    const same = list.find((p) => p.id === e.id && p.foil === Boolean(e.foil));
    if (same) same.qty += e.qty;
    else list.push({ id: e.id, foil: Boolean(e.foil), qty: e.qty });
    pool.set(key, list);
  }
  const owned = [];
  const missing = [];
  for (const s of OWNED_SECTIONS) {
    const ownedRows = [];
    const missingRows = [];
    for (const { id, card, need } of deckRows(deck, s.id, lookup)) {
      const name = card?.name ?? `Unknown card (${id})`;
      const copies = card ? pool.get(card._n.printingKey) ?? [] : [];
      // the deck's printing first (regular before foil), then the others in collection order
      const order = [...copies].sort((a, b) => (b.id === id) - (a.id === id) || a.foil - b.foil);
      const lines = [];
      let have = 0;
      for (const p of order) {
        if (have >= need) break;
        const take = Math.min(p.qty, need - have);
        if (!take) continue;
        p.qty -= take;
        have += take;
        lines.push(line(lookup.get(p.id), p.id, p.foil, take));
      }
      const status = have >= need ? 'all' : have ? 'some' : 'none';
      if (!lines.length) lines.push({ ...line(card, id, finishFor(card), 0), usd: null, eur: null });
      ownedRows.push({ id, name, need, have, status, lines });
      if (have < need) missingRows.push({ id, name, need: need - have, lines: [line(card, id, card ? finishFor(card) : false, need - have)] });
    }
    if (ownedRows.length) owned.push({ id: s.id, label: s.label, rows: ownedRows });
    if (missingRows.length) missing.push({ id: s.id, label: s.label, rows: missingRows });
  }
  return { owned: { sections: owned, totals: totals(owned) }, missing: { sections: missing, totals: totals(missing) } };
}

/**
 * Plain text for Copy list: "2 Bolt\n1 Jinx, Rebel (ALT)", no title or headings; the same
 * printing across sections and finishes counted once, in the order shown.
 */
export function linesText(sections) {
  const counts = new Map();
  for (const s of sections) for (const r of s.rows) for (const l of r.lines) {
    if (!l.qty) continue;
    const name = l.card ? listName(l.card) : r.name;
    counts.set(name, (counts.get(name) ?? 0) + l.qty);
  }
  return [...counts].map(([name, qty]) => `${qty} ${name}`).join('\n');
}
