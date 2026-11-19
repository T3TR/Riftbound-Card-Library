# RBDB

RBDB (Riftbound Database) is a personal web app for searching and filtering Riftbound cards and building decks, built
with Vue and Node.js.

Card data comes from Riot's public [card gallery](https://playriftbound.com/en-us/card-gallery/), downloaded by the
[riftbound-card-data](https://github.com/Dystorted888/riftbound-card-data) scraper (a git submodule in `vendor/`) and cached
locally in `data/`.

## Requirements

- Node.js 20 or newer

## Setup

```bash
git clone --recurse-submodules https://github.com/T3TR/Riftbound-Card-Library.git
# (or, in an existing clone: git submodule update --init)
npm install
npm run sync   # download every card from Riot's card gallery into data/
npm run dev    # API on http://localhost:3001, app on http://localhost:5173
```

Open http://localhost:5173. The **Sync now** button in the footer re-downloads the card data; the footer also shows the printing count and when the data was last synced.

If `data/` is missing when the server starts, it syncs automatically.

## Scripts

| Command         | What it does                                                        |
| --------------- | ------------------------------------------------------------------- |
| `npm run dev`   | Runs the Express API and the Vite dev server together               |
| `npm run sync`  | Updates the scraper, re-downloads every card from Riot's gallery and rebuilds `data/` |
| `npm run glyphs:refresh` | Re-downloads every icon from Riot's CDN and updates `shared/glyphs.json` |
| `npm run build` | Builds the Vue client into `client/dist`                            |
| `npm test`      | Runs the server (node:test) and client (Vitest) tests               |
| `npm start`     | Runs the API only; also serves `client/dist` if it has been built   |

## Project layout

```
client/                Vue 3 + Vite frontend
  src/stores/cards.js  Reactive card store (loads /api/cards once)
  src/filters/         One file per filter, registered in filters/index.js (+ filters.test.js)
  src/sorting.js       Sort options
  src/urlState.js      Filter/sort state <-> URL query string
  src/components/      Side nav, footer, filter bar, card grid, detail panel, deck and group builders
  src/library/         Deck, group and collection rules: sections, slot rules, moves, warnings, rows, totals (+ tests)
  src/views/           The pages: Cards, Collection, Tournaments, Library
  src/tournaments/     Tournament rules: country flags, legend matching, search and time, decklist parsing (+ tests)
  src/nav/tree.js      The side nav's structure, open sections and routes (+ tree.test.js)
server/                Express API
  src/sync.js          Refresh: picks the source (CARD_SOURCE) and writes data/cards.json, sets.json, indexes.json, meta.json
  src/sources/riot-scraper.js  Default source: runs the vendored scraper and maps its output
  src/sources/riftcodex.js     Old Riftcodex API client (CARD_SOURCE=riftcodex)
  src/catalog.js       Builds the index lists (domains, types, ...) from the cards
  src/sources/prices.js        Card prices from PokéWallet (optional; needs POKEWALLET_API_KEY)
  src/sources/topdeck.js       Tournament results from TopDeck.gg (optional; needs TOPDECK_API_KEY)
  src/http.js          API responses and the built client, prepared once: Brotli/gzip, ETags, caching
  test/                Adapter tests (node --test)
  src/glyphs.js        Icon check against Riot's CDN (startup + npm run glyphs:refresh)
  src/library.js       Saved decks, groups and the collection (data/decks/, data/groups/, data/collection.json) and their routes
  src/index.js         API routes: /api/cards, /api/sets, /api/indexes, /api/meta, /api/glyphs, POST /api/sync, /api/decks, /api/groups, /api/collection, /api/tournaments
shared/glyphs.json     Icon map: card-text code -> local SVG, label, kind, colour
client/public/glyphs/  Riot's official icon SVGs
client/public/flags/   Country flags (country-flag-icons, MIT)
vendor/riftbound-card-data/  The scraper (git submodule)
samples/riot-scraper/  Example scraper output and mapped cards (test fixtures)
samples/riftcodex/     Example Riftcodex responses, for reference
```

## Card data source

`npm run sync`, the **Sync now** button and the server's first start (when `data/` is empty) all run the same refresh:

1. Update the `vendor/riftbound-card-data` submodule to its latest commit (skipped if offline).
2. Run the scraper's `refresh()` into `data/raw/riot-cards.json`. It pages through Riot's card and set feeds
   (`content.publishing.riotgames.com`) and refuses to replace the file if the count drops sharply, a set
   disappears or records conflict. While it downloads, the adapter keeps two fields the scraper drops,
   Gear `effect` text and `mightBonus`, in `data/raw/riot-extras.json`.
3. If the download fails, use the last good `data/raw` copy, then the snapshot committed in the submodule.
   The header then shows "Offline copy from …".
4. Map everything to the app's card format (`server/src/sources/riot-scraper.js`) and write `data/cards.json`,
   `sets.json`, `indexes.json` and `meta.json`.

Notes on the data:
- Legends are named by title in Riot's data ("Loose Cannon"); the adapter adds the champion from the
  Legend's tags ("Jinx - Loose Cannon").
- Riot's gallery has no flavour text, no promo sets (PR, OPP, JDG) and no set release dates; sets are ordered
  by a fixed list (`SET_ORDER`), with new sets last.
- To use the old Riftcodex API instead, set `CARD_SOURCE=riftcodex` before `npm run sync` or `npm start`.

Example output is in `samples/riot-scraper/`.

### Corrections to Riot's data

Riot's gallery feed has mistakes in the Radiance (RAD) set: 19 cards carry another domain's colour (Amateur
Demolitionist as Chaos instead of Fury, Clocktower Guardian as Fury instead of Mind, Disposal Expert as Fury instead of
Chaos, The Good Stuff as Body instead of Chaos, ...) and 11 have no domain and no card type at all; 2 more have no type.
`shared/card-corrections.json` lists the right values, each checked against the printed card, and every sync applies
them to every printing of the card, by name and set, before the indexes are built. The sync log says when Riot's own
data already matches a correction, so that entry can be removed, and names any entry that matches no card.

**`npm run audit:domains`** checks every card again (read-only), from two independent sources:
- the card image: the colour of the name banner's left end (red Fury, green Calm, blue Mind, orange Body, purple Chaos,
  yellow Order, grey Colorless), for every unit, spell and gear with the usual frame (legends, battlefields, runes,
  tokens and showcase printings are skipped);
