// Riftbound's Core Rules, from the official Rules Hub (https://playriftbound.com/en-us/rules-hub/).
//
// The hub page links the Core Rules PDF with its date: "Core Rules (last updated: October 9,
// 2026)". The rules text itself is only in the PDF (the hub has no HTML copy), so:
//
//   1. refreshCoreRules() reads the hub page (one small request) and finds the PDF link and date.
//   2. If that date differs from the one saved in data/rules/core-rules.json (or there's no
//      saved copy), it downloads the PDF, parses it into rules, and saves the JSON.
//   3. Otherwise nothing is downloaded. If the hub can't be reached, the saved copy stays.
//
// The PDF is laid out as a numbered list: each rule number ("103.2.b.1.") sits at the left
// margin with its text to the right, sections ("100. Game Concepts") in a big font and topics
// ("101. Deck Construction") in a medium one. parseCoreRulesPdf() rebuilds that into an ordered
// list of rules, each with its paragraphs (the rule text, then any "Example:" blocks), keeping
// bold and italic runs.

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../../data');
export const RULES_DIR = path.join(DATA_DIR, 'rules');
export const CORE_RULES_FILE = path.join(RULES_DIR, 'core-rules.json');
export const RULES_HUB_URL = 'https://playriftbound.com/en-us/rules-hub/';
const USER_AGENT = 'Mozilla/5.0 (rbdb personal project)';
const VERSION = 1; // bump when the parsed shape changes: the PDF is parsed again

// --- the hub page ------------------------------------------------------------------------------

const decode = (s) =>
  String(s)
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&rsquo;/g, '’')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * The Core Rules link on the hub page: { url, lastUpdated } ("October 9, 2026"), or null.
 * The link is an <a> whose text is "Core Rules" pointing at a PDF, followed by
 * "(last updated: <date>)".
 */
export function findCoreRulesLink(html) {
  const re = /<a\b[^>]*href="([^"]+\.pdf[^"]*)"[^>]*>([\s\S]*?)<\/a>([\s\S]{0,300})/gi;
  for (const m of String(html).matchAll(re)) {
    if (decode(m[2]).toLowerCase() !== 'core rules') continue;
    const date = /last updated:?\s*([^)<]+?)\s*(?:\)|<)/i.exec(m[3].replace(/<\/?(i|em|b|strong|span)[^>]*>/gi, ''));
    return { url: m[1].replace(/&amp;/g, '&'), lastUpdated: date ? decode(date[1]) : null };
  }
  return null;
}

// --- the PDF -----------------------------------------------------------------------------------

const NUMBER = /^(\d{3})((?:\.[0-9a-z]+)*)\.?$/i;
const SECTION_SIZE = 20; // "100. Game Concepts" (26pt)
const TOPIC_SIZE = 10; // "101. Deck Construction" (11pt); rule text is 8pt
const NUMBER_MAX_X = 50; // rule numbers sit at the left margin (x ≈ 44)

/** b / i / bi from a font's name ("Montserrat,BoldItalic"), or '' for regular text. */
export function styleOfFont(name) {
  const n = String(name ?? '');
  const bold = /bold|black|heavy|semibold/i.test(n);
  const italic = /italic|oblique/i.test(n);
  return (bold ? 'b' : '') + (italic ? 'i' : '');
}

/** Append text to a paragraph's runs ([text, style?]), merging runs of the same style. */
function pushRun(runs, text, style) {
  if (!text) return;
  const last = runs[runs.length - 1];
  if (last && (last[1] ?? '') === style) last[0] += text;
  else runs.push(style ? [text, style] : [text]);
}

const runsText = (runs) => runs.map((r) => r[0]).join('');

/**
 * Lines from positioned text items ({ str, x, y, width, size, style }), top to bottom; items
 * within 2pt of the same baseline are one line, left to right.
 */
