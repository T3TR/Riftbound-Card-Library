<script setup>
defineProps({
  modes: { type: Array, required: true }, // [{ value, label }]
  mode: { type: String, required: true },
  label: { type: String, required: true },
  vertical: { type: Boolean, default: false }, // stack the options top to bottom
});
defineEmits(['update']);
</script>

<template>
  <div :class="['mode-switch', { vertical }]" role="radiogroup" :aria-label="`${label} match mode`">
    <button
      v-for="m in modes"
      :key="m.value"
      type="button"
      role="radio"
      :aria-checked="mode === m.value"
      :class="{ active: mode === m.value }"
      @click="$emit('update', m.value)"
    >
      {{ m.label }}
    </button>
  </div>
</template>
