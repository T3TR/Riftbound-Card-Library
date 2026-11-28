<script setup>
// A domain's symbol on an upright pill of the domain's colour (the Overview's Power Costs and Rune
// Split). The rune glyphs are a coloured circle with the white symbol on it: the circle is dropped
// and the pill drawn in its colour instead. Glyphs without that circle (Colorless) are shown as
// they are, on a grey pill.
import { computed, ref, watch } from 'vue';
import { glyphStore } from '../stores/glyphs.js';
import { DOMAIN_COLORS } from '../library/curve.js';

const props = defineProps({
  domain: { type: String, required: true },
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

const glyph = computed(() => glyphStore.domainGlyph(props.domain));
const color = computed(() => glyph.value?.color ?? DOMAIN_COLORS[props.domain] ?? DOMAIN_COLORS.Colorless);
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
  <span class="domain-pill" :style="{ '--pill': color }" role="img" :aria-label="domain" :title="domain">
    <img v-if="src" :src="src" alt="" />
  </span>
</template>
