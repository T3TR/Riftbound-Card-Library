<script setup>
// #/rules/<page>: the official Riftbound rules. Core Rules (the default) is the rules document
// with an index and a search; Card Legality, Erratas and Patch Notes are from the Rules Hub
// (RulesLegality.vue, RulesArticles.vue), loaded the first time one of them opens.
//
// Core Rules: on the left an index (sections > topics > base rules), on the right the rules,
// one card per base rule ("103"), closed until opened; opening one shows all of its sub-rules.
// The search takes a rule number ("144.3.c.1": that rule and the ones under it) or words (every
// rule containing them all, highlighted). A number search lives in the URL (#/rules/core/144.3),
// so "rule 318" links in the text and the Back button work.
import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import PageBar from '../components/PageBar.vue';
import RulesArticles from '../components/rules/RulesArticles.vue';
import RulesHeader from '../components/rules/RulesHeader.vue';
import RulesLegality from '../components/rules/RulesLegality.vue';
import { router } from '../tabs/router.js';
import { loadCoreRules, loadHub, rulesStore } from '../rules/store.js';
import { buildIndex, formatDate, labelOf, paraText, pickAnchor, searchRules, segmentsOf } from '../rules/rules.js';

const PAGES = [
  { id: 'core', label: 'Core Rules' },
  { id: 'legality', label: 'Card Legality' },
  { id: 'errata', label: 'Erratas' },
  { id: 'patch-notes', label: 'Patch Notes' },
];
const page = computed(() => PAGES.find((p) => p.id === router.activeSub.value) ?? PAGES[0]);

const core = computed(() => rulesStore.core);
const hub = computed(() => rulesStore.hub);
const index = computed(() => buildIndex(core.value?.rules));
const lastUpdated = computed(() => formatDate(core.value?.source?.lastUpdated || core.value?.source?.pdfLastUpdated));

// --- search ----------------------------------------------------------------------------------
const query = ref(router.activeTabId.value === 'rules' ? router.activeItem.value : '');
const result = computed(() => searchRules(index.value, query.value));
const searching = computed(() => result.value.mode !== 'all');
const terms = computed(() => (result.value.mode === 'words' ? result.value.terms : []));
const countText = computed(() => {
  const r = result.value;
  if (r.mode === 'all') return '';
  const n = r.matches.size;
  if (r.mode === 'number' && !n) return 'No such rule';
  return `${n.toLocaleString()} ${n === 1 ? 'rule' : 'rules'}${r.mode === 'number' && !r.exact ? ` (closest: ${r.target})` : ''}`;
});

// The search is kept in the URL; typing replaces the entry, links push a new one
let fromUrl = false;
watch(
  () => [router.activeTabId.value, router.activeSub.value, router.activeItem.value],
  ([tab, , item]) => {
    if (tab !== 'rules' || page.value.id !== 'core' || item === query.value) return;
    fromUrl = true;
    query.value = item;
  },
);
watch(query, (q) => {
  if (fromUrl) {
    fromUrl = false;
    scrollToTarget();
    return;
  }
  if (router.activeTabId.value !== 'rules') return;
  const hash = `#/rules/core${q.trim() ? `/${encodeURIComponent(q.trim())}` : ''}`;
  if (window.location.hash !== hash) window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
});
function goToRule(id) {
  window.location.hash = `#/rules/core/${encodeURIComponent(id)}`;
}

