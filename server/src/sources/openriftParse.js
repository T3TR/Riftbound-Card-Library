// Reading OpenRift's public Meta Archive pages (https://openrift.app/meta). The pages are server
// rendered with their data embedded as a script (TanStack Router's dehydrated state, written as
// JS object literals: `{rank:1,playerName:"…",playerKey:"u113672",…}`). We never run that script:
// these functions only pick known fields out of the text with regular expressions, so a page
// that changes shape gives fewer results, never runs anything.
//
//   parseEventList(html)  /meta/events?holds=decks&era=…&per=200&page=…: events with decklists
//   parseEventPage(html)  /meta/<slug>: the UVS event it came from and every player's deck link
//   parseDeckPage(html)   /meta/decks/<token>: the deck's cards by zone
//   toDeckObj(deck, url)  a deck in TopDeck's compact deckObj shape (see topdeck.js compactDeck)

const STR = '"((?:[^"\\\\]|\\\\.)*)"'; // a JS string literal's contents
const unescape = (s) => {
  try {
    return JSON.parse(`"${s}"`);
  } catch {
    return s;
  }
};
const num = (s) => (s == null || s === 'null' ? null : Number(s));

/** The events of a listing page: { total, events: [{ slug, name, date, format, status, players, decks, location }] }. */
export function parseEventList(html) {
  const s = String(html ?? '');
  const events = [];
  const seen = new Set();
  const re = new RegExp(`slug:${STR},name:${STR},eventDate:"(\\d{4}-\\d{2}-\\d{2})"`, 'g');
  let m;
  while ((m = re.exec(s))) {
    const slug = unescape(m[1]);
    if (seen.has(slug)) continue;
    seen.add(slug);
    const tail = s.slice(m.index, m.index + 1500);
    events.push({
      slug,
      name: unescape(m[2]),
      date: m[3],
      format: tail.match(/format:"(\w+)"/)?.[1] ?? null,
      status: tail.match(/status:"(\w+)"/)?.[1] ?? null,
      players: num(tail.match(/playerCount:(\d+|null)/)?.[1]),
      decks: num(tail.match(/deckCount:(\d+)/)?.[1]) ?? 0,
      location: (() => {
        const l = tail.match(new RegExp(`location:(?:${STR}|null)`));
        return l?.[1] != null ? unescape(l[1]) : null;
      })(),
    });
  }
  const total = num(s.match(/\],total:(\d+)\}/)?.[1]);
  return { total, events };
}

/** The eras the events listing is split by (VEN, UNL, SFD, OGN, …), from sitemap-meta-events.xml. */
export function parseEras(xml) {
  return [...new Set([...String(xml ?? '').matchAll(/\/meta\/events\?era=([A-Za-z0-9]+)/g)].map((m) => m[1]))];
}

/**
 * An event page: { uvsId, total, event, sources, players: [{ rank, name, key, wins, losses, draws,
 * legend, token, status }] } (key "u113672" is the UVS player id; token the deck page; status "full"
 * or "partial"). event: { id, slug, name, date, format, tier, status, country, location, players,
 * organizer, decks } (null if not found); sources: [{ provider, externalId, url }] (e.g. "uvsgames",
 * "playriftbound": where OpenRift got the event).
 */
export function parseEventPage(html) {
  const s = String(html ?? '');
  const uvsId = num(s.match(/locator\.riftbound\.uvsgames\.com\/events\/(\d+)/)?.[1]);
  const re = new RegExp(`rank:(\\d+),rankIsTier:[^,]*,playerName:${STR},playerKey:(?:${STR}|null),wins:(\\d+|null),losses:(\\d+|null),draws:(\\d+|null)`, 'g'); // (some sources give wins only)
  const hits = [];
  let m;
  while ((m = re.exec(s))) hits.push({ m, index: m.index });
  const players = new Map(); // one per player (the page can carry the same rows twice)
  hits.forEach(({ m, index }, i) => {
    const block = s.slice(index, hits[i + 1]?.index ?? index + 6000);
    const legend = block.match(new RegExp(`legend:(?:\\$R\\[\\d+\\]=)?\\{cardId:"[^"]*",name:${STR}`));
    const deck = block.match(new RegExp(`shareToken:(?:${STR}|null),listStatus:(?:${STR}|null)`));
    const p = {
      rank: Number(m[1]),
      name: unescape(m[2]),
      key: m[3] != null ? unescape(m[3]) : null,
      wins: num(m[4]) ?? 0,
      losses: num(m[5]),
      draws: num(m[6]),
      legend: legend ? unescape(legend[1]) : null,
      token: deck?.[1] != null ? unescape(deck[1]) : null,
      status: deck?.[2] != null ? unescape(deck[2]) : null,
    };
    const id = `${p.key ?? ''}#${p.rank}#${p.name}`;
    const old = players.get(id);
    if (!old || (!old.token && p.token)) players.set(id, p);
  });
  const total = num(s.match(/\],total:(\d+)\},field:/)?.[1]);
  return { uvsId, total, event: pageEvent(s), sources: pageSources(s), players: [...players.values()].sort((a, b) => a.rank - b.rank) };
}

