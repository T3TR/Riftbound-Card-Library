<script setup>
// A tournament deck's legend: its name as TopDeck gives it ("Jinx, Loose Cannon") and,
// when it matches one of our legends, its domain icons.
import { computed } from 'vue';
import { leaderInfo } from '../tournaments/tournaments.js';
import { glyphStore } from '../stores/glyphs.js';
import GlyphIcon from './GlyphIcon.vue';
import { hoverPreview } from '../library/hoverPreview.js';

const props = defineProps({
  leader: { type: String, default: null },
  index: { type: Map, required: true }, // legendIndex(cards)
  /** Hovering a legend's name shows its card (the Tournaments page) */
  preview: { type: Boolean, default: false },
});
const at = (e) => ({ x: e.clientX, y: e.clientY });
const parts = computed(() => leaderInfo(props.leader, props.index));
</script>

<template>
  <span class="legend-label">
    <template v-if="parts.length">
      <span
        v-for="p in parts"
        :key="p.name"
        class="legend-part"
        @mouseenter="preview && p.card && hoverPreview.enter(p.card, at($event), $event.currentTarget)"
        @mousemove="preview && hoverPreview.move(at($event))"
        @mouseleave="preview && hoverPreview.leave()"
        @mousedown="preview && hoverPreview.leave()"
      >
        <span class="legend-domains" aria-hidden="true">
          <GlyphIcon v-for="d in p.card?._n.domains ?? []" :key="d" :glyph="glyphStore.domainGlyph(d)" />
        </span>
        <span class="legend-name">{{ p.name }}</span>
        <span v-if="p.card" class="visually-hidden">({{ p.card._n.domains.join(', ') }})</span>
      </span>
    </template>
    <span v-else class="muted">No deck submitted</span>
  </span>
</template>
