<script setup>
// The badge row over a card image, left to right: BANNED (where legality applies), then the
// printing codes SIG, OVN, ALT (and PRM), then the language of a copy not in English (e.g. ZH, the
// collection), then a count tag (×N printings in the grid, or copies in a deck). Foil copies have
// no badge: they shimmer (the foil-shimmer class on the image).
// The Collection passes `bubbles` instead of a count: a round quantity bubble (×1, ×2, ...)
// under the tag row (or in the corner when there are no tags).
import { computed } from 'vue';
import { badgeCodes } from '../filters/printings.js';

const props = defineProps({
  card: { type: Object, required: true },
  count: { type: Number, default: 0 }, // shown as ×N when above 1
  countTitle: { type: String, default: '' },
  legality: { type: Boolean, default: true }, // the BANNED badge (off in the collection)
  bubbles: { type: Array, default: null }, // [{ label, foil, title }] (the collection's quantities)
});
const codes = computed(() => (props.card._n.isVariant && !props.card._n.isBase ? badgeCodes(props.card) : []));
const banned = computed(() => props.legality && props.card._n.banned);
const hasTags = computed(() => banned.value || codes.value.length || props.card._langTag);
const showCount = computed(() => !props.bubbles && props.count > 1);
</script>

<template>
  <span v-if="bubbles?.length" class="variant-stack">
    <span v-if="hasTags" class="variant-labels">
      <span v-if="banned" class="variant-label banned-label" title="Banned in Standard Constructed">BANNED</span>
      <span v-for="code in codes" :key="code" class="variant-label">{{ code }}</span>
      <span v-if="card._langTag" class="variant-label lang-label" :title="`Language: ${card._lang}`">{{ card._langTag }}</span>
    </span>
    <span class="qty-bubbles">
      <span v-for="b in bubbles" :key="b.label" class="qty-bubble" :title="b.title || undefined">{{ b.label }}</span>
    </span>
  </span>
  <span v-else-if="hasTags || showCount" class="variant-labels">
    <span v-if="banned" class="variant-label banned-label" title="Banned in Standard Constructed">BANNED</span>
    <span v-for="code in codes" :key="code" class="variant-label">{{ code }}</span>
    <span v-if="card._langTag" class="variant-label lang-label" :title="`Language: ${card._lang}`">{{ card._langTag }}</span>
    <span v-if="showCount" class="variant-label printing-badge" :title="countTitle || undefined">×{{ count }}</span>
  </span>
</template>
