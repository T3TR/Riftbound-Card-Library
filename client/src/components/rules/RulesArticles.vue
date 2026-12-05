<script setup>
// Erratas (#/rules/errata/<set>) and Patch Notes (#/rules/patch-notes/<set>): the Rules Hub's
// articles, one sub-tab each in the hub's order (Origins, Spiritforged, ... / Core Rules,
// Spiritforged, ...), the first by default. The article HTML was cut down to plain markup on the
// server (headings, paragraphs, lists, bold, italics, links, images), so it's shown as it is.
import { computed } from 'vue';
import { formatDate } from '../../rules/rules.js';
import RulesHeader from './RulesHeader.vue';

const props = defineProps({
  articles: { type: Array, required: true },
  page: { type: String, required: true }, // "errata" or "patch-notes"
  title: { type: String, required: true }, // "Erratas" or "Patch Notes"
  current: { type: String, default: '' }, // the open article's id
});
const article = computed(() => props.articles.find((a) => a.id === props.current) ?? props.articles[0] ?? null);
</script>

<template>
  <div class="rules-articles">
    <RulesHeader :title="title">
    <nav class="segmented builder-tabs rules-subtabs" :aria-label="page === 'errata' ? 'Errata by set' : 'Patch notes by set'">
      <a
        v-for="a in articles"
        :key="a.id"
        :href="`#/rules/${page}/${a.id}`"
        :class="{ active: article?.id === a.id }"
        :aria-current="article?.id === a.id ? 'page' : undefined"
        >{{ a.label }}</a
      >
    </nav>
    </RulesHeader>
    <article v-if="article" class="rules-panel rules-article">
      <header class="rules-article-head">
        <h2 class="rules-panel-title">{{ article.title }}</h2>
        <p class="status">
          <template v-if="article.publishedAt">Published {{ formatDate(article.publishedAt) }} · </template>
          <a :href="article.url" target="_blank" rel="noopener">Read on the official site ↗</a>
        </p>
      </header>
      <p v-if="!article.html" class="status">This article couldn't be read from the official site yet.</p>
      <!-- eslint-disable-next-line vue/no-v-html -- cleaned to plain markup on the server (rulesHub.js) -->
      <div v-else class="rules-article-body" v-html="article.html" />
    </article>
    <p v-else class="status">No articles found on the Rules Hub.</p>
  </div>
</template>
