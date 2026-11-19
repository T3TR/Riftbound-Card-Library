<script setup>
// The badge row over a card image: BANNED, then printing codes (ALT, SIG, OVN) for
// variant printings, FOIL (on a rainbow sheen) for foil copies in the collection, then a
// count (×N printings in the grid, or copies in a deck).
import { computed } from 'vue';
import { printingCodes } from '../filters/printings.js';

const props = defineProps({
  card: { type: Object, required: true },
  count: { type: Number, default: 0 }, // shown as ×N when above 1
  countTitle: { type: String, default: '' },
  legality: { type: Boolean, default: true }, // the BANNED badge (off in the collection)
});
const codes = computed(() => (props.card._n.isVariant && !props.card._n.isBase ? printingCodes(props.card) : []));
</script>

<template>
  <span v-if="(legality && card._n.banned) || codes.length || count > 1 || card._foil" :class="['variant-labels', { foil: card._foil }]">
    <span v-if="legality && card._n.banned" class="variant-label banned-label" title="Banned in Standard Constructed">BANNED</span>
    <span v-for="code in codes" :key="code" class="variant-label">{{ code }}</span>
    <span v-if="card._foil" class="variant-label foil-label" title="Foil copies">FOIL</span>
    <span v-if="count > 1" class="variant-label printing-badge" :title="countTitle || undefined">×{{ count }}</span>
  </span>
</template>
