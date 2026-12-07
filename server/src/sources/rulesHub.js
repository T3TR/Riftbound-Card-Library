// The rest of the Rules page, from the official Rules Hub (https://playriftbound.com/en-us/rules-hub/):
//
//   legality    "Constructed Format Legality" and "2v2 Constructed Legality": their dates, intro
//               text, and each banned category (Cards, Battlefields, Legends, ...) with its names
//   patchNotes  the articles under "Patch Notes" (Core Rules, Spiritforged, ...), as text
//   errata      the articles under "Errata" (Origins, Spiritforged, ...), as text
//
// The hub and the articles are Next.js pages: each one's content is in the __NEXT_DATA__ JSON
// (the masthead's title and date, and the article's rich-text HTML). The HTML is cut down to a
// small set of tags (headings, paragraphs, lists, bold, italics, links, images) before it's saved,
// so the client can show it as it is. Everything is saved in data/rules/hub.json and refreshed
// with the Core Rules check (at startup and once a day); if the hub can't be reached, the saved
// copy stays, and an article that fails keeps its saved copy.

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { RULES_DIR, RULES_HUB_URL } from './rules.js';

export const HUB_FILE = path.join(RULES_DIR, 'hub.json');
const USER_AGENT = 'Mozilla/5.0 (rbdb personal project)';
const VERSION = 1;

// --- HTML helpers -------------------------------------------------------------------------------

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', mdash: '—', ndash: '–', hellip: '…' };
/** Plain text from an HTML fragment. */
export const textOf = (html) =>
  String(html ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) =>
      e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e.toLowerCase()] ?? m),
    )
    .replace(/\s+/g, ' ')
    .trim();