// --- opening base rules ----------------------------------------------------------------------
const open = ref(new Set());
const openSections = ref(new Set());
const isOpen = (id) => searching.value || open.value.has(id);
function toggle(id) {
  const next = new Set(open.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  open.value = next;
}
const allOpen = computed(() => index.value.baseById.size > 0 && open.value.size >= index.value.baseById.size);
// Expand all / Collapse all keep the reader where they were (see pickAnchor)
const barBottom = () => document.querySelector('.rules-bar')?.getBoundingClientRect().bottom ?? 0;
function setAll(on) {
  const titles = [...document.querySelectorAll('.rules-body .rules-section-title, .rules-body .rules-topic-title')].map((el) => ({ id: el.id, top: el.getBoundingClientRect().top }));
  const anchor = pickAnchor(titles, barBottom(), window.innerHeight);
  open.value = on ? new Set(index.value.baseById.keys()) : new Set();
  if (!anchor) return;
  nextTick(() => {
    const el = document.getElementById(anchor.id);
    if (el) window.scrollBy({ top: el.getBoundingClientRect().top - anchor.top, behavior: 'instant' });
  });
}

// The index sticks just under the page bar, whose height changes as it wraps
const rulesTop = ref(120);
let barObserver = null;
onMounted(() => {
  const bar = document.querySelector('.rules-bar');
  if (!bar || typeof ResizeObserver === 'undefined') return;
  barObserver = new ResizeObserver(() => (rulesTop.value = Math.round(bar.getBoundingClientRect().height) + 12));
  barObserver.observe(bar);
});
onBeforeUnmount(() => barObserver?.disconnect());
function toggleSection(id) {
  const next = new Set(openSections.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  openSections.value = next;
}

// From the index: clear any search, open the base rule and scroll to it
function jumpTo(id) {
  query.value = '';
  open.value = new Set([...open.value, id]);
  nextTick(() => document.getElementById(`rule-${id}`)?.scrollIntoView({ block: 'start' }));
}
function scrollToTarget() {
  const r = result.value;
  if (r.mode !== 'number') return;
  nextTick(() => document.getElementById(`rule-${r.target}`)?.scrollIntoView({ block: 'start' }));
}

// What the rules column shows: every section, topic and base rule, or only those with matches
const visible = computed(() => {
  const r = result.value;
  const out = [];
  for (const s of index.value.sections) {
    const topics = [];
    for (const t of s.topics) {
      const bases = r.mode === 'all' ? t.bases : t.bases.filter((b) => r.bases.has(b.id));
      if (bases.length || (r.mode === 'number' && r.matches.has(t.rule?.id))) topics.push({ ...t, bases });
    }
    if (topics.length || r.mode === 'all') out.push({ ...s, topics });
  }
  return out;
});
// The rules shown inside an open base rule: all of them, or the matches in a search
const rulesOf = (base) => (searching.value ? base.rules.filter((x) => result.value.matches.has(x.id) || result.value.context?.has(x.id)) : base.rules);

const segs = (p) => segmentsOf(p.r, terms.value);
const styleClass = (s) => ({ b: s.includes('b'), i: s.includes('i') });

onMounted(() => loadCoreRules().then(scrollToTarget).catch(() => {}));
onActivated(() => {
  if (!rulesStore.core && !rulesStore.loading) loadCoreRules().catch(() => {});
});
// The Rules Hub's pages load the first time one of them opens
watch(
  () => page.value.id,
  (id) => id !== 'core' && !rulesStore.hub && !rulesStore.hubLoading && loadHub().catch(() => {}),
  { immediate: true },
);
</script>

<template>
  <PageBar title="Rules" class="rules-bar">
    <template v-if="page.id === 'core'">
      <input v-model="query" type="search" class="search" placeholder="Search a rule number (144.3.c.1) or words…" aria-label="Search the Core Rules by rule number or words" />
      <span v-if="countText" class="collection-count" role="status">{{ countText }}</span>
      <button v-if="query" type="button" class="link-button" @click="query = ''">Clear</button>
    </template>
    <nav class="segmented builder-tabs rules-tabs" aria-label="Rules pages">
      <a v-for="p in PAGES" :key="p.id" :href="`#/rules/${p.id}`" :class="{ active: page.id === p.id }" :aria-current="page.id === p.id ? 'page' : undefined">{{ p.label }}</a>
    </nav>
    <template v-if="page.id === 'core' && core" #after>
      <span class="rules-updated">
        Last updated: <b>{{ lastUpdated }}</b>
        <a :href="core.source.pdfUrl" target="_blank" rel="noopener" title="The official Core Rules PDF">PDF ↗</a>
      </span>
    </template>
  </PageBar>

  <main class="container rules-page" :style="{ '--rules-top': `${rulesTop}px` }">
    <template v-if="page.id === 'core'">
      <RulesHeader title="Core Rules">
        <span class="rules-header-note">
          – a copy from the Rules Hub on the official <a href="https://playriftbound.com/" target="_blank" rel="noopener">PlayRiftbound</a> website
        </span>
      </RulesHeader>
      <p v-if="rulesStore.error && !core" class="error">Could not load the Core Rules: {{ rulesStore.error }}</p>
      <p v-else-if="!core" class="status">Loading the Core Rules…</p>
      <div v-else class="rules-layout">
        <!-- The index: sections open to their topics and base rules -->
        <aside class="rules-index" aria-label="Core Rules index">
          <div class="rules-index-head">
            <span>Index</span>
            <button type="button" class="link-button" @click="setAll(!allOpen)">{{ allOpen ? 'Collapse all' : 'Expand all' }}</button>
          </div>
          <ul class="rules-index-list">
            <li v-for="s in index.sections" :key="s.rule?.id ?? 'intro'">
              <button type="button" class="rules-index-section" :aria-expanded="openSections.has(s.rule?.id)" @click="toggleSection(s.rule?.id)">
                <svg class="chevron" viewBox="0 0 16 16" width="10" height="10" aria-hidden="true"><path d="M5.5 3.5 10 8l-4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
                <span class="rn">{{ s.rule?.id }}</span>
                <span>{{ s.rule?.title }}</span>
              </button>
              <ul v-if="openSections.has(s.rule?.id)" class="rules-index-topics">
                <li v-for="t in s.topics" :key="t.rule?.id ?? t.bases[0]?.id">
                  <a v-if="t.rule" class="rules-index-topic" :href="`#/rules/core/${t.rule.id}`" @click.prevent="goToRule(t.rule.id)">
                    <span class="rn">{{ t.rule.id }}</span>
                    <span>{{ t.rule.title }}</span>
                  </a>
                  <ul class="rules-index-bases">
                    <li v-for="b in t.bases" :key="b.id">
                      <a :href="`#/rules/core/${b.id}`" :class="{ current: result.mode !== 'all' && result.bases.has(b.id) }" @click.prevent="jumpTo(b.id)">
                        <span class="rn">{{ b.id }}</span>
                        <span class="rules-index-label">{{ labelOf(b.rule) }}</span>
                      </a>
                    </li>
                  </ul>
                </li>
              </ul>
            </li>
          </ul>
        </aside>

        <!-- The rules -->
        <div class="rules-panel rules-body">
          <p v-if="searching && !result.matches.size" class="status">No rules match “{{ query }}”.</p>
          <section v-for="s in visible" :key="s.rule?.id ?? 'intro'" class="rules-section">
            <h2 v-if="s.rule" :id="`rule-${s.rule.id}`" class="rules-section-title">
              <span class="rn">{{ s.rule.id }}</span>{{ s.rule.title }}
            </h2>
            <!-- Each topic (001 Golden Rule, 050 Silver Rule, ...) and its base rules in a box of its own -->
            <div v-for="t in s.topics" :key="t.rule?.id ?? t.bases[0]?.id" class="rules-topic">
              <h3 v-if="t.rule" :id="`rule-${t.rule.id}`" class="rules-topic-title">
                <span class="rn">{{ t.rule.id }}</span>{{ t.rule.title }}
              </h3>
              <article v-for="b in t.bases" :id="`rule-${b.id}`" :key="b.id" :class="['rule-card', { open: isOpen(b.id) }]">
                <button type="button" class="rule-card-head" :aria-expanded="isOpen(b.id)" :disabled="searching" @click="toggle(b.id)">
                  <svg class="chevron" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M5.5 3.5 10 8l-4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
                  <span class="rn">{{ b.id }}</span>
                  <span class="rule-card-label">{{ b.rule.title || (b.rule.p[0] ? paraText(b.rule.p[0]) : '') }}</span>
                  <span v-if="b.rules.length > 1" class="rule-card-count">{{ b.rules.length - 1 }} sub-rules</span>
                </button>
                <div v-if="isOpen(b.id)" class="rule-card-body">
                  <div
                    v-for="r in rulesOf(b)"
                    :id="r.depth ? `rule-${r.id}` : undefined"
                    :key="r.id"
                    :class="['rule-row', `depth-${Math.min(r.depth, 4)}`, { target: result.mode === 'number' && result.target === r.id, context: result.context?.has(r.id) }]"
                  >
                    <a class="rn" :href="`#/rules/core/${r.id}`" title="Link to this rule" @click.prevent="goToRule(r.id)">{{ r.id }}</a>
                    <div class="rule-text">
                      <p v-for="(p, i) in r.p" :key="i" :class="{ 'rule-example': p.ex }">
                        <template v-for="(sg, j) in segs(p)" :key="j">
                          <a v-if="sg.ref" class="rule-ref" :class="styleClass(sg.s)" :href="`#/rules/core/${sg.ref}`" @click.prevent="goToRule(sg.ref)"><mark v-if="sg.mark">{{ sg.t }}</mark><template v-else>{{ sg.t }}</template></a>
                          <mark v-else-if="sg.mark" :class="styleClass(sg.s)">{{ sg.t }}</mark>
                          <span v-else-if="sg.s" :class="styleClass(sg.s)">{{ sg.t }}</span>
                          <template v-else>{{ sg.t }}</template>
                        </template>
                      </p>
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </section>
        </div>
      </div>
    </template>

    <template v-else>
      <p v-if="rulesStore.hubError && !hub" class="error">Could not load the Rules Hub: {{ rulesStore.hubError }}</p>
      <p v-else-if="!hub" class="status">Loading the {{ page.label }}…</p>
      <RulesLegality v-else-if="page.id === 'legality'" :lists="hub.legality" :hub-url="hub.hubUrl" />
      <RulesArticles v-else :key="page.id" :articles="page.id === 'errata' ? hub.errata : hub.patchNotes" :page="page.id" :title="page.label" :current="router.activeItem.value" />
    </template>
  </main>
</template>
