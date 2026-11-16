<script setup>
// One Riftbound glyph at text height.
// White-only glyphs (might, exhaust, artist, card types) are drawn as a CSS mask
// filled with currentColor, so they follow the text colour on any background.
import { computed } from 'vue';

const props = defineProps({
  glyph: { type: Object, required: true }, // from glyphStore.getGlyph()
});

const MONO_KINDS = new Set(['stat', 'action', 'card_type', 'misc']);
const isMono = computed(() => MONO_KINDS.has(props.glyph.kind));
const maskStyle = computed(() => ({ '--glyph-url': `url("${props.glyph.url}")` }));
</script>

<template>
  <span
    v-if="isMono"
    class="glyph glyph-mono"
    role="img"
    :aria-label="glyph.label"
    :title="glyph.label"
    :style="maskStyle"
  />
  <img v-else class="glyph" :src="glyph.url" :alt="glyph.label" :title="glyph.label" />
</template>
