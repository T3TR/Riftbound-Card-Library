<script setup>
// #/meta/<page>: Tournaments (the default) and Meta Breakdown, each a top-level side nav entry.
import { computed, defineAsyncComponent } from 'vue';
import { router } from '../tabs/router.js';

const TournamentsView = defineAsyncComponent(() => import('./TournamentsView.vue'));
const BreakdownView = defineAsyncComponent(() => import('./BreakdownView.vue'));
const page = computed(() => (router.activeSub.value === 'breakdown' ? BreakdownView : TournamentsView));
</script>

<template>
  <!-- Both pages stay alive when switching between them (and away and back): no reload, no re-render -->
  <KeepAlive>
    <component :is="page" :key="router.activeSub.value || 'tournaments'" />
  </KeepAlive>
</template>
