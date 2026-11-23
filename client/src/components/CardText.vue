<script setup>
// Renders Riot's rules text with inline icons and keyword badges.
//
// The API's text is third-party HTML, so it is never injected with v-html.
// Instead it is parsed to plain text (keeping line breaks), then split into
// text, icon codes (:rb_might:) and bracketed keywords ([Assault 2]) by cards/cardText.js.
// A keyword's reminder text is taken out of the text and shown in a bubble while the
// badge is hovered or focused; keywords printed without one borrow it from another card.
import { computed } from 'vue';
import { glyphStore } from '../stores/glyphs.js';
import { keywordReminders } from '../stores/keywords.js';
import { splitCardText } from '../cards/cardText.js';
import GlyphIcon from './GlyphIcon.vue';

const props = defineProps({
  rich: { type: String, default: '' },
  plain: { type: String, default: '' },
  /** Reminder text in bubbles (true) or left in the text as printed (false) */
  reminders: { type: Boolean, default: true },
});

function richToText(rich) {
  const marked = rich
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/(p|li|ul)>/gi, '\n');
  // DOMParser builds an inert document: scripts don't run and nothing is fetched.
  const doc = new DOMParser().parseFromString(marked, 'text/html');
  return (doc.body.textContent ?? '').replace(/\n{2,}/g, '\n').trim();
}

// Text and glyph codes -> render parts (a code without an icon stays as text)
const parts = (segs) =>
  segs.map((s) => {
    if (s.type !== 'glyph') return s;
    const glyph = glyphStore.getGlyph(s.code);
    return glyph ? { type: 'glyph', glyph } : { type: 'text', value: s.code };
  });
// A word keyword gets a badge; tokens like [>] or [NO TEXT] keep the plain keyword style.
const isWord = (name) => /^[A-Za-z][A-Za-z' -]*$/.test(name) && name !== name.toUpperCase();

const segments = computed(() => {
  const text = props.rich ? richToText(props.rich) : props.plain;
  return parts(splitCardText(text, { reminders: props.reminders })).map((s) => {
    if (s.type !== 'keyword') return s;
    const reminder = props.reminders ? (s.reminder ?? keywordReminders.value.get(s.name) ?? null) : null;
    return { ...s, badge: isWord(s.name), reminder: reminder && parts(splitCardText(reminder, { reminders: false })) };
  });
});
</script>

<template>
  <p class="card-text"><template v-for="(seg, i) in segments" :key="i"><GlyphIcon
        v-if="seg.type === 'glyph'"
        :glyph="seg.glyph" /><span
        v-else-if="seg.type === 'keyword' && seg.badge"
        :class="['kw-badge', { 'has-reminder': seg.reminder }]"
        :tabindex="seg.reminder ? 0 : undefined"
        >{{ seg.value }}<span v-if="seg.reminder" class="kw-bubble" role="tooltip"><template v-for="(r, j) in seg.reminder" :key="j"><GlyphIcon
              v-if="r.type === 'glyph'"
              :glyph="r.glyph" /><template v-else>{{ r.value }}</template></template></span></span><span
        v-else-if="seg.type === 'keyword'"
        class="keyword">[{{ seg.value }}]</span><template v-else>{{ seg.value }}</template></template></p>
</template>