- Riftcodex, the old card source, for the sets it has (everything but Radiance), by set, number and name.

It lists every disagreement and exits with 1 if there are any. `--set RAD` checks one set, `--no-riftcodex` skips
Riftcodex, and `--cards file.json` checks another copy of the data. Run it after a sync that brings new cards.

## Performance notes

- The server serialises and compresses each API response once (at start-up and after a sync), sends Brotli or
  gzip with an ETag, and answers repeat requests with 304. `/api/cards` sends only the fields the client uses
  (about 105 KB over the wire instead of 1.7 MB).
- In production (`npm start`) the built client is served compressed; hashed files under `/assets/` are cached for a year.
- Card images in the grid come from Riot's image CDN at tile size as WebP (`client/src/images.js`), about 30 KB
  each instead of about 950 KB; the detail panel shows the full-size image.
- The grid renders the first tiles at once and the rest over the next few frames, and search applies after a
  120 ms pause in typing. The detail panel's code loads the first time a card is opened.

## Legality (bans)

Riot's card feed has no legality data, so the ban list is kept in `shared/legality.json`, copied from Riot's
[Rules Hub](https://playriftbound.com/en-us/rules-hub/) and ban announcements. Each entry has the card name (plus
`match` when Riot's list words it differently from the card data), the formats (Standard Constructed, 2v2) and the
date it takes effect. Every sync applies it to **every printing** of the card by name, so alternate arts and other
printings are covered.

- Banned in Standard Constructed today: a red **BANNED** badge first in each tile's badge row, and **Banned** in red
  under the card name in the detail panel.
- Every card's details show a Legality row, e.g. "Legal", "Banned in Standard Constructed and 2v2 Constructed",
  "Legal in Standard Constructed · Banned in 2v2 Constructed", or an announced ban with its start date.
- Announced bans switch on by themselves on their effective date. When Riot updates the list, edit the file and run
  `npm run sync`; the sync log names any ban that matches no card.

## Navigation

There is no header. A **side nav** sits on the left edge as a thin strip with three dots; hovering it (or focusing
it with the keyboard) opens it over the page, and it closes shortly after the pointer leaves (Escape closes it too).
Inside are accordion menus that open below themselves:

```
RBDB
Card Gallery             #/cards
Decks ▾                  search · + Add new · the decks       #/library/decks/<id>
Card Groups ▾
  Combos ▾               search · + Add new · the combos      #/library/combos/<id>
  Synergies ▾            search · + Add new · the synergies   #/library/synergies/<id>
Collection               #/collection
Tournaments              #/meta/tournaments (the old #/tournaments redirects here)
Meta Breakdown           #/meta/breakdown
```

Several sections can be open at once; they're remembered for the session, and the path to the current page opens by
itself. Long lists scroll within the menu. Hovering an entry fills it with the accent colour; the current page has an
accent outline. Old links (`#/decks`) still work. The Cards page's filter bar is its top bar; Library pages have no
top bar at all: the open item's name (large) and its **☰** menu sit in the display. ☰ has Copy list (just the list,
starting with the legend), Rename, Change type (groups) and Delete (asks first).

