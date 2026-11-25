<script setup>
// Renders Riot's rules text the way the printed cards do: inline icons, keyword labels
// in the card's colours and shapes, and reminder text "( ... )" in italics.
//
// The API's text is third-party HTML, so it is never injected with v-html.
// Instead it is parsed to plain text (keeping line breaks), then split into
// text, icon codes (:rb_might:) and bracketed keywords ([Assault 2]) by cards/cardText.js.
// Hovering or focusing a keyword shows what it means (cards/keywords.js); a keyword the
// list doesn't cover borrows the reminder text another card prints for it.
import { computed } from 'vue';
import { glyphStore } from '../stores/glyphs.js';
import { keywordReminders } from '../stores/keywords.js';
import { splitCardText, splitReminderRuns } from '../cards/cardText.js';
import { keywordInfo } from '../cards/keywords.js';
import GlyphIcon from './GlyphIcon.vue';

const props = defineProps({
  rich: { type: String, default: '' },
  plain: { type: String, default: '' },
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
    return glyph ? { ...s, glyph } : { ...s, type: 'text', value: s.code };
  });
// A word keyword gets a label; tokens like [>] or [NO TEXT] keep the plain keyword style.
const isWord = (name) => /^[A-Za-z][A-Za-z' -]*$/.test(name) && name !== name.toUpperCase();

function keyword(seg) {
  const info = keywordInfo(seg.value);
  const text = info.text ?? keywordReminders.value.get(seg.name) ?? null;
  return { ...seg, badge: isWord(seg.name), info, tip: text && parts(splitCardText(text, { reminders: false })) };
}

const segments = computed(() => {
  const text = props.rich ? richToText(props.rich) : props.plain;
  const segs = splitReminderRuns(text).flatMap((run) =>
    parts(splitCardText(run.text, { reminders: false })).map((s) =>
      s.type === 'keyword' ? { ...keyword(s), rem: run.reminder } : { ...s, rem: run.reminder },
    ),
  );
  // "[Level 3][>]": the arrow is printed as the label's pointed end, not as its own token
  return segs.filter((s, i) => {
    const prev = segs[i - 1];
    if (s.type !== 'keyword' || s.value !== '>' || !prev?.badge) return true;
    prev.info = { ...prev.info, shape: 'arrow' };
    return false;
  });
});
</script>

<template>
  <p class="card-text"><template v-for="(seg, i) in segments" :key="i"><GlyphIcon
        v-if="seg.type === 'glyph'"
        :glyph="seg.glyph" /><span
        v-else-if="seg.type === 'keyword' && seg.badge"
        :class="['kw-wrap', { 'has-tip': seg.tip }]"
        :tabindex="seg.tip ? 0 : undefined"
        ><span :class="['kw', `kw-${seg.info.shape}`, `kw-${seg.info.color}`]"><span class="kw-text">{{ seg.value }}</span></span><span
          v-if="seg.tip"
          class="kw-bubble"
          role="tooltip"><span class="kw-bubble-head"><span class="kw-bubble-name">{{ seg.info.name }}</span><span v-if="seg.info.kind" class="kw-bubble-kind">{{ seg.info.kind }}</span></span><template v-for="(r, j) in seg.tip" :key="j"><GlyphIcon
              v-if="r.type === 'glyph'"
              :glyph="r.glyph" /><template v-else>{{ r.value }}</template></template></span></span><span
        v-else-if="seg.type === 'keyword'"
        :class="['keyword', { reminder: seg.rem }]">[{{ seg.value }}]</span><span
        v-else-if="seg.rem"
        class="reminder">{{ seg.value }}</span><template v-else>{{ seg.value }}</template></template></p>
</template>
