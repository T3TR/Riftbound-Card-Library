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
  src/index.js         API routes: /api/cards, /api/sets, /api/indexes, /api/meta, POST /api/sync
samples/riftcodex/     Example API responses, for reference
```

## Adding a filter

Create `client/src/filters/myFilter.js` exporting `{ id, label, test(card, value) }`, then add it to the `filters` array in `client/src/filters/index.js`.