export function groupLines(items) {
  const sorted = items.filter((it) => it.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const it of sorted) {
    const line = lines[lines.length - 1];
    if (line && Math.abs(line.y - it.y) <= 2) line.items.push(it);
    else lines.push({ y: it.y, items: [it] });
  }
  for (const l of lines) l.items.sort((a, b) => a.x - b.x);
  return lines;
}

/**
 * Rules from the PDF's lines (pages in order, each a list from groupLines()).
 * Returns { title, lastUpdated, rules: [{ id, depth, kind, title?, p: [{ ex?, r: [[text, style?]] }] }] }.
 *   id     "103.2.b.1" (no trailing dot); the base rule is the part before the first dot
 *   depth  0 for a base rule ("103"), 1 for "103.2", and so on
 *   kind   "section" (000, 100, 300, 700), "topic" (001, 101, ...) or "rule"
 *   p      paragraphs; ex marks an "Example:" block
 */
export function parseRuleLines(pages) {
  const rules = [];
  let title = '';
  let lastUpdated = '';
  let rule = null;
  let para = null; // the paragraph being filled
  let prev = null; // the previous line: { x, y, page }

  const startPara = (ex) => {
    para = ex ? { ex: true, r: [] } : { r: [] };
    rule.p.push(para);
  };
  // Add a line's items to the current paragraph, spacing them by their gaps
  const addItems = (items) => {
    let end = null;
    for (const it of items) {
      const gap = end === null ? 0 : it.x - end;
      const text = it.str;
      const needsSpace = para.r.length && !/\s$/.test(runsText(para.r).slice(-1)) && !/^\s/.test(text);
      if (needsSpace && (end === null || gap > 0.8)) pushRun(para.r, ' ', runStyleAt(para));
      pushRun(para.r, text, it.style);
      end = it.x + (it.width ?? 0);
    }
  };
  const runStyleAt = (p) => p.r[p.r.length - 1]?.[1] ?? '';

  pages.forEach((lines, pageIndex) => {
    for (const line of lines) {
      const first = line.items[0];
      const head = first.str.trim();
      const m = first.x <= NUMBER_MAX_X ? NUMBER.exec(head) : null;

      if (!rule && !m) {
        // The cover: "Riftbound Core Rules", "Last Updated: 2026-10-09"
        const text = line.items.map((i) => i.str).join(' ').trim();
        const date = /last updated:?\s*(.+)$/i.exec(text);
        if (date) lastUpdated = date[1].trim();
        else if (!title) title = text;
        continue;
      }

      if (m) {
        const id = `${m[1]}${m[2]}`.toLowerCase();
        const size = Math.max(...line.items.map((i) => i.size));
        // A heading numbered x00 ("800. Keywords") opens a section even when it's set smaller
        const kind = size >= SECTION_SIZE || (size >= TOPIC_SIZE && /00$/.test(id)) ? 'section' : size >= TOPIC_SIZE ? 'topic' : 'rule';
        rule = { id, depth: m[2] ? m[2].split('.').length - 1 : 0, kind, p: [] };
        rules.push(rule);
        const rest = line.items.slice(1);
        if (kind !== 'rule') {
          rule.title = rest.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim();
          para = null;
        } else {
          startPara(false);
          addItems(rest);
        }
        prev = { x: rest[0]?.x ?? first.x, y: line.y, page: pageIndex };
        continue;
      }

      // A continuation line of the current rule
      if (rule.kind !== 'rule' && !para) {
        // A heading that wraps onto a second line
        rule.title = `${rule.title} ${line.items.map((i) => i.str).join(' ')}`.replace(/\s+/g, ' ').trim();
        continue;
      }
      const isExample = /^example\b/i.test(head);
      const samePage = prev && prev.page === pageIndex;
      const gap = samePage ? prev.y - line.y : 0;
      const newBlock = isExample || (samePage && gap > 15) || (!samePage && prev && Math.abs(first.x - prev.x) > 2) || !para;
      if (newBlock) startPara(isExample || Boolean(para?.ex && prev && Math.abs(first.x - prev.x) <= 2));
      addItems(line.items);
      prev = { x: first.x, y: line.y, page: pageIndex };
    }
  });

  for (const r of rules) {
    for (const p of r.p) {
      for (const run of p.r) run[0] = run[0].replace(/\s+/g, ' ');
      if (p.r.length) {
        p.r[0][0] = p.r[0][0].trimStart();
        p.r[p.r.length - 1][0] = p.r[p.r.length - 1][0].trimEnd();
      }
      p.r = p.r.filter((run) => run[0]);
    }
    r.p = r.p.filter((p) => p.r.length);
  }
  return { title, lastUpdated, rules };
}

