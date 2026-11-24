// The Meta Breakdown's numbers for a period, worked out once per period and data and kept
// here (not in the page), so the background preload can do the work before the page is
// opened, and switching between 1 month, 6 months and all time is instant. Plain JS,
// unit-tested in breakdownCache.test.js.
//
//   indexesOf(cards)     { legends, byName } for the card list (built once per list)
//   analysisFor(input)   everything the page shows for { range, tournaments, decks, cards }
//   preloadBreakdown()   the background preload: each period in turn, gently
import { RANGES, cardIndex, legendIndex } from './tournaments.js';
import { deckEntries, domainCounts, legendCosts, legendTable, topCards, topEntries } from './breakdown.js';

const indexes = new WeakMap(); // cards -> { legends, byName }
/** The legend and card-name indexes of a card list, built once per list. */
export function indexesOf(cards) {
  let v = indexes.get(cards);
  if (!v) {
    v = { legends: legendIndex(cards), byName: cardIndex(cards) };
    indexes.set(cards, v);
  }
  return v;
}

/** Everything the page shows for one period (the top 8, All legends, costs, cards, counts). */
export function analyse({ range, tournaments, decks, cards }) {
  const { legends, byName } = indexesOf(cards);
  const entries = topEntries(tournaments, range, legends);
  const deckList = deckEntries(tournaments, decks, range, legends);
  return {
    entries,
    deckList,
    tournamentCount: new Set([...entries, ...deckList].map((e) => e.tid)).size,
    domains: domainCounts(entries),
    topTable: legendTable(entries),
    allTable: legendTable(deckList),
    costs: legendCosts(deckList, decks, byName),
    cards: topCards(deckList, decks, byName),
    top8Decks: deckList.filter((e) => e.top8 && e.hasDeck).length,
    players: deckList.length,
  };
}

// decks (one array per loaded period) -> { tournaments, cards, byRange: Map(range -> analysis) }
const results = new WeakMap();
/** analyse(), kept until the period's data or the cards change. */
export function analysisFor({ range, tournaments, decks, cards }) {
  let r = results.get(decks);
  if (!r || r.tournaments !== tournaments || r.cards !== cards) {
    r = { tournaments, cards, byRange: new Map() };
    results.set(decks, r);
  }
  if (!r.byRange.has(range)) r.byRange.set(range, analyse({ range, tournaments, decks, cards }));
  return r.byRange.get(range);
}

const PAUSE_MS = 2000; // between steps, so each one's work is a short blip well apart
const idle = (ms) =>
  new Promise((resolve) => {
    const run = () => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => resolve(), { timeout: 5000 }) : resolve());
    setTimeout(run, ms);
  });

/**
 * Load and work out each period in turn (1 month, 6 months, all time): its tournaments, then
 * its players, then its numbers, each step when the browser is idle and a pause after the last,
 * so pages the user is looking at meanwhile stay smooth. Opening the Meta Breakdown during the
 * preload reuses whatever is loading (the store keeps one request per URL). Errors stop it
 * quietly: the page reports them when opened. `cards()` gives the loaded card list (or none yet).
 */
export async function preloadBreakdown({ loadMeta, loadDecks, cards, ranges = RANGES.map((r) => r.value), wait = idle, pause = PAUSE_MS } = {}) {
  try {
    for (const range of ranges) {
      await wait(pause);
      const list = await loadMeta(range);
      await wait(pause);
      const decks = await loadDecks(range);
      const c = cards();
      if (c?.length && list?.enabled !== false) {
        await wait(pause);
        analysisFor({ range, tournaments: list.tournaments ?? [], decks, cards: c });
      }
    }
  } catch {
    // Not now: the page loads what it needs when opened
  }
}