## Library: decks, combos and synergies

### Decks

- Layout: legend, champion and the energy curve on top; the 12 runes and 3 battlefields below; then the 39-card
  main deck and the 10-card sideboard.
- Section sizes are targets, not limits: you can overfill the battlefields, runes, main deck and sideboard and cut
  later. An over-full section gets a red count and flag, and the summary at the top lists it with the rule
  warnings; sections that are still short show in a muted "Incomplete" line.
- The **energy curve** stacks the main deck plus the champion by energy cost (0-12; higher costs join 12+) and by
  domain, in Riot's rune colours. A dual-domain card counts once, as a striped segment. Hover a segment for its
  cards.
- Search is by card name only, one result per card. Once a legend is chosen, only cards within its domains (and
  Colorless cards) are offered.
- Click a result to add it where it belongs (Shift+click or **SB** adds to the sideboard), or **drag** it onto a slot.
  A champion unit fills the champion slot only when the deck has a legend with the same champion tag and the slot
  is empty; otherwise it goes to the main deck. The champion slot is never overwritten. Cards in the deck can be dragged to reorder them within
  the battlefields, runes, main deck and sideboard, or between sections (one copy moves). Dragging a deck card back
  onto the search removes it.
- Drops follow the slot rules: legends only in the legend slot, only a champion unit matching the legend in the
  champion slot, battlefields and runes only in their own slots, and none of those in the main deck or sideboard.
  While dragging, the target turns green or red, and red shows the reason.
- **+ Add synergy** inserts every card of a saved combo ×1, ×2 or ×3, each where a click would put it. A second
  legend or a repeated battlefield is skipped, with a short summary.
- Other rules show as warnings: more than 3 copies of a card across the champion and main deck, a champion not
  matching the legend, cards or runes outside the legend's domains, another champion's signature cards, repeated
  battlefields, banned cards, and cards in a section they don't belong in.
- **Owned:** above the price totals in the side list, how much of the deck your collection covers, e.g. "21 / 56
  owned" (legend, champion, battlefields, runes and main deck), and the sideboard's own count. A card counts with any
  printing, at most as many copies as the deck needs; the sideboard gets what the deck doesn't use. It only reads the
  collection.
- **Hover preview:** resting the pointer on any card (the deck, the search results) for a moment shows a larger image
  next to it, kept inside the window; it hides when the pointer leaves or a drag starts, and never gets in the way of
  clicks or drag and drop.
- Click a card in the deck to open its details; choosing another printing there (alternate art, overnumbered,
  signature) swaps it in the deck, and the prices follow. Deck images don't show prices.
- The text list shows the quantity of each card per section, with the deck's total TCGplayer and Cardmarket price at
  the top (from the chosen printings).

### Groups: combos and synergies

Two kinds, each with its own list in the side nav (Card Groups):

- **Combos:** cards played together; up to 3 copies of a card (any printing), shown as ×N with − / +. Cards show in
  **columns by domain**, sorted top to bottom. The deck builder's **+ Add synergy** lists combos and inserts one ×1,
  ×2 or ×3.
- **Synergies:** cards that share a mechanic, one copy each. Cards show in **rows by domain**, sorted left to right.
  Each card has a **+** to add it to a deck (with ×1 ×2 ×3).

Groups are stored with `"type": "combo"` or `"type": "synergy"`. Change a group's type from ☰.

