<script setup>
// The badge row over a card image, left to right: BANNED (where legality applies), FOIL (on a
// rainbow sheen), then the printing codes SIG, OVN, ALT (and PRM), then a count tag (×N
// printings in the grid, or copies in a deck).
// The Collection passes `bubbles` instead of a count: quantity bubbles (e.g. ×2, and FOIL ×1
// for foil copies) shown larger, under the tag row (or in the corner when there are no tags).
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
const hasTags = computed(() => banned.value || props.card._foil || codes.value.length);
const showCount = computed(() => !props.bubbles && props.count > 1);
</script>

<template>
  <span v-if="bubbles?.length" class="variant-stack">
    <span v-if="hasTags" class="variant-labels">
      <span v-if="banned" class="variant-label banned-label" title="Banned in Standard Constructed">BANNED</span>
      <span v-if="card._foil" class="variant-label foil-label" title="Foil">FOIL</span>
      <span v-for="code in codes" :key="code" class="variant-label">{{ code }}</span>
    </span>
    <span class="qty-bubbles">
      <span v-for="b in bubbles" :key="b.label" :class="['qty-bubble', { foil: b.foil }]" :title="b.title || undefined">{{ b.label }}</span>
    </span>
  </span>
  <span v-else-if="hasTags || showCount" class="variant-labels">
    <span v-if="banned" class="variant-label banned-label" title="Banned in Standard Constructed">BANNED</span>
    <span v-if="card._foil" class="variant-label foil-label" title="Foil">FOIL</span>
    <span v-for="code in codes" :key="code" class="variant-label">{{ code }}</span>
    <span v-if="showCount" class="variant-label printing-badge" :title="countTitle || undefined">×{{ count }}</span>
  </span>
</template>
