<script setup>
// Meta Analysis (#/meta/<page>): Tournaments (the default) and Breakdown.
import { computed, defineAsyncComponent } from 'vue';
import { router } from '../tabs/router.js';

const TournamentsView = defineAsyncComponent(() => import('./TournamentsView.vue'));
const BreakdownView = defineAsyncComponent(() => import('./BreakdownView.vue'));
const page = computed(() => (router.activeSub.value === 'breakdown' ? BreakdownView : TournamentsView));
</script>

<template>
  <component :is="page" :key="router.activeSub.value || 'tournaments'" />
</template>