Search is by name, with no domain limit; click or drag a card in. Cards are grouped by domain, one group per domain
and one per combination for multi-domain cards ("Fury + Chaos"); a group only appears when it holds a card. Within a
group, cards are sorted by energy, then might (a card without might first, so 1 energy before 1 energy / 1 might
before 1 energy / 2 might), then name. Each card shows its TCGplayer and Cardmarket price (× copies), with the total
at the top.

### Adding from the Cards tab

Hovering a card in the Cards tab (or focusing it) shows a **+** in its top-right corner; on touch screens it's
always shown. It opens a menu of your decks, combos and synergies (plus New deck / New combo / New synergy). Picking
a deck or a combo shows **×1 ×2 ×3** for how many copies to add (a deck copy goes where a click would put it; a
combo holds at most 3); picking a synergy adds the card (once).

### Storage

Decks and groups autosave (a "Saved" note shows) to `data/decks/<id>.json` and `data/groups/<id>.json` (git
ignores `data/`), with REST routes at `/api/decks` and `/api/groups` (list, get, create, update/rename, delete).
Each file is only a name and card ids:

```json
{ "name": "Jinx", "legend": "ogn-251-298", "champion": "ogn-030a-298",
  "battlefields": ["ogn-275-298", "ogn-276-298", "ogn-277-298"], "runes": ["ogn-007-298"],
  "main": ["ogn-030-298", "ogn-030-298"], "sideboard": ["ogn-008-298"] }
{ "name": "Burn", "type": "combo", "cards": ["ogn-004-298", "ogn-004-298", "ogn-252-298"] }
```

Older saved groups (in `data/synergies/`, or with the type `"mechanical"` or none) are moved to `data/groups/` as
synergies when the server starts, after a copy is saved in `data/backup-<date>/`.

Ids are printing ids, so the chosen printing is kept; copies repeat the id, in the order shown. Deck ids are grouped
by section because the same unit can be the chosen champion or a main-deck card, and any card can be in the
sideboard. Ids no longer in the card data stay and show as "Unknown card".

## Collection

The **Collection** page (side nav › Collection, `#/collection`) has no header. From the top:

- **My Collection:** the number of cards (copies), the number of different printings, and the collection's value on
  TCGplayer (market) and Cardmarket (low): each printing's own price × how many you have.
- **Showcase:** your most valuable printings. The preferences button by its title sets which domains to include
  (Includes / Exactly), how many cards to show (default 10) and which market ranks them.
- **Pet cards:** your favourites. Drag a card in from the showcase or the collection, drag pets to reorder them, and
  × to remove one. Only collection cards can be pets; removing a card from the collection removes its pet too.
- **Search and filters** (sticky on wider screens): **Search** filters the collection by name; **Add** searches every
  card by name (any printing) so you can add it. Both use the same text, so switching keeps it. Next to the box, how
  many cards (and printings) the filters show. Filters: every domain, minimum price (TCGplayer, whole dollars),
  minimum quantity, set and printing (base, ALT, OVN, SIG). Sort by date added (default), name, price or quantity,
  either direction. The Jump to top / bottom buttons here belong to the collection section: they show while it's on
  screen and jump to its top and bottom.
- **The collection:** every printing you own (alternate arts, overnumbered and signature printings included), in the
  order first added, with prices and ×N. − / + change the quantity (− on the last copy removes it), × removes all
  copies (asks first). Click a card for its details.

Cards are added only from the **+** on a card in Cards (Collection: ×1 ×2 ×3 or any amount) and from the Collection
page's Add search; decks, combos and synergies don't offer it. Adding a printing you already have adds to its quantity
and keeps its original date. Any number of cards, any quantity.

The collection autosaves to `data/collection.json` (git ignores `data/`), at `/api/collection` (GET, PUT):

```json
{ "entries": [{ "id": "ogn-030-298", "qty": 3, "addedAt": "2026-11-18T10:00:00.000Z" }],
  "pets": ["ogn-030-298"],
  "prefs": { "showcaseCount": 10, "showcaseMarket": "usd", "showcaseDomains": { "values": [], "mode": "includes" } } }
```

## Tournaments (optional)

