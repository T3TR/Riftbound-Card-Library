// Tournament rules (plain JS, unit-tested in tournaments.test.js): country flags, legend
// matching, the search and time filters, and decklist parsing.

import { printingKey } from '../filters/normalize.js';

// --- countries and flags ------------------------------------------------------------------------

// The flags in public/flags (country-flag-icons, 3x2), by ISO 3166-1 alpha-2 code
const FLAGGED = new Set(
  'AC AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET EU FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU IC ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TA TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW GB-ENG GB-SCT GB-WLS GB-NIR'.split(' '),
);
const plain = (s) => String(s ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}]+/gu, ' ').trim();
// TopDeck's addresses often name the country in its own language ("Espanya", "Suomi", "България")
const LOCALES = ['en', 'es', 'ca', 'eu', 'gl', 'fr', 'de', 'it', 'pt', 'nl', 'sv', 'fi', 'da', 'nb', 'is', 'pl', 'cs', 'sk', 'hu', 'ro', 'bg', 'el', 'ru', 'uk', 'hr', 'sr', 'sl', 'lt', 'lv', 'et', 'tr', 'ja', 'ko', 'zh', 'th', 'vi', 'id', 'ms', 'tl'];
const ALIASES = {
  usa: 'US', 'united states of america': 'US', us: 'US', america: 'US',
  uk: 'GB', 'great britain': 'GB', england: 'GB-ENG', scotland: 'GB-SCT', wales: 'GB-WLS', 'northern ireland': 'GB-NIR',
  korea: 'KR', 'republic of korea': 'KR', 'south korea': 'KR', russia: 'RU', 'russian federation': 'RU',
  'czech republic': 'CZ', turkey: 'TR', turkiye: 'TR', vietnam: 'VN', 'viet nam': 'VN', taiwan: 'TW', 'hong kong': 'HK',
  macau: 'MO', macao: 'MO', holland: 'NL', 'the netherlands': 'NL', 'ivory coast': 'CI', 'uae': 'AE',
};
let byName = null;
function countryIndex() {
  if (byName) return byName;
  byName = new Map(Object.entries(ALIASES));
  try {
    for (const locale of LOCALES) {
      const names = new Intl.DisplayNames([locale], { type: 'region' });
      for (const code of FLAGGED) {
        const n = code.includes('-') ? null : names.of(code);
        if (n && n !== code && !byName.has(plain(n))) byName.set(plain(n), code);
      }
    }
  } catch {
    // no Intl.DisplayNames: aliases only
  }
  return byName;
}

/** TopDeck's country name -> ISO code with a flag ("Germany" -> "DE"), or null. */
export function countryCode(country) {
  if (!country) return null;
  const raw = String(country).trim();
  if (/^[A-Za-z]{2}$/.test(raw) && FLAGGED.has(raw.toUpperCase())) return raw.toUpperCase();
  const code = countryIndex().get(plain(raw)) ?? null;
  return code && FLAGGED.has(code) ? code : null;
}

/** Other names for a tournament's country, for search: "Espanya" also finds "spain", "United States" also "usa". */
function countryWords(country) {
  const code = countryCode(country);
  if (!code) return [];
  const words = Object.entries(ALIASES).filter(([, c]) => c === code).map(([w]) => w);
  try {
    words.push(new Intl.DisplayNames(['en'], { type: 'region' }).of(code.slice(0, 2)));
  } catch {
    // no Intl.DisplayNames
  }
  return words;
}

export const flagUrl = (code) => (code ? `/flags/${code}.svg` : null);

// --- legends --------------------------------------------------------------------------------------

/** Our legend cards (base printings) by name key, for matching TopDeck's leader names. */
export function legendIndex(cards) {
  const index = new Map();
  for (const c of cards) if (c._n.type === 'Legend' && c._n.isBase) index.set(c._n.printingKey, c);
  return index;
}

/**
 * A TopDeck leader ("Jinx, Loose Cannon"; two as "A / B") -> [{ name, card }]: our
 * legend card when the name matches (its domains, its image), else just the name.
 */
