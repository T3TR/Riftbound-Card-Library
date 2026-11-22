// Card images in other languages (the Collection's Language), from /api/languages: the
// languages a copy can be in and, per language, our card id -> OpenRift image id. Loaded once.
// The images load from OpenRift when shown; a card without one keeps its English image.
import { shallowRef } from 'vue';

const EN_ONLY = { loaded: false, base: '', credit: null, languages: [{ code: 'en', label: 'English', tag: null }], images: {} };
const state = shallowRef(EN_ONLY);
let loading = null;

/** Load once (safe to call again); English only if it fails. */
function load() {
  loading ??= fetch('/api/languages')
    .then((r) => (r.ok ? r.json() : null))
    .then((body) => {
      if (body?.languages?.length) state.value = { loaded: true, ...body };
    })
    .catch(() => {});
  return loading;
}

/** A language's { code, label, tag }, or null. */
const info = (code) => state.value.languages.find((l) => l.code === code) ?? null;

/** The image URL of a printing in a language (400 px wide), or null when there's none (or for English). */
function imageFor(id, lang, size = '400w') {
  if (!lang || lang === 'en') return null;
  const imageId = state.value.images?.[lang]?.[id];
  return imageId ? `${state.value.base}${imageId}-${size}.webp` : null;
}

export const languageStore = { state, load, info, imageFor };