The **Tournaments** page (side nav › Tournaments, `#/meta/tournaments`) lists Riftbound Constructed results from
[TopDeck.gg](https://topdeck.gg). From the top:

- **Tournaments** (the page title), then the **search**: it matches a legend (any of the top 8), a place (country, state or city) or the tournament's name; every
  word must match. Next to it: **1 month** (default) | **6 months** | **All time**, by end date (`?range=6m`; old or
  unknown values open at 1 month); **Show no decklist**
  (off by default, kept in the URL as `?nodecks=1`): without it, only tournaments where someone in the top 8 (or the
  top cut, if smaller) published a decklist are listed; and the number of tournaments shown. On the right: when the data was last updated, and **Refresh**.
- **The list,** newest first: Date (ended), Country (flag; hover for the place; a globe for online or unknown),
  Tournament, Winner (the 1st-place legend with its domains) and No. Players. 100 rows at a time, then Show more.
- Click a row to open its **top 8**, under the headings Placing, Player, Legend and Score (wins-losses-draws). Click a
  legend (the winner's too) for the **decklist**: Legend, Champion, Battlefields and Runes side by side on top, then the
  Main deck, then the Sideboard, with our card images (click one for its details, as in the Card Gallery; Escape closes
  the card first), names as text where they don't match a card, Copy list, and **Add to decks**: a copy in your Library decks named after the legend and the record ("Riven,
  The Exile 9-0-2"; " (2)" and so on when the name is taken). Legend, Champion, Battlefields, Runes, Main deck and
  Sideboard go to the same slots (a second legend or champion copy, and any other section, to the main deck), as
  base printings; names that match none of our cards are left out and listed in the toast, which links to the new
  deck. Add to decks is off for decks published only as a link. "No decklist published" when there's none.

### Meta Breakdown

**Meta Breakdown** (side nav › Meta Breakdown, `#/meta/breakdown`) sums up the top 8s (the top cut, if
smaller) in **1 month** (default) | **6 months** | **All time**, by end date, from the same cache. It says how many
tournaments, top-8 places and decklists that is, then:

- **Domains in the top 8:** a bar per domain, how often it appears among the top-8 legends (a two-domain legend
  counts for both), with the count on each bar; hover for the share.
- **Legends in the top 8:** each legend's top-8 places, wins (1st places), share of the top-8 places and **average
  deck cost** (TCGplayer $ and Cardmarket €, whole units: every card of each of its decklists, legend, champion,
  battlefields, runes, main deck and sideboard, at its base printing's price; cards without a price count as 0, and a
  "~" marks an average deck with any), most first.
  Click one for a popup of its decks in the period (how many it's based on): for each of its domains (and Colorless,
  when its decks run any), the 10 cards the most of its decks run, as "90% of decks ×3" (×3 being the most common
  number of copies; hover for every count, e.g. "×3 in 80% · ×2 in 20%"), and its 4 most common battlefields with
  the share of decks that run each. Cards show their price badges, as in the Card Gallery. Click a card for its
  details; Escape closes one layer at a time.
- **Most played cards by domain:** for each domain, in a row that scrolls sideways, the 10 cards the most of those decklists run, counting the
  champion and main deck only (not legends, battlefields, runes or the sideboard), with total copies breaking ties:
  "in N decks · avg X copies", with price badges. A two-domain card counts in both; Colorless cards aren't a domain, so they're left out.
  Click a card for its details. The server sends these decks compactly at `GET /api/tournaments/decklists`.

The page has no Jump to top / bottom buttons.

It needs a free API key from [topdeck.gg/developers](https://topdeck.gg/developers), in `.env`:

```
TOPDECK_API_KEY=your-key
# TOURNAMENT_REFRESH_MINUTES=360
```

Without a key the page says how to add one, and nothing else changes. With one, the server fetches in the
background and caches to `data/tournaments.json`:

- `POST /v2/tournaments` (game Riftbound, format Constructed) in 30-day windows. The first run goes back to July 2025
  (all time); later runs fetch only the two most recent windows, since results can be published late. Team events
  and leagues are skipped.
- `GET /v2/tournaments/{TID}/info` once per tournament, for the end date, alongside the searches.
- TopDeck's limits are per key and per tier, and the tiers are separate: the search is 5 a minute, `/info` is in the
  100-a-minute tier. Each is paced a little under its limit (4.8 and about 92 a minute), and a 429 pauses only that
  tier for Retry-After; a timeout or dropped connection is tried again. A full first sync (about 500 tournaments)
  takes about 6 minutes: the searches finish in under 4, and the end dates set the pace at about 92 a minute.
  (`GET /v2/tournaments`, the list, has no end dates or countries for past Riftbound events, so it isn't used.)
- It runs at start-up and every `TOURNAMENT_REFRESH_MINUTES` (default 6 h), and from Refresh
  (`POST /api/tournaments/refresh`). Only the top 8 and their decklists are kept.
- `GET /api/tournaments` gives the list (without decklists); `GET /api/tournaments/:tid/decks` gives one top 8 with
  decklists.

What TopDeck's data looks like, and how it's read:
- Each standing has `leader`, the Legend's name ("Jinx, Loose Cannon"; two as "A / B"), matched to our legend
  ("Jinx - Loose Cannon") for the domains. There's no leader when no deck was submitted.
- `deckObj` has sections `Legend`, `Champion`, `Battlefields`, `Runes`, `Mainboard` and `Sideboard`, each
  `{ "Card Name": { id, count } }`, plus `metadata` (`importedFrom` becomes a "View on piltoverarchive.com" link).
  Signature spells are named by title ("Icathian Rain"; ours is "Icathian Rain - Kai'Sa"). `decklist` is the same as
  text with `~~Section~~` headers, and is used when there's no `deckObj`.
- Many events have no country: it's taken from the address when that ends in one ("…, TN 38401, USA"), and country
  names in other languages ("Espanya", "Suomi") are recognised. Without one the row shows a globe and "Location not
  given" (or "Online" for Discord links and online events).

The footer credits TopDeck.gg while the key is set, as their terms require.

## Card prices (optional)

Prices come from the [PokéWallet API](https://pokewallet.io/api-docs/riftbound): TCGplayer market price in USD and
Cardmarket low price in EUR, refreshed daily upstream. (PokéWallet has no 7-day average for TCGplayer, only for
Cardmarket; TCGplayer's market price is its own figure from recent sales.) They need a free API key:

1. Get a key at [pokewallet.io](https://pokewallet.io) ("Get API key").
2. Copy `.env.example` to `.env` (git ignores it) and set `POKEWALLET_API_KEY=pk_live_…`.
3. Restart the server.

Without a key the app works normally with no price UI, and the server logs once that prices are off.

With a key:

- each tile shows small TCGplayer ($) and Cardmarket (€) price badges in its bottom-right corner;
- the detail panel has a button per market with the price, linking to the product page (or to a search by name);
- the footer credits PokéWallet, as its terms require.

### Scheduled refresh

While the server runs it refreshes shortly after startup and then every 3 hours (set `REFRESH_INTERVAL_MINUTES` in
`.env` to change it): 8 runs a day of at most 90 requests each stay under the API's 1,000 requests a day. Each run
re-syncs the card data from Riot, then fetches a batch of prices. Runs never overlap and never block the app; a
failure is logged and retried at the next run. An open page checks every few minutes (and when its tab becomes
visible) and reloads the data in the background when it changed. The footer shows when the next refresh is due.

How prices fit the Free plan (100 requests/hour, 1,000/day): only search and single-card requests return prices, so
the server runs about 95 searches by card-number prefix (a 2-character search matches numbers starting with it,
leading zeros ignored), then searches by name for any printing the number searches missed (the API truncates some
of them). Each search is cached in `data/prices.json` with every price field, so restarts reuse it. Each run takes the
searches never fetched first, then those over a day old, up to 90 requests (stopping early if the API reports its hourly limit is near), so a full refresh takes a
couple of runs; a daily cap of 900 keeps under the daily limit. Prices match our printings by
set code and card number (`VEN` + `001/166` = `VEN-001/166`, alternate art `030a`, signature `303*`), and by name
when several products share a number.

## Card text icons

Card text uses codes such as `:rb_might:`, `:rb_energy_1:` and `:rb_rune_fury:`. These are mapped to Riot's official icons in
`shared/glyphs.json`, and the SVGs are stored in `client/public/glyphs/`.

Each entry in the map, keyed by the code without colons:

```json
"rb_rune_fury": {
  "file": "rune_fury.svg",
  "label": "Fury rune",
  "kind": "rune",
  "color": "#DF1620",
  "sha256": "…"
}
```

`label` is the text screen readers announce. `kind` is one of `energy`, `stat`, `rune`, `action`, `card_type` or `misc`.

Each time the server starts, it checks the icons against Riot's CDN in the background. Startup never waits for it, and it still works offline. The check:

- downloads any icon whose local file is missing
- reports icons that have changed on the CDN. Run `npm run glyphs:refresh`, or start with `GLYPHS_AUTO_UPDATE=true`, to take the new versions.
- looks up any code in the card data that isn't in the map, adds it if the CDN has an icon, and logs it if not

The result is at `GET /api/glyphs/status`, and the map itself is at `GET /api/glyphs`.

## Card details

Clicking a card anywhere (the Card Gallery, decks, card groups, the collection, tournament decklists, the Meta
Breakdown) opens its detail panel. Next to the name, in lighter text, **"— N owned"**: the copies in your collection
across every printing of the card (hover for each printing when you own more than one).

## Filters

**Search syntax** (the Card Gallery's search, and the name searches in the deck builder, card groups and
collection): text in double quotes matches exactly that phrase, ignoring case, e.g. `"deal 3"`; other words keep
the search's usual rule (in the gallery, each word anywhere in the name or text). They can be mixed: `stun "a unit"`.
A quote that isn't closed runs to the end. (Riftbound text says "Deal 3 to a unit", without "damage".)

The header is one compact row that stays at the top: the title on the left and the tabs to its right. Directly
under it, a slim filter bar also stays put while you scroll. Its rows are: the search box, the domain runes with an
**Includes / Exactly** toggle and the **Filters** label; then the active filter chips; then the result count and sort.

Hovering **Filters** drops down a panel over the cards with the rest of the filters, in this order:
Type, Supertype, Keyword, Tag, Energy, Power, Might, Set, Rarity, Printings. You can move the pointer into the
panel; it closes about 300 ms after the pointer leaves both, unless a dropdown in it is open or keyboard focus is
inside. There is no click toggle: from the keyboard, Tab to **Filters** to open it; on touch screens, tap it.
Escape or a click outside closes it. Dropdown lists float above the page, so opening one never resizes or scrolls
the panel.

Floating ↑ / ↓ buttons on the right jump to the top or bottom of the page (each hides at its end).

- **Domain:** rune icons you toggle on and off. Hover or focus an icon to see its name. The toggle button next to them switches between **Includes** (cards that have every selected domain, so Fury also finds Fury/Chaos cards) and **Exactly** (cards whose domains are exactly the selected ones, so Fury finds only mono-Fury cards).
- **Type, Supertype, Keyword, Tag, Set and Rarity:** multi-select dropdowns. Keyword and Tag have a search box. Keyword works like Domain Includes: a card must have every selected keyword.
- **Energy, Power, Might:** a small widget each, with three stacked operator buttons (=, ≥, ≤) and a number counter (− / +, or type a number). The filter is off while the counter is empty.
- **Printings:** printings are always grouped, so the grid shows one tile per card with a ×N badge and the detail panel lists every printing. **Hide default printings** removes the standard printings, leaving the variants whose Show option is on (or all variants if none is). The Printings dropdown (Show alt art (ALT), Show overnumbered (OVN), Show signature (SIG)) adds those variant printings as their own tiles, each tagged with its code; they're hidden by default.

The search box above the grid matches card names, or names and rules text. Results can be sorted by set and number, name, energy, might, power or rarity.

Filter and sort state is kept in the URL query string, so a view can be bookmarked, e.g. `/?domain=Fury&domainMode=exact&energy=3&energyOp=gte&show=promo`. Default values are left out of the URL.

### Adding a filter

Each filter is one file in `client/src/filters/`, added to the `filters` array in `client/src/filters/index.js`. That file documents the filter interface:
- `id`, `label` and `control`
- `defaultValue`, `isActive` and `test(card, value)`
- `chips`, `toQuery` and `fromQuery`
- optionally `options` and `transform`

Most filters are one call to `makeMultiFilter` or `makeStatFilter` in `helpers.js`:

```js
// client/src/filters/rarity.js
export default makeMultiFilter({
  id: 'rarity',
  label: 'Rarity',
  param: 'rarity',
  getValues: (n) => n.rarity,
  options: (ctx) => buildOptions(ctx, (n) => n.rarity, { known: ctx.indexes?.rarities, order: RARITY_ORDER }),
});
```

`card._n` holds fields precomputed once when cards load (`normalize.js`), so filtering stays fast. The sidebar picks the right control from `control` automatically. Add tests to `filters.test.js`.

## Legal

RBDB was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.

Card prices: Data by [PokéWallet](https://pokewallet.io). TCGplayer and Cardmarket names and logos belong to their owners.