export function leaderInfo(leader, index) {
  if (!leader) return [];
  return String(leader)
    .split(' / ')
    .map((name) => ({ name: name.trim(), card: index.get(printingKey(name)) ?? null }));
}

/** "8-1-1": wins, losses, draws. */
/** "W-L-D", or "—" when the record isn't known (sources that give wins only). */
export const recordKnown = (s) => s?.recordKnown !== false && s?.wins != null;
export const record = (s) => (recordKnown(s) ? `${s.wins ?? 0}-${s.losses ?? 0}-${s.draws ?? 0}` : '—');

/** "1st", "2nd", "3rd", "4th"... */
/** A place's colour tier in the standings: diamond (1st), gold (2nd-8th), silver (9th-16th), bronze (17th-32nd), else null. */
export function placeTier(standing) {
  if (!(standing >= 1)) return null;
  if (standing === 1) return 'diamond';
  if (standing <= 8) return 'gold';
  if (standing <= 16) return 'silver';
  if (standing <= 32) return 'bronze';
  return null;
}

/**
 * The buttons under an open tournament's standings, for how many places show (`depth`: 8, 32
 * or Infinity): Show top 32 when there are more than 8 players, then Show all when there are
 * more than 32, and Show top 8 to go back.
 */
export function depthButtons(players, depth) {
  const out = [];
  if (depth < 32 && players > 8) out.push({ depth: 32, label: 'Show top 32' });
  if (depth !== Infinity && players > 32) out.push({ depth: Infinity, label: `Show all (${players})` });
  if (depth > 8 && players > 8) out.push({ depth: 8, label: 'Show top 8' });
  return out;
}

