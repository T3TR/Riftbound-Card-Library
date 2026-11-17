# Riftbound Card Library

A personal web app for searching and filtering the Riftbound card database, built with Vue and Node.js.

Card data comes from the public [Riftcodex API](https://api.riftcodex.com/docs) and is cached locally in `data/`.

## Requirements

- Node.js 20 or newer

## Setup

```bash
npm install
npm run sync   # download every card from Riftcodex into data/
npm run dev    # API on http://localhost:3001, app on http://localhost:5173
```

Open http://localhost:5173. The **Sync now** button in the header re-downloads the card data.

If `data/` is missing when the server starts, it syncs automatically.

## Scripts

| Command         | What it does                                                        |
| --------------- | ------------------------------------------------------------------- |
| `npm run dev`   | Runs the Express API and the Vite dev server together               |
| `npm run sync`  | Re-downloads cards, sets and index lists from Riftcodex into `data/` |
| `npm run glyphs:refresh` | Re-downloads every icon from Riot's CDN and updates `shared/glyphs.json` |
| `npm run build` | Builds the Vue client into `client/dist`                            |
| `npm test`      | Runs the filter unit tests (Vitest)                                 |
| `npm start`     | Runs the API only; also serves `client/dist` if it has been built   |

## Project layout

```
client/                Vue 3 + Vite frontend
  src/stores/cards.js  Reactive card store (loads /api/cards once)
  src/filters/         One file per filter, registered in filters/index.js (+ filters.test.js)
  src/sorting.js       Sort options
  src/urlState.js      Filter/sort state <-> URL query string
  src/components/      Header, card grid, detail panel
server/                Express API
  src/riftcodex.js     Riftcodex API client
  src/sync.js          Writes data/cards.json, sets.json, indexes.json, meta.json
  src/glyphs.js        Icon check against Riot's CDN (startup + npm run glyphs:refresh)
  src/index.js         API routes: /api/cards, /api/sets, /api/indexes, /api/meta, /api/glyphs, POST /api/sync
shared/glyphs.json     Icon map: card-text code -> local SVG, label, kind, colour
client/public/glyphs/  Riot's official icon SVGs
samples/riftcodex/     Example API responses, for reference
```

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

## Filters

The filter panel is always visible: beside the grid on desktop, above it on phones. It filters by:
- **Domain:** rune icons you toggle on and off, with Includes / Exactly stacked to their left. Hover or focus an icon to see its name. **Includes** finds cards that have every selected domain, so Fury also finds Fury/Chaos cards. **Exactly** finds cards whose domains are exactly the selected ones, so Fury finds only mono-Fury cards.
- **Type, Supertype, Rarity, Set, Keyword and Tag:** multi-select dropdowns. Keyword and Tag have a search box, and Keyword has Any of / All of.
- **Cost and Might (Energy, Might, Power):** one row each, with three stacked operator buttons (=, ≥, ≤) and a number counter (− / +, or type a number). The filter is off while the counter is empty.
- **Printings:** printings are always grouped, so the grid shows one tile per card with a ×N badge and the detail panel lists every printing. The Printings dropdown makes alternate art, overnumbered, signature and promo-set (PR, OPP, JDG) printings eligible; they're excluded by default.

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

Riftbound Card Library was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.
