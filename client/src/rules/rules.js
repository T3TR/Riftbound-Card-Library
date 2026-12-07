// The Core Rules page's logic (plain JS, tested in rules.test.js).
//
// The server sends the rules as an ordered list (see server/src/sources/rules.js):
//   { id: "103.2.b.1", depth: 3, kind: "section" | "topic" | "rule", title?, p: [{ ex?, r: [[text, style?]] }] }
//
// buildIndex() groups them the way the page shows them: sections ("100 Game Concepts") hold
// topics ("101 Deck Construction"), which hold base rules ("103"), and each base rule holds all
// of its sub-rules (103.1, 103.2.b.1, ...), shown when it's expanded.
//
// searchRules() takes either a rule number ("144.3.c.1", "rule 144.3", "144.") or words
// ("chosen champion", "\"standard move\""), and says which base rules to show, which of their
// rules match, and which words to highlight.

/** The base rule of an id: "144.3.c.1" -> "144". */
export const baseOf = (id) => String(id).split('.')[0];

/** A paragraph's plain text. */
export const paraText = (p) => p.r.map((run) => run[0]).join('');
/** A rule's plain text (all paragraphs, examples included). */
export const ruleText = (rule) => rule.p.map(paraText).join(' ');

const LABEL_MAX = 60;
/** A short label for a base rule in the index: its heading, or the start of its text. */
export function labelOf(rule) {
  if (rule.title) return rule.title;
  const text = rule.p[0] ? paraText(rule.p[0]) : '';
  if (text.length <= LABEL_MAX) return text.replace(/[.:]$/, '');
  const cut = text.slice(0, LABEL_MAX);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 30 ? cut.lastIndexOf(' ') : LABEL_MAX)}…`;
}

/**
 * Sections > topics > base rules. Headings (sections and topics) are kept as the groups' own
 * rule; a base rule that comes before any topic in its section sits in an untitled topic.
 * Returns { sections: [{ rule, topics: [{ rule?, bases: [{ id, rule, rules: [...all its rules] }] }] }], byId, baseById }.
 */
export function buildIndex(rules) {
  const sections = [];
  const byId = new Map();
  const baseById = new Map();
  let section = null;
  let topic = null;
  let base = null;
  for (const rule of rules ?? []) {
    byId.set(rule.id, rule);
    if (rule.kind === 'section') {
      section = { rule, topics: [] };
      sections.push(section);
      topic = null;
      base = null;
      continue;
    }
    if (!section) {
      section = { rule: null, topics: [] };
      sections.push(section);
    }
    if (rule.kind === 'topic') {
      topic = { rule, bases: [] };
      section.topics.push(topic);
      base = null;
      continue;
    }
    if (!topic) {
      topic = { rule: null, bases: [] };
      section.topics.push(topic);
    }
    const b = baseOf(rule.id);
    if (!base || base.id !== b) {
      base = { id: b, rule, rules: [] };
      topic.bases.push(base);
      baseById.set(b, base);
    }
    base.rules.push(rule);
  }
  return { sections, byId, baseById };
}

const NUMBER_QUERY = /^(?:rule\s*)?(\d{3}(?:\.[0-9a-z]+)*)\.?$/i;
/** The rule number a query asks for ("rule 144.3.c.1." -> "144.3.c.1"), or null for a word search. */
export function numberQuery(query) {
  const m = NUMBER_QUERY.exec(String(query ?? '').trim());
  return m ? m[1].toLowerCase() : null;
}

const fold = (s) => String(s).toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"');
/** The terms of a word search: words, or "quoted phrases". */
export function termsOf(query) {
  const terms = [];
  const re = /"([^"]+)"|(\S+)/g;
  for (const m of fold(query ?? '').matchAll(re)) {
    const t = (m[1] ?? m[2]).trim();
    if (t) terms.push(t);
  }
  return terms;
}

/**
 * What a search shows:
 *   { mode: 'all' }                                                   no query
 *   { mode: 'number', target, exact, bases: Set, matches: Set, context: Set }  a rule number (and the rules under it)
 *   { mode: 'words', terms, bases: Set, matches: Set }                rules containing every term
 * `bases` are the base rules to show (expanded), `matches` the rule ids that matched. A number
 * that isn't a rule falls back to its nearest existing parent ("144.3.c.9" -> "144.3.c"); `context`
 * holds the rules above the target, shown with it.
 */
export function searchRules(index, query) {
  const q = String(query ?? '').trim();
  if (!q) return { mode: 'all' };
  const num = numberQuery(q);
  if (num) {
    let target = num;
    while (target && !index.byId.has(target)) target = target.includes('.') ? target.slice(0, target.lastIndexOf('.')) : '';
    if (target) {
      const matches = new Set();
      const kind = index.byId.get(target).kind;
      if (kind === 'rule') {
        for (const r of index.baseById.get(baseOf(target))?.rules ?? []) if (r.id === target || r.id.startsWith(`${target}.`)) matches.add(r.id);
      } else {
        // A section or topic number: everything under that heading
        for (const s of index.sections) {
          for (const t of s.topics) {
            if (s.rule?.id !== target && t.rule?.id !== target) continue;
            for (const b of t.bases) for (const r of b.rules) matches.add(r.id);
          }
        }
      }
      // The rules above the target (144 and 144.3 for 144.3.c), shown with it for context
      const context = new Set();
      for (let id = target; id.includes('.'); ) {
        id = id.slice(0, id.lastIndexOf('.'));
        if (index.byId.get(id)?.kind === 'rule') context.add(id);
      }
      return { mode: 'number', target, exact: target === num, bases: new Set([...matches].map(baseOf)), matches, context };
    }
  }
  const terms = termsOf(q);
  const matches = new Set();
  for (const s of index.sections) {
    for (const t of s.topics) {
      for (const b of t.bases) {
        for (const r of b.rules) {
          const text = fold(`${r.id} ${ruleText(r)}`);
          if (terms.every((term) => text.includes(term))) matches.add(r.id);
        }
      }
    }
  }
  return { mode: 'words', terms, bases: new Set([...matches].map(baseOf)), matches };
}

const REF = /\b(rules?\s+)(\d{3}(?:\.[0-9a-z]+)*)/gi;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A paragraph's runs as segments to render: { t, s (style), mark?, ref? }. `ref` is a rule
 * number mentioned in the text ("rule 318."); `mark` is a search term. Matching ignores case and
 * curly quotes.
 */
export function segmentsOf(runs, terms = []) {
  const marks = terms.length ? new RegExp(terms.map((t) => escapeRe(t).replace(/'/g, "['’‘]").replace(/"/g, '["“”]')).join('|'), 'gi') : null;
  const out = [];
  for (const [text, style = ''] of runs) {
    // Split by rule references first, then by search terms
    let last = 0;
    const pieces = [];
    for (const m of text.matchAll(REF)) {
      const start = m.index + m[1].length;
      const id = m[2].replace(/\.$/, '');
      if (start > last) pieces.push({ t: text.slice(last, start) });
      pieces.push({ t: id, ref: id.toLowerCase() });
      last = start + id.length;
    }
    if (last < text.length) pieces.push({ t: text.slice(last) });
    for (const piece of pieces) {
      if (!marks) {
        out.push({ ...piece, s: style });
        continue;
      }
      let at = 0;
      for (const m of piece.t.matchAll(marks)) {
        if (!m[0]) continue;
        if (m.index > at) out.push({ ...piece, t: piece.t.slice(at, m.index), s: style });
        out.push({ ...piece, t: m[0], s: style, mark: true });
        at = m.index + m[0].length;
      }
      if (at < piece.t.length) out.push({ ...piece, t: piece.t.slice(at), s: style });
    }
  }
  return out;
}

/** "October 9, 2026" -> "October 9, 2026"; an ISO date -> a readable one; else as given. */
export function formatDate(value) {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
    const d = new Date(`${value.slice(0, 10)}T00:00:00`);
    if (!Number.isNaN(d.getTime())) return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  }
  return value;
}

/**
 * Where to keep the reader when everything opens or closes (Expand all / Collapse all), from the
 * section and topic titles' tops (in page order, relative to the window) and where the sticky
 * page bar ends: the topmost title on screen stays where it is; with none on screen, the
 * section or topic being read (the last title above) moves to just under the bar. Returns
 * { id, top } (keep title `id` at `top`), or null to leave the scroll alone.
 */
export function pickAnchor(titles, barBottom, viewHeight) {
  const onScreen = titles.find((t) => t.top >= barBottom && t.top < viewHeight);
  if (onScreen) return { id: onScreen.id, top: onScreen.top };
  const above = titles.filter((t) => t.top < barBottom).pop();
  return above ? { id: above.id, top: barBottom } : null;
}