export function ordinal(n) {
  const v = n % 100;
  return `${n}${v >= 11 && v <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

// --- search and time ---------------------------------------------------------------------------------

export const RANGES = [
  { value: '1m', label: '1 month', days: 31 },
  { value: '6m', label: '6 months', days: 183 },
  { value: 'all', label: 'All time', days: null },
];
export const DEFAULT_RANGE = '1m';
/** A known range, else the default (old links with "2w" open at 1 month). */
export const rangeOf = (value) => (RANGES.some((r) => r.value === value) ? value : DEFAULT_RANGE);
/** The earliest end date (unix seconds) a range includes. */
export function sinceOf(range, nowSec = Date.now() / 1000) {
  const days = RANGES.find((r) => r.value === rangeOf(range))?.days ?? null;
  return days === null ? -Infinity : nowSec - days * 86400;
}
export const endOf = (t) => t.endDate ?? t.startDate ?? 0;

/**
 * Tournaments within the time range (by end date, else start date) that match the
 * search: a legend in the top 8, or the place (country, state, city), or the name.
 */
/**
 * Whether any of the tournament's top 8 (or its top cut, when that's smaller)
 * published a decklist: text, structured, or just a link.
 */
export const topCutOf = (t) => (t.topCut > 0 ? Math.min(t.topCut, 8) : 8);
export function hasDecklists(t) {
  return (t.top ?? []).slice(0, topCutOf(t)).some((s) => s.hasDeck);
}

export function filterTournaments(list, { query = '', range = DEFAULT_RANGE, withoutDecks = false } = {}, nowSec = Date.now() / 1000) {
  const since = sinceOf(range, nowSec);
  const q = plain(query);
  return list.filter((t) => {
    if (endOf(t) < since) return false;
    if (!withoutDecks && !hasDecklists(t)) return false;
    if (!q) return true;
    const hay = [t.name, t.country, ...countryWords(t.country), t.state, t.city, ...t.top.map((s) => s.leader)].map(plain).join(' | ');
    return q.split(' ').every((word) => hay.includes(word));
  });
}

/**
 * An open tournament's standings for a search: when the search names a legend (its words are
 * in some shown player's legend), only that legend's players, in their real places; otherwise
 * (a place or tournament name, or no search) every row. Words no shown legend has (a city, a
 * tournament name) are left out of the legend match, so "budapest ornn" still means Ornn.
 * -> { rows, filtered, label } (label: the legend's name before its comma when every row has
 * the same legend, e.g. "Ornn", else the search's legend words).
 */
export function standingsForSearch(standings, query) {
  const words = plain(query).split(' ').filter(Boolean);
  const all = { rows: standings, filtered: false, label: '' };
  if (!words.length || !standings.length) return all;
  const leaders = standings.map((s) => plain(s.leader));
  const legendWords = words.filter((w) => leaders.some((l) => l.includes(w)));
  if (!legendWords.length) return all;
  const rows = standings.filter((s, i) => legendWords.every((w) => leaders[i].includes(w)));
  if (!rows.length) return all; // the words are spread over different legends: no one legend to show
  const names = new Set(rows.map((s) => String(s.leader).split(',')[0].trim()));
  return { rows, filtered: true, label: names.size === 1 ? [...names][0] : legendWords.join(' ') };
}

// --- decklists ----------------------------------------------------------------------------------------

export const DECK_SECTIONS = [
  { id: 'legend', label: 'Legend', test: /legend/i },
  { id: 'champion', label: 'Champion', test: /champ/i },
  { id: 'battlefields', label: 'Battlefields', test: /battle/i },
  { id: 'runes', label: 'Runes', test: /rune/i },
  { id: 'sideboard', label: 'Sideboard', test: /side/i },
  { id: 'main', label: 'Main deck', test: /main|deck|^cards?$/i },
];
const sectionOf = (label) => DECK_SECTIONS.find((s) => s.test.test(label)) ?? { id: 'other', label };

const countOf = (v) => (typeof v === 'number' ? v : Number(v?.count ?? v?.quantity ?? v?.qty ?? 1)) || 1;

/** Our base printings (no tokens) by name key, for matching decklist card names. */
export function cardIndex(cards) {
  const index = new Map();
  const put = (key, c) => key && !index.has(key) && index.set(key, c);
  for (const c of cards) if (c._n.isBase && c._n.supertype !== 'Token') put(c._n.printingKey, c);
  // Signature spells are "Icathian Rain - Kai'Sa" in our data and "Icathian Rain" on TopDeck
  // (the card payload has no subtitle field, so the champion is whatever follows the last " - ")
  for (const c of cards) {
    const cut = c.name.lastIndexOf(' - ');
    if (c._n.isBase && c._n.supertype === 'Signature' && cut > 0) put(printingKey(c.name.slice(0, cut)), c);
  }
  return index;
}

/**
 * A published deck -> { url } for a decklist that's a link, or { sections: [{ id,
 * label, rows: [{ qty, name, card }] }] } in deck order (Legend, Champion,
 * Battlefields, Runes, Main deck, Sideboard, then anything else), or null.
 * Uses the structured deckObj when there is one, else the text (~~Section~~ headers,
 * "3 Card Name" lines).
 */
export function parseDeck({ decklist, deckObj } = {}, index = new Map()) {
  const add = (sections, label, name, qty) => {
    const s = sectionOf(label);
    const key = s.id === 'other' ? `other:${label}` : s.id;
    if (!sections.has(key)) sections.set(key, { id: s.id, label: s.label, rows: [] });
    const clean = String(name).trim();
    if (clean) sections.get(key).rows.push({ qty, name: clean, card: index.get(printingKey(clean)) ?? null });
  };
  const sections = new Map();
  let source = null; // deckObj.metadata.importedFrom: where the player built it (e.g. Piltover Archive)
  if (deckObj && typeof deckObj === 'object' && Object.keys(deckObj).length) {
    for (const [label, cards] of Object.entries(deckObj)) {
      if (label === 'metadata') {
        if (/^https?:\/\//.test(cards?.importedFrom ?? '')) source = cards.importedFrom;
        continue;
      }
      if (cards && typeof cards === 'object') for (const [name, v] of Object.entries(cards)) add(sections, label, name, countOf(v));
    }
  }
  if (!sections.size && typeof decklist === 'string' && decklist.trim()) {
    const text = decklist.trim();
    if (/^https?:\/\/\S+$/.test(text)) return { url: text };
    let label = 'Main deck';
    // TopDeck's text lists can come with literal "\n" and "\'" escapes
    for (const raw of text.replace(/\\'/g, "'").split(/\r?\n|\\n/)) {
      const line = raw.trim();
      if (!line) continue;
      const head = line.match(/^~~\s*(.+?)\s*~~$/) ?? line.match(/^#+\s*(.+)$/) ?? line.match(/^([A-Za-z][A-Za-z ]+):$/);
      if (head) {
        label = head[1];
        continue;
      }
      const m = line.match(/^(\d+)\s*x?\s+(.+)$/i);
      add(sections, label, m ? m[2] : line, m ? Number(m[1]) : 1);
    }
  }
  if (!sections.size) return null;
  const order = (s) => (s.id === 'other' ? DECK_SECTIONS.length : DECK_SECTIONS.findIndex((d) => d.id === s.id));
  const list = [...sections.values()].sort((a, b) => order(a) - order(b));
  // Deck order on screen: Legend, Champion, Battlefields, Runes, Main deck, Sideboard
  const SCREEN = ['legend', 'champion', 'battlefields', 'runes', 'main', 'sideboard'];
  list.sort((a, b) => (SCREEN.indexOf(a.id) === -1 ? 99 : SCREEN.indexOf(a.id)) - (SCREEN.indexOf(b.id) === -1 ? 99 : SCREEN.indexOf(b.id)));
  return source ? { sections: list, source } : { sections: list };
}

/** Plain text for copying, like the deck builder's list. */
export const deckText = (deck) =>
  (deck?.sections ?? []).map((s) => `${s.label}:\n${s.rows.map((r) => `${r.qty} ${r.card?.name ?? r.name}`).join('\n')}`).join('\n\n');

// --- adding a tournament deck to our Library ------------------------------------------------------

/** "Riven, The Exile 9-0-2": the legend as shown on the page and the player's record. */
export const tournamentDeckName = (standing) => (recordKnown(standing) ? `${standing.leader ?? 'Tournament deck'} ${record(standing)}` : standing.leader ?? 'Tournament deck');

/** The name, or "name (2)", "name (3)"... when a deck already has it. */
export function uniqueName(name, taken) {
  const names = new Set([...taken].map((n) => String(n).toLowerCase()));
  if (!names.has(name.toLowerCase())) return name;
  for (let i = 2; ; i++) if (!names.has(`${name} (${i})`.toLowerCase())) return `${name} (${i})`;
}

/**
 * A parsed tournament deck (parseDeck) -> our deck's slots ({ legend, champion,
 * battlefields, runes, main, sideboard }, printing ids; copies repeat the id), plus
 * the names that matched none of our cards and so couldn't be added. A second legend
 * or champion copy goes to the main deck, and so does anything from a section we
 * don't have.
 */
export function toLibraryDeck(deck, leaderCard = null) {
  const out = { legend: null, champion: null, battlefields: [], runes: [], main: [], sideboard: [] };
  const missing = [];
  for (const section of deck?.sections ?? []) {
    for (const row of section.rows) {
      if (!row.card) {
        missing.push(`${row.qty} ${row.name}`);
        continue;
      }
      let qty = row.qty;
      const id = row.card.id;
      if (section.id === 'legend' && !out.legend) {
        out.legend = id;
        qty--;
      } else if (section.id === 'champion' && !out.champion) {
        out.champion = id;
        qty--;
      }
      const slot = { battlefields: 'battlefields', runes: 'runes', sideboard: 'sideboard' }[section.id] ?? 'main';
      for (let i = 0; i < qty; i++) out[slot].push(id);
    }
  }
  if (!out.legend && leaderCard) out.legend = leaderCard.id;
  return { deck: out, missing };
}

/**
 * The decklist popup's layout: Legend, Champion, Battlefields and Runes side by side
 * in the top row (in that order), then the main deck, the sideboard and anything else
 * each on a row of its own.
 */
export const TOP_ROW = ['legend', 'champion', 'battlefields', 'runes'];
export function deckLayout(deck) {
  const sections = deck?.sections ?? [];
  return {
    top: TOP_ROW.map((id) => sections.find((s) => s.id === id)).filter(Boolean),
    rows: sections.filter((s) => !TOP_ROW.includes(s.id)),
  };
}
