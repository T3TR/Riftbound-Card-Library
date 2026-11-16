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
| `npm start`     | Runs the API only; also serves `client/dist` if it has been built   |

## Project layout

```
client/                Vue 3 + Vite frontend
  src/stores/cards.js  Reactive card store (loads /api/cards once)
  src/filters/         One file per filter, registered in filters/index.js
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

## Adding a filter

Create `client/src/filters/myFilter.js` exporting `{ id, label, test(card, value) }`, then add it to the `filters` array in `client/src/filters/index.js`.

## Legal

Riftbound Card Library was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.
