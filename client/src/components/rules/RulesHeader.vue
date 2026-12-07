<script setup>
// The header bar over each Rules page's content: its title on the left, then anything in the
// default slot (a note, or sub-tabs), and the `end` slot on the far right (a last-updated date).
defineProps({ title: { type: String, required: true } });
</script>

<template>
  <header class="rules-header">
    <h2 class="rules-header-title">{{ title }}</h2>
    <slot />
    <div v-if="$slots.end" class="rules-header-end"><slot name="end" /></div>
  </header>
</template>
