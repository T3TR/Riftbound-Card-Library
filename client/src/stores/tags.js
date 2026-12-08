// The tag lists (GET /api/tags): for each kind, Default (built in) and Custom (made with
// "+ New Tag", saved in data/tags.json). Until they load, the defaults alone.
import { reactive } from 'vue';
import { DEFAULT_TAGS, TAG_KIND, tagColor } from '../builder/tags.js';

const state = reactive({
  tags: Object.fromEntries(Object.entries(DEFAULT_TAGS).map(([k, list]) => [k, { Default: list, Custom: [] }])),
  loaded: false,
});

let loading = null;
/** Load the lists once (again with `force`). */
function load(force = false) {
  if (loading && !force) return loading;
  loading = fetch('/api/tags')
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`${res.status}`))))
    .then((tags) => {
      state.tags = tags;
      state.loaded = true;
    })
    .catch(() => {
      loading = null; // keep the defaults; try again next time
    });
  return loading;
}

/** Every tag of a Deck Builder kind ('decks' | 'synergies' | 'combos'): Default first, then Custom. */
function listFor(kind) {
  const t = state.tags[TAG_KIND[kind] ?? kind];
  return t ? [...(t.Default ?? []), ...(t.Custom ?? [])] : [];
}

const colorOf = (kind, name) => tagColor(listFor(kind), name);

/** Make a custom tag ({ name, color }) for a kind. @returns {Promise<{ tag?, error? }>} */
async function add(kind, tag) {
  try {
    const res = await fetch(`/api/tags/${TAG_KIND[kind] ?? kind}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(tag) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { error: body.error ?? `${res.status}` };
    state.tags = body;
    state.loaded = true;
    return { tag: listFor(kind).find((t) => t.name.toLowerCase() === tag.name.trim().toLowerCase()) ?? tag };
  } catch (err) {
    return { error: err.message };
  }
}

export const tagStore = { state, load, listFor, colorOf, add };
