# RBDB (Riftbound Database)

RBDB is a personal web app for the Riftbound trading card game. It lets you browse and filter every card, build and
check decks, keep card groups (combos and synergies), track your collection and its value, and follow tournament
results and the meta. It runs locally: a Vue 3 + Vite front end and a Node.js (Express) API, with all data cached
in `data/`.

## Setup

Requirements: **Node.js 20 or newer** and git.

```bash
git clone --recurse-submodules https://github.com/T3TR/Riftbound-Card-Library.git
cd Riftbound-Card-Library
git submodule update --init   # only if you cloned without --recurse-submodules
npm install
cp .env.example .env          # then fill in the keys you have (all optional)
npm run sync                  # download every card into data/ (also happens on the first start)
npm run dev                   # open http://localhost:5173
```

Settings in `.env` (git ignores it; every one is optional):

| Variable | What it does |
| --- | --- |
| `PRICES_ENABLED` | Card prices (TCGplayer, Cardmarket) come from [OpenRift](https://openrift.app/developers) (no key), refreshed once a day; `false` turns prices off. |
| `POKEWALLET_API_KEY` | Prices from [PokéWallet](https://pokewallet.io) for the printings OpenRift has no price for. Without it, those show no price. |
| `TOPDECK_API_KEY` | Tournament results from [TopDeck.gg](https://topdeck.gg/developers) (free key). Without it, Tournaments and Meta Breakdown explain how to add one. |
| `OPENRIFT_DECKS_ENABLED` | Decklists for UVS events from OpenRift's Meta Archive (no key), on with UVS by default; `false` turns them off. `OPENRIFT_DECKS_MAX_REQUESTS` (default `300`, one every 2 s) caps one refresh. `OPENRIFT_EVENTS_ENABLED` (default on): also add OpenRift's own events with decklists. |
| `UVS_ENABLED` | UVS Games results (public, no key) are on by default; `false` turns them off. `UVS_MIN_PLAYERS` (default `0`: any size) is the smallest event kept, `UVS_MAX_REQUESTS` (default `600`) caps one refresh. |
| `REFRESH_INTERVAL_MINUTES` | How often the running server refreshes cards and prices (default `180`). |
| `TOURNAMENT_REFRESH_MINUTES` | How often it refreshes tournaments (default `360`). |
| `CARD_SOURCE` | Card source for syncs: `riot` (default, Riot's gallery) or `riftcodex` (the old API, no longer updated). |
| `PORT` | The API's port (default `3001`). |
| `GLYPHS_AUTO_UPDATE` | `true` to take changed card-text icons from Riot's CDN automatically on start. |

## Commands

Run these from the project root.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the API (port 3001, restarts on server changes) and the app (http://localhost:5173, reloads on changes). Use this day to day. |
| `npm run build` | Builds the app into `client/dist`. |
| `npm start` | Starts the API only, and serves the built app from `client/dist` too (run `npm run build` first). |
| `npm test` | Runs every test: server (node:test) and app (Vitest). |
| `npm run sync` | Re-downloads every card from Riot's gallery and rebuilds `data/` (cards, sets, filter lists), applying the ban list and card corrections, then refreshes the Chinese card images. The app's **Sync now** button does the same. |
| `npm run sync:languages` | Refreshes only the map of Simplified Chinese card images (from OpenRift) for the collection's Language. |
| `npm run tournaments:resync` | Fetches every tournament again from the start (normal refreshes only fetch from the newest cached tournament on). Takes several minutes; rarely needed. |
| `npm run audit:domains` | Read-only check that every card's domain matches its printed card (the name banner's colour) and, for older sets, Riftcodex. Lists disagreements. Run it after a sync that brings a new set. Options: `--set RAD`, `--no-riftcodex`, `--cards file.json`. |
| `npm run glyphs:refresh` | Re-downloads the card-text icons from Riot's CDN and updates `shared/glyphs.json`. |
| `npm run preview -w client` | Serves the built app on its own, to look at a production build. |

## Features

A side nav sits on the left edge: hover (or focus) the strip to open it. Clicking any card anywhere opens its
details: the image, type, domains, stats, text, legality, every printing, prices with links to TCGplayer and
Cardmarket, and **"— N owned"**, how many you have across all printings. The price badges on card tiles are links
too: they open the card on TCGplayer or Cardmarket in a new tab.

### Card Gallery

- Titled **Card Gallery** in the filter bar. Every card, one tile per card (×N printings), with price badges. Optionally add alternate art, overnumbered and
  signature printings as their own tiles.
- Search names, or names and text. Words can appear anywhere; text in **"double quotes"** must appear exactly, e.g.
  `stun "a unit"`.
- Filters: domains (**Includes** / **Exactly**), type, supertype, keyword, tag, energy, power and might (=, ≥, ≤),
  set, rarity and printings. Sort by set number, name, energy, might, power or rarity. The URL keeps the view.
- Banned cards are marked. The **+** on a tile adds the card to a deck, a card group or your collection.

### Decks

- The top row: the deck's name, its ☰ menu (copy list, rename, delete), how much you own ("20 / 56 owned") and
  Saved, with **+ Add combo** at the right. Changes save automatically, and the side nav lists decks newest saved
  first.
- The legend and champion (large) with the 12 runes stacked beside them, exactly as tall; then the energy curve by cost and domain
  with the deck's **power costs** (e.g. 8 Calm, 5 Chaos, 3 Calm / Chaos for two-domain cards); then the 3
  battlefields, the 39-card main deck and the 10-card sideboard.
- The card search (by name, limited to the legend's domains) shows every match: click a card to add it,
  **Sideboard** to add it to the sideboard, or drag it onto a slot. Hover any card for a larger image.
- Rules are checked as you go (copies, domains, champion and legend, signature cards, bans). The side list shows the
  deck as text with its price.

### Card Groups (Combos, Synergies)

- **Combos:** cards played together, up to 3 copies each, in columns by domain. Decks can insert a combo.
- **Synergies:** cards that share a mechanic, one copy each, in rows by domain. Each card has a **+** to add it to a
  deck.
- Both have name search, drag and drop, prices and a total. A group's type can be changed from ☰.

### Collection

- Totals: cards, printings, and value on TCGplayer and Cardmarket.
- **Showcase** of your most valuable printings (choose domains, how many, which market), and **Pet cards**, your
  favourites, which you drag in and reorder.
- Search your collection, or **Add** any printing by name (tick **Foil** to add foil copies; the Card Gallery's +
  menu has a Foil option too). On a card, in both: **click** adds a copy, **right-click** removes one, **Shift+click**
  opens its details.
- Foil copies are their own tiles, with a rainbow shimmer and the foil price (or the normal price marked "~"
  when the shop has no foil price). Rare, Epic, Showcase and Promo cards (and signature and overnumbered printings)
  only exist as foil, so they're always added as foil. Legality doesn't matter here, so there are no BANNED badges. Filter by domain, minimum price, minimum quantity, set and
  printing, and **Language**. Sort by date added, name, price or quantity.
- **Language** (English or Simplified Chinese): in Search it shows copies in one language (All languages by default);
  in Add it's the language of the copies you add. Chinese copies show the Chinese card image (from
  [OpenRift](https://openrift.app)); the card details keep the English text.
- Hover a card you own: the red bin (top right) removes every copy after asking. Decks never add to the collection.

### Tournaments

- Riftbound Constructed results from TopDeck.gg and UVS Games (Riot's Riftbound Gaming Network, tagged **UVS**; results
  and legends; decklists from [OpenRift](https://openrift.app/meta) where players shared them there, otherwise they
  show under **Show no decklist**), newest first: date, country flag, name, winner (legend and domains)
  and players.
- Search by legend, place or name. Time: **1 month** (default), **6 months**, **All time**. By default only events
  with published decklists show; **Show no decklist** shows the rest. The server sends only the chosen range, 500 rows
  at a time (**Show more** fetches the next); when a range has more than that, the search runs on the server.
- Click a row for its top 8 (placing, player, legend, score), then **Show top 32** and **Show all** for the rest of
  the field. Placings are coloured by tier: 1st diamond, 2nd-8th gold, 9th-16th silver, 17th-32nd bronze. Click a
  legend for the decklist, laid out like a deck, with **Copy list** and **Add to decks** (named like "Riven, The Exile
  9-0-2").
- **Refresh** fetches new results, from the newest cached tournament onward (one search, usually). The server also
  refreshes on its own. TopDeck only gives a player's legend with a published decklist, so places without one show
  no legend. UVS events that TopDeck also has are left out. The first UVS refreshes backfill to July 2025 a few weeks
  at a time (`npm run tournaments:uvs` runs one now). `npm run tournaments:uvs:backfill` keeps going until the backfill
  is done (`npm run tournaments:uvs:backfill -- --hours=10` stops after 10 hours; Ctrl+C stops it cleanly). It can run
  beside `npm run dev`: the server's own UVS refresh waits its turn, and the pages show new results as they're saved.
- Decklists for UVS events come from OpenRift's Meta Archive (its event pages link the UVS event; each deck page is
  fetched once and kept). Decklists come first: while any of the UVS events we have still has decklists to fetch, new
  UVS events wait (the Tournaments page shows how many are left); after that, each refresh takes a batch of UVS events
  and then their decklists. OpenRift is one person's site, so it's one request every 2 seconds, at most
  `OPENRIFT_DECKS_MAX_REQUESTS` (300) a refresh (the backfill command has no cap). A list OpenRift marks partial is kept,
  flagged as partial.
- OpenRift's own events with decklists (ones it got from somewhere other than UVS or TopDeck, such as Riot's Play
  Riftbound events site, where store events moved on 15 October 2026) are added as tournaments too, tagged
  **OpenRift**, with every player's place, record, legend and decklist. They come after the UVS decklists in each
  refresh, biggest and newest first, within the same request cap, and don't hold up new UVS events. Events TopDeck
  has (same day, name and size) and Sealed events are left out.

### Meta Breakdown

- 1 month, 6 months or all time: how many tournaments and decklists the numbers cover (and how many in the top 8).
- **Legends in the top 8** (top-8 places and wins) beside a bar chart of their domains.
- **All legends**: one row per legend from every published decklist, top 8 or not: **win rate** (match wins over
  all matches, draws included), **tournament wins**, **meta share** (its share of the decklists) and **average deck
  price** (TCGplayer and Cardmarket). Every table sorts by any column.
- Hover a legend for its card; click it for its decklists and their summed record, the legend and its most chosen
  champion, its 10 most played cards per domain ("22/22 decks, 3 copies") and its 4 most common battlefields.
- The 10 most played cards per domain, as the share of that domain's decks (decks whose legend has the domain) that
  run the card ("76% of decks"; hover for the counts), with prices, in rows that scroll sideways.

## Data and storage

Everything the app keeps lives in `data/`. The app's data is in git, so a fresh clone works without a first sync;
the UVS results (hundreds of MB once backfilled) and your own collection, decks and card groups are not (see
`.gitignore`):

| File | What it is | In git |
| --- | --- | --- |
| `cards.json`, `sets.json`, `indexes.json`, `meta.json` | The card data from the last sync, and when it ran. `raw/` holds the scraper's download. | yes |
| `openrift-prices.json` | Cached prices from OpenRift (TCGplayer market and Cardmarket low, in cents, by OpenRift printing id) and each printing's TCGplayer and Cardmarket product ids. | yes |
| `prices.json` | Cached prices from PokéWallet, for the printings OpenRift has no price for. | yes |
| `tournaments.json` | Cached TopDeck results: every player's standing and decklist, for each tournament. | yes |
| `uvs/` | Cached UVS Games results, a file per month (every player's standing and legend) with that month's rows for the Tournaments page, the Meta Breakdown and search, and `index.json` (how far back the sync has got). An older `tournaments-uvs.json` is moved in on first start. | no |
| `openrift/` | OpenRift decklists for UVS events: `state.json` (which events have them, how far it has got) and an `events/<uvs id>.json` per event (its players and every deck fetched, kept for good). | no |
| `images-zh-cn.json` | Our card id -> OpenRift's Simplified Chinese image id (the images load from OpenRift when shown). | yes |
| `decks/`, `groups/` | Your decks and card groups, one JSON file each (a name and card ids). | no |
| `collection.json` | Your collection, pet cards and showcase settings. | no |

Kept in git, applied on every sync:

- `shared/legality.json`: the ban list (Riot's feed has none), copied by hand from Riot's
  [Rules Hub](https://playriftbound.com/en-us/rules-hub/). Bans with a future date switch on by themselves.
- `shared/card-corrections.json`: fixes for mistakes in Riot's data. Some Radiance cards have the wrong domain or
  none, and a few have no type. Each fix was checked against the printed card. The sync log says when Riot has
  fixed a card itself.
- `shared/glyphs.json`: the map from card-text codes (`:rb_might:`) to Riot's icons in `client/public/glyphs/`.

While the server runs, it refreshes the cards and prices shortly after starting and then every 3 hours
(`REFRESH_INTERVAL_MINUTES`). It refreshes tournaments on start and every 6 hours (`TOURNAMENT_REFRESH_MINUTES`).
Open pages pick up new data by themselves.

## Data sources and credits

- **Cards:** Riot's public [card gallery](https://playriftbound.com/en-us/card-gallery/), downloaded by the
  [riftbound-card-data](https://github.com/Dystorted888/riftbound-card-data) scraper (a git submodule in `vendor/`).
- **Prices:** [OpenRift](https://openrift.app/developers): TCGplayer market price (USD) and Cardmarket low price (EUR) of each exact printing, promos and foils included. [PokéWallet](https://pokewallet.io) for the printings OpenRift has no price for. Store links are plain TCGplayer and Cardmarket product pages.
- **Tournaments:** [TopDeck.gg](https://topdeck.gg): tournament data by TopDeck.gg; [UVS Games](https://locator.riftbound.uvsgames.com): results from the Riftbound Gaming Network; [OpenRift](https://openrift.app/meta): decklists for UVS events.
- **Flags:** [country-flag-icons](https://www.npmjs.com/package/country-flag-icons) (MIT).

RBDB was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not
endorse or sponsor this project. TCGplayer and Cardmarket names and logos belong to their owners.