const escapeAttr = (s) => String(s).replace(/&(?!(#\d+|#x[0-9a-f]+|[a-z]+);)/gi, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const attrOf = (attrs, name) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(attrs);
  return m ? (m[1] ?? m[2] ?? m[3]) : null;
};
const SIMPLE = new Set(['p', 'ul', 'ol', 'li', 'strong', 'b', 'em', 'i', 'u', 'br', 'hr', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'h2', 'h3', 'h4', 'h5']);
const RENAME = { h1: 'h2', h6: 'h5', b: 'strong', i: 'em' };
const VOID = new Set(['br', 'hr', 'img']);

/**
 * An article's HTML cut down to safe, plain markup: headings, paragraphs, lists, tables, bold,
 * italics, links (http(s), opening in a new tab) and images (https). Styles, scripts, classes and
 * every other tag or attribute are dropped (their text is kept); empty paragraphs and headings go.
 */
export function cleanHtml(html) {
  let s = String(html ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe|object|noscript|svg)\b[\s\S]*?<\/\1\s*>/gi, '');
  const out = [];
  const open = []; // the tags kept so far and still open
  let last = 0;
  for (const m of s.matchAll(/<(\/?)([a-z][a-z0-9]*)\b([^>]*)>/gi)) {
    out.push(s.slice(last, m.index).replace(/</g, '&lt;'));
    last = m.index + m[0].length;
    const closing = Boolean(m[1]);
    const raw = m[2].toLowerCase();
    const tag = RENAME[raw] ?? raw;
    const attrs = m[3];
    if (tag === 'a') {
      if (closing) {
        if (open.includes('a')) {
          open.splice(open.lastIndexOf('a'), 1);
          out.push('</a>');
        }
        continue;
      }
      const href = attrOf(attrs, 'href');
      if (href && /^https?:\/\//i.test(href) && !/cms\.riotgames\.com/i.test(href)) {
        out.push(`<a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">`);
        open.push('a');
      }
      continue;
    }
    if (tag === 'img') {
      const src = attrOf(attrs, 'src');
      if (!closing && src && /^https:\/\//i.test(src)) out.push(`<img src="${escapeAttr(src)}" alt="${escapeAttr(attrOf(attrs, 'alt') ?? '')}" loading="lazy">`);
      continue;
    }
    if (!SIMPLE.has(tag)) continue;
    if (VOID.has(tag)) {
      if (!closing) out.push(`<${tag}>`);
      continue;
    }
    if (closing) {
      const at = open.lastIndexOf(tag);
      if (at === -1) continue;
      // close anything left open inside it
      while (open.length > at) out.push(`</${open.pop()}>`);
      continue;
    }
    out.push(`<${tag}>`);
    open.push(tag);
  }
  out.push(s.slice(last).replace(/</g, '&lt;'));
  while (open.length) out.push(`</${open.pop()}>`);
  let clean = out.join('');
  // Drop empty blocks (repeat: emptying one can empty its parent)
  for (let i = 0; i < 3; i++) clean = clean.replace(/<(p|h[2-5]|li|strong|em|u|a)\b[^>]*>(?:\s|&nbsp;|&#160;|<br>)*<\/\1>/g, '');
  return clean.replace(/(<br>\s*)+(<\/(p|li|h[2-5])>)/g, '$2').replace(/(<(p|li|h[2-5])>)(\s*<br>)+/g, '$1').trim();
}

/** The __NEXT_DATA__ page of a Riot site page, or null. */
export function nextPage(html) {
  const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(String(html));
  if (!m) return null;
  try {
    return JSON.parse(m[1])?.props?.pageProps?.page ?? null;
  } catch {
    return null;
  }
}

/** The article's rich text (all its rich-text blocks), as raw HTML. */
const richTextOf = (page) =>
  (page?.blades ?? [])
    .filter((b) => b.richText?.body)
    .map((b) => b.richText.body)
    .join('\n');

/** An article page: { title, description, publishedAt, html } (html cleaned), or null. */
export function parseArticle(html) {
  const page = nextPage(html);
  const body = richTextOf(page);
  if (!body) return null;
  const masthead = page.blades.find((b) => b.type === 'articleMasthead') ?? {};
  return {
    title: masthead.title ?? page.title ?? '',
    description: textOf(masthead.description?.body ?? masthead.description ?? page.description ?? ''),
    publishedAt: masthead.publishDate ?? null,
    html: dropDownloadLinks(cleanHtml(body)),
  };
}

/** Without the paragraphs that are only a download link ("[Download Card Errata]", a PDF of the same text). */
export const dropDownloadLinks = (html) => html.replace(/<p>\s*<a\b[^>]*>[^<]*\bdownload\b[^<]*<\/a>\s*<\/p>\s*/gi, '');

// --- the hub ------------------------------------------------------------------------------------

/** The hub's rich text split at its <h3> headings: [{ title, html }] (headings inside tables stay put). */
export function hubSections(html) {
  const body = richTextOf(nextPage(html)) || String(html);
  // Hide tables while splitting, so a heading inside a table cell doesn't start a section
  const tables = [];
  const masked = body.replace(/<table\b[\s\S]*?<\/table>/gi, (t) => `\u0000${tables.push(t) - 1}\u0000`);
  const parts = masked.split(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i);
  const sections = [];
  for (let i = 1; i < parts.length; i += 2) {
    sections.push({ title: textOf(parts[i]), html: parts[i + 1].replace(/\u0000(\d+)\u0000/g, (m, n) => tables[Number(n)]) });
  }
  return sections;
}

/**
 * The legality sections ("Constructed Format Legality", "2v2 Constructed Legality"):
 * [{ title, lastUpdated, intro: [text], groups: [{ title: "Cards", items: [names] }] }].
 * Each banned category is a table cell with a heading and a list, so a new category (Legends,
 * Runes, ...) shows up as a new group by itself.
 */
export function parseLegality(html) {
  const out = [];
  for (const s of hubSections(html)) {
    if (!/legality/i.test(s.title)) continue;
    const intro = [];
    let lastUpdated = null;
    const outside = s.html.replace(/<table\b[\s\S]*?<\/table>/gi, '');
    for (const m of outside.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
      const text = textOf(m[1]);
      if (!text) continue;
      const date = /^last updated:?\s*(.+)$/i.exec(text);
      if (date) lastUpdated = date[1].trim();
      else intro.push(text);
    }
    const groups = [];
    for (const cell of s.html.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)) {
      const heading = /<h\d\b[^>]*>([\s\S]*?)<\/h\d>/i.exec(cell[1]);
      const items = [...cell[1].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((li) => textOf(li[1])).filter(Boolean);
      if (heading && items.length) groups.push({ title: textOf(heading[1]), items });
    }
    // No table: a heading-and-list layout (h4 + ul) works too
    if (!groups.length) {
      for (const m of s.html.matchAll(/<h\d\b[^>]*>([\s\S]*?)<\/h\d>\s*<ul\b[^>]*>([\s\S]*?)<\/ul>/gi)) {
        const items = [...m[2].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((li) => textOf(li[1])).filter(Boolean);
        if (items.length) groups.push({ title: textOf(m[1]), items });
      }
    }
    out.push({ title: s.title, lastUpdated, intro, groups });
  }
  return out;
}

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * The article links under a hub heading ("Patch Notes", "Errata"), in the hub's order:
 * [{ id, label, url }]. The label drops the heading's words: "Spiritforged Patch Notes" -> "Spiritforged".
 */
export function articleLinks(html, heading) {
  const section = hubSections(html).find((s) => s.title.toLowerCase() === heading.toLowerCase());
  if (!section) return [];
  const words = new RegExp(`\\s*\\b(${heading.split(/\s+/).join('\\s+')})\\b\\s*`, 'i');
  const links = [];
  for (const m of section.html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = attrOf(m[1], 'href');
    const text = textOf(m[2]);
    if (!href || !text || !/^https?:\/\//i.test(href) || /\.pdf(\?|$)/i.test(href)) continue;
    const label = text.replace(words, ' ').replace(/\s+/g, ' ').trim() || text;
    links.push({ id: slug(label), label, url: href });
  }
  return links;
}

// --- saving and refreshing -----------------------------------------------------------------------

export async function loadHub(file = HUB_FILE) {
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

async function getText(url, fetchImpl) {
  const res = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT }, redirect: 'follow' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

/**
 * Read the hub, its legality lists and every patch-notes and errata article, and save them.
 * Returns { status: 'updated' | 'error', hub, message? }; on an error the saved copy is returned.
 * An article that can't be read keeps its saved copy (if any).
 */
export async function refreshHub({ fetchImpl = globalThis.fetch, file = HUB_FILE, hubUrl = RULES_HUB_URL, log = console.log } = {}) {
  const saved = await loadHub(file).catch(() => null);
  try {
    const html = await getText(hubUrl, fetchImpl);
    const legality = parseLegality(html);
    if (!legality.length) throw new Error('could not find the legality lists on the Rules Hub page');
    const savedArticles = new Map([...(saved?.patchNotes ?? []), ...(saved?.errata ?? [])].map((a) => [a.url, a]));
    const failed = [];
    const articles = async (heading) => {
      const list = [];
      for (const link of articleLinks(html, heading)) {
        try {
          const article = parseArticle(await getText(new URL(link.url, hubUrl).href, fetchImpl));
          if (!article) throw new Error('no article text');
          list.push({ ...link, ...article });
        } catch (err) {
          failed.push(`${link.label}: ${err.message}`);
          const old = savedArticles.get(link.url);
          list.push(old ?? { ...link, title: link.label, html: '', error: true });
        }
      }
      return list;
    };
    const hub = {
      version: VERSION,
      hubUrl,
      fetchedAt: new Date().toISOString(),
      legality,
      patchNotes: await articles('Patch Notes'),
      errata: await articles('Errata'),
    };
    await writeJson(file, hub);
    if (failed.length) log(`Rules Hub: could not read ${failed.join('; ')}`);
    log(`Rules Hub: saved ${legality.length} legality lists, ${hub.patchNotes.length} patch notes, ${hub.errata.length} errata`);
    return { status: 'updated', hub };
  } catch (err) {
    return { status: 'error', hub: saved, message: err.message };
  }
}
