<script setup>
// A small red flag: a deck section or rule that needs attention.
defineProps({
  title: { type: String, default: '' },
});
</script>

<template>
  <svg class="flag-icon" viewBox="0 0 16 16" width="14" height="14" :role="title ? 'img' : undefined" :aria-label="title || undefined" :aria-hidden="title ? undefined : 'true'">
    <title v-if="title">{{ title }}</title>
    <path d="M3.5 1.5v13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
    <path d="M4.3 2.2h8.2l-2 3.3 2 3.3H4.3z" fill="currentColor" />
  </svg>
</template>
