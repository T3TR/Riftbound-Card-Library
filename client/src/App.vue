<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { cardStore } from './stores/cards.js';
import { glyphStore } from './stores/glyphs.js';
import { applyFilters } from './filters/index.js';
import AppHeader from './components/AppHeader.vue';
import CardGrid from './components/CardGrid.vue';
import CardDetail from './components/CardDetail.vue';

const { state } = cardStore;

const filterValues = reactive({ text: '' });
const selected = ref(null);

const visibleCards = computed(() => applyFilters(state.cards, filterValues));

onMounted(() => {
  cardStore.loadCards();
  glyphStore.loadGlyphs();
});
</script>

<template>
  <AppHeader
    :card-count="state.cards.length"
    :synced-at="state.meta?.syncedAt"
    :syncing="state.syncing"
    @sync="cardStore.syncNow"
  />

  <main class="container">
    <div class="toolbar">
      <input
        v-model="filterValues.text"
        class="search"
        type="search"
        placeholder="Search card names and text…"
        aria-label="Search cards"
      />
      <span class="result-count">{{ visibleCards.length }} shown</span>
    </div>

    <p v-if="state.error" class="error">{{ state.error }}</p>
    <p v-else-if="state.loading && !state.cards.length" class="status">Loading cards…</p>
    <p v-else-if="!visibleCards.length" class="status">No cards match.</p>

    <CardGrid :cards="visibleCards" @select="selected = $event" />
  </main>

  <footer class="app-footer">
    <div class="container">
      Riftbound Card Library was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by
      Riot Games. Riot Games does not endorse or sponsor this project.
    </div>
  </footer>

  <CardDetail v-if="selected" :card="selected" @close="selected = null" />
</template>
