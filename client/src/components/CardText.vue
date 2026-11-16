<script setup>
// Renders Riot's rules text with inline icons.
//
// The API's text is third-party HTML, so it is never injected with v-html.
// Instead it is parsed to plain text (keeping line breaks), then split into
// text, icon codes (:rb_might:) and bracketed keywords ([Assault 2]).
import { computed } from 'vue';
import { glyphStore } from '../stores/glyphs.js';
import GlyphIcon from './GlyphIcon.vue';

const props = defineProps({
  rich: { type: String, default: '' },
  plain: { type: String, default: '' },
});

const TOKEN = /(:rb_[a-z0-9_]+:)|(\[[^\]\n]+\])/g;

function richToText(rich) {
  const marked = rich
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/(p|li|ul)>/gi, '\n');
  // DOMParser builds an inert document: scripts don't run and nothing is fetched.
  const doc = new DOMParser().parseFromString(marked, 'text/html');
  return (doc.body.textContent ?? '').replace(/\n{2,}/g, '\n').trim();
}

const segments = computed(() => {
  const text = props.rich ? richToText(props.rich) : props.plain;
  const out = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > last) out.push({ type: 'text', value: text.slice(last, m.index) });
    if (m[1]) {
      const glyph = glyphStore.getGlyph(m[1]);
      out.push(glyph ? { type: 'glyph', glyph } : { type: 'text', value: m[1] });
    } else {
      out.push({ type: 'keyword', value: m[2] });
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ type: 'text', value: text.slice(last) });
  return out;
});
</script>

<template>
  <p class="card-text"><template v-for="(seg, i) in segments" :key="i"><GlyphIcon
        v-if="seg.type === 'glyph'"
        :glyph="seg.glyph" /><span
        v-else-if="seg.type === 'keyword'"
        class="keyword">{{ seg.value }}</span><template v-else>{{ seg.value }}</template></template></p>
</template>