/** The page's own event: the first event object with an id (the page's data starts with it). */
function pageEvent(s) {
  const m = s.match(new RegExp(`\\{id:${STR},slug:${STR},name:${STR},eventDate:"(\\d{4}-\\d{2}-\\d{2})"`));
  if (!m) return null;
  const tail = s.slice(m.index, m.index + 1500);
  const str = (k) => {
    const v = tail.match(new RegExp(`${k}:(?:${STR}|null)`));
    return v?.[1] != null ? unescape(v[1]) : null;
  };
  return {
    id: unescape(m[1]),
    slug: unescape(m[2]),
    name: unescape(m[3]),
    date: m[4],
    format: str('format'),
    tier: str('tier'),
    status: str('status'),
    country: str('country'),
    location: str('location'),
    players: num(tail.match(/playerCount:(\d+|null)/)?.[1]),
    organizer: str('organizer'),
    decks: num(tail.match(/deckCount:(\d+)/)?.[1]) ?? 0,
  };
}

/** Where OpenRift got the event: [{ provider, externalId, url }]. */
function pageSources(s) {
  const out = [];
  const seen = new Set();
  const re = new RegExp(`provider:${STR},externalId:(?:${STR}|null),label:(?:${STR}|null),sourceUrl:(?:${STR}|null)`, 'g');
  let m;
  while ((m = re.exec(s))) {
    const src = { provider: unescape(m[1]), externalId: m[2] != null ? unescape(m[2]) : null, url: m[4] != null ? unescape(m[4]) : null };
    const key = `${src.provider}|${src.externalId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(src);
  }
  return out;
}

/** A deck page: { name, cards: [{ zone, quantity, name }] } (each zone and card once). */
export function parseDeckPage(html) {
  const s = String(html ?? '');
  const name = s.match(new RegExp(`deck:(?:\\$R\\[\\d+\\]=)?\\{id:"[^"]*",name:${STR}`))?.[1];
  const re = new RegExp(`zone:"(\\w+)",quantity:(\\d+),preferredPrintingId:[^,]*,cardName:${STR}`, 'g');
  const cards = [];
  const seen = new Set();
  let m;
  while ((m = re.exec(s))) {
    const card = { zone: m[1], quantity: Number(m[2]), name: unescape(m[3]) };
    // A legend's cardName is its title alone ("Heart of the Tempest"); its tag is the champion ("Kennen")
    if (card.zone === 'legend') {
      const tag = s.slice(m.index, m.index + 800).match(new RegExp(`tags:(?:\\$R\\[\\d+\\]=)?\\[${STR}`))?.[1];
      if (tag) card.tag = unescape(tag);
    }
    const key = `${card.zone}|${card.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    cards.push(card);
  }
  return { name: name != null ? unescape(name) : null, cards };
}

// OpenRift zone -> TopDeck's section names (what legendOf, championOf, battlefieldsOf and
// playedCards read). Tokens and anything else aren't part of a list.
const ZONES = { legend: 'Legend', champion: 'Champion', main: 'Mainboard', battlefield: 'Battlefields', runes: 'Runes', sideboard: 'Sideboard' };

/**
 * A parsed deck as a compact deckObj: { Legend: { name: copies }, Champion, Mainboard,
 * Battlefields, Runes, Sideboard, metadata: { importedFrom: <deck page URL>, source: 'OpenRift',
 * partial } }, or null without cards. `legend`: the legend's full name, when known (the event page has it). (importedFrom is a link: the decklist popup shows it as
 * "View on openrift.app".)
 */
export function toDeckObj(deck, { url = null, partial = false, legend = null } = {}) {
  const out = {};
  for (const c of deck?.cards ?? []) {
    const section = ZONES[c.zone];
    if (!section || !(c.quantity > 0)) continue;
    // Legends named as TopDeck and UVS name them: "Kennen, Heart of the Tempest"
    const name = c.zone === 'legend' ? (legend ?? (c.tag && !c.name.startsWith(c.tag) ? `${c.tag}, ${c.name}` : c.name)) : c.name;
    out[section] ??= {};
    out[section][name] = (out[section][name] ?? 0) + c.quantity;
  }
  if (!Object.keys(out).length) return null;
  out.metadata = { importedFrom: url, source: 'OpenRift', ...(partial ? { partial: true } : {}) };
  return out;
}
