<script setup>
// One tag, drawn from its colour (a hex code from the tag lists): a border in the colour, a
// tinted background and lighter text. As a toggle (`toggle`), it is grey until switched on.
import { computed } from 'vue';
import { tagStyle } from '../builder/tags.js';

const props = defineProps({
  name: { type: String, required: true },
  color: { type: String, default: '' },
  toggle: { type: Boolean, default: false },
  on: { type: Boolean, default: false },
});
defineEmits(['click']);
const lit = computed(() => Boolean(props.color) && (!props.toggle || props.on));
</script>

<template>
  <button
    v-if="toggle"
    type="button"
    :class="['b-tag', 'b-tag-toggle', on ? (lit ? 'tinted' : 'on') : 'off']"
    :style="lit ? tagStyle(color) : undefined"
    :aria-pressed="on"
    @click="$emit('click')"
  >
    {{ name }}
  </button>
  <span v-else :class="['b-tag', { tinted: lit }]" :style="lit ? tagStyle(color) : undefined">{{ name }}</span>
</template>
