<script setup>
// A domain's symbol on an upright pill of the domain's colour (the Overview's Power Costs and Rune
// Split, the Edit tab's costs). The rune glyphs are a coloured circle with the white symbol on it:
// the circle is dropped and the pill drawn in its colour instead. Glyphs without that circle
// (Colorless) are shown as they are, on a grey pill.
// `domains` with two (a hybrid power symbol): one pill split straight down the middle, the
// first domain (in domain order) on the left and the second on the right, with Riot's
// power symbol (the rainbow rune) in white on it.
import { computed, ref, watch } from 'vue';
import { glyphStore } from '../stores/glyphs.js';
import { DOMAIN_COLORS } from '../library/curve.js';
import { DOMAIN_ORDER } from '../filters/normalize.js';

const props = defineProps({
  domain: { type: String, default: '' },
  /** One or two domains (two: a hybrid pill) */
  domains: { type: Array, default: null },
});

// The glyph files are the app's own (public/glyphs); one symbol-only copy per file
const symbols = new Map(); // url -> Promise<data URL>
const CIRCLE = /<path d="M12 24C18\.6274[^"]*"[^>]*\/>/;
function symbolOf(url) {
  if (!symbols.has(url)) {
    symbols.set(
      url,
      fetch(url)
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
        .then((svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(CIRCLE, ''))}`)
        .catch(() => url),
    );
  }
  return symbols.get(url);
}

const rank = (d) => (DOMAIN_ORDER.includes(d) ? DOMAIN_ORDER.indexOf(d) : DOMAIN_ORDER.length);
const list = computed(() => (props.domains?.length ? [...props.domains].sort((a, b) => rank(a) - rank(b)) : [props.domain || 'Colorless']));
const hybrid = computed(() => list.value.length > 1);
const colorOf = (d) => glyphStore.domainGlyph(d)?.color ?? DOMAIN_COLORS[d] ?? DOMAIN_COLORS.Colorless;
const glyph = computed(() => (hybrid.value ? null : glyphStore.domainGlyph(list.value[0])));
const power = computed(() => (hybrid.value ? glyphStore.getGlyph('rb_rune_rainbow') : null));
const style = computed(() =>
  hybrid.value
    ? { '--pill': `linear-gradient(to right, ${colorOf(list.value[0])} 50%, ${colorOf(list.value[1])} 50%)`, '--symbol': power.value ? `url("${power.value.url}")` : 'none' }
    : { '--pill': colorOf(list.value[0]) },
);
const name = computed(() => (hybrid.value ? `${list.value.join('/')} (hybrid)` : list.value[0]));
const src = ref(null);
watch(
  glyph,
  async (g) => {
    src.value = null;
    if (g) src.value = await symbolOf(g.url);
  },
  { immediate: true },
);
</script>

<template>
  <span :class="['domain-pill', { 'domain-pill-hybrid': hybrid }]" :style="style" role="img" :aria-label="name" :title="name">
    <span v-if="hybrid" class="domain-pill-power" aria-hidden="true"></span>
    <img v-else-if="src" :src="src" alt="" />
  </span>
</template>
