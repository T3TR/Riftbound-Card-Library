// Icon map from shared/glyphs.json (served at /api/glyphs).
import { reactive, readonly } from 'vue';

const state = reactive({
  glyphs: {}, // code (e.g. "rb_might") -> { file, label, kind, color }
  loaded: false,
});

async function loadGlyphs() {
  try {
    const res = await fetch('/api/glyphs');
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const map = await res.json();
    state.glyphs = map.glyphs ?? {};
  } catch (err) {
    // Icons are an enhancement: without them, codes show as plain text.
    console.warn('Could not load glyph map:', err.message);
  } finally {
    state.loaded = true;
  }
}

/** Look up a glyph by code, with or without colons (":rb_might:" or "rb_might"). */
function getGlyph(code) {
  const key = code.replace(/^:|:$/g, '');
  const entry = state.glyphs[key];
  return entry ? { code: key, ...entry, url: `/glyphs/${entry.file}` } : null;
}

/** Glyph for a domain name such as "Fury" or "Colorless". */
function domainGlyph(domain) {
  if (!domain) return null;
  return domain === 'Colorless' ? getGlyph('rb_colorless') : getGlyph(`rb_rune_${domain.toLowerCase()}`);
}

/** Glyph for a card type such as "Unit". */
function cardTypeGlyph(type) {
  return type ? getGlyph(`rb_card_type_${type.toLowerCase()}`) : null;
}

export const glyphStore = {
  state: readonly(state),
  loadGlyphs,
  getGlyph,
  domainGlyph,
  cardTypeGlyph,
};