/** Parse the Core Rules PDF (a Buffer or Uint8Array) into { title, lastUpdated, rules }. */
export async function parseCoreRulesPdf(data) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({
    data: new Uint8Array(data),
    fontExtraProperties: true, // font names, for bold / italic
    useSystemFonts: false,
    isEvalSupported: false,
    verbosity: 0,
  });
  const doc = await task.promise;
  const pages = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      await page.getOperatorList(); // loads the fonts into commonObjs
      const fontStyle = new Map();
      const styleOf = (fontName) => {
        if (!fontStyle.has(fontName)) {
          let name = '';
          try {
            name = page.commonObjs.get(fontName)?.name ?? '';
          } catch {
            // font not loaded: treat as regular
          }
          fontStyle.set(fontName, styleOfFont(name));
        }
        return fontStyle.get(fontName);
      };
      const items = content.items
        .filter((it) => typeof it.str === 'string')
        .map((it) => ({ str: it.str, x: it.transform[4], y: it.transform[5], width: it.width, size: it.height || Math.abs(it.transform[3]), style: styleOf(it.fontName) }));
      pages.push(groupLines(items));
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }
  return parseRuleLines(pages);
}

// --- saving and refreshing ---------------------------------------------------------------------

export async function loadCoreRules(file = CORE_RULES_FILE) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

async function writeJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify(value), 'utf8');
  await rename(tmp, file);
}

async function fetchOk(url, fetchImpl, as) {
  const res = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT }, redirect: 'follow' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return as === 'text' ? res.text() : Buffer.from(await res.arrayBuffer());
}

/**
 * Check the hub's Core Rules date and download the PDF only when it changed (or there's no saved
 * copy). Returns { status: 'updated' | 'current' | 'error', rules, message? }; on an error the
 * saved copy (if any) is returned unchanged.
 */
export async function refreshCoreRules({ fetchImpl = globalThis.fetch, file = CORE_RULES_FILE, hubUrl = RULES_HUB_URL, force = false, log = console.log } = {}) {
  const saved = await loadCoreRules(file).catch(() => null);
  try {
    const link = findCoreRulesLink(await fetchOk(hubUrl, fetchImpl, 'text'));
    if (!link) throw new Error('could not find the Core Rules link on the Rules Hub page');
    const checkedAt = new Date().toISOString();
    if (!force && saved && saved.version === VERSION && saved.source?.lastUpdated === link.lastUpdated) {
      return { status: 'current', rules: saved, checkedAt };
    }
    log(`Rules: downloading the Core Rules (last updated: ${link.lastUpdated ?? 'unknown'})`);
    const parsed = await parseCoreRulesPdf(await fetchOk(new URL(link.url, hubUrl).href, fetchImpl, 'buffer'));
    if (parsed.rules.length < 100) throw new Error(`the Core Rules PDF gave only ${parsed.rules.length} rules; keeping the saved copy`);
    const rules = {
      version: VERSION,
      title: parsed.title || 'Riftbound Core Rules',
      source: { hubUrl, pdfUrl: link.url, lastUpdated: link.lastUpdated, pdfLastUpdated: parsed.lastUpdated, fetchedAt: checkedAt },
      rules: parsed.rules,
    };
    await writeJson(file, rules);
    log(`Rules: saved ${rules.rules.length} Core Rules entries`);
    return { status: 'updated', rules, checkedAt };
  } catch (err) {
    return { status: 'error', rules: saved, message: err.message };
  }
}
