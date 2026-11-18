<script setup>
// The app's navigation: a thin strip on the left edge with three centred dots. Hovering
// it (or focusing it) opens the nav over the page; it closes shortly after the pointer
// leaves, unless focus is inside, and Escape closes it.
//
// It drills down (see nav/tree.js): RBDB > Cards | Library > Decks | Groupings >
// Combos | Synergies, with breadcrumbs back up. Decks, Combos and Synergies are
// searchable lists: "+ Add new" first, then the saved items; picking one opens it.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { router } from '../tabs/router.js';
import { deckStore, pendingRename, synergyStore } from '../stores/library.js';
import { crumbs, itemHref, nodeAt, pathForRoute, typeOfList } from '../nav/tree.js';

const CLOSE_DELAY_MS = 300;

const root = ref(null);
const open = ref(false);
const path = ref([]);
const query = ref('');
let closeTimer = 0;

const level = computed(() => nodeAt(path.value) ?? nodeAt([]));
const trail = computed(() => crumbs(path.value));

function show() {
  clearTimeout(closeTimer);
  if (open.value) return;
  open.value = true;
  path.value = pathForRoute(router.activeTabId.value, router.activeSub.value);
  query.value = '';
  deckStore.refreshList().catch(() => {});
  synergyStore.refreshList().catch(() => {});
}
function hide({ refocus = false } = {}) {
  clearTimeout(closeTimer);
  open.value = false;
  if (refocus) root.value?.querySelector('.side-nav-strip')?.focus();
}
function hideSoon() {
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => {
    if (!root.value?.contains(document.activeElement) || document.activeElement === root.value?.querySelector('.side-nav-strip')) hide();
  }, CLOSE_DELAY_MS);
}
function onFocusOut(e) {
  if (!root.value?.contains(e.relatedTarget)) hideSoon();
}
onBeforeUnmount(() => clearTimeout(closeTimer));

async function go(to) {
  path.value = to;
  query.value = '';
  await nextTick();
  focusFirst();
}
function focusFirst() {
  root.value?.querySelector('.side-nav-panel [data-nav-item]')?.focus();
}

// --- lists ------------------------------------------------------------------------------------
const items = computed(() => {
  const list = level.value.list;
  if (!list) return [];
  const all =
    list === 'decks'
      ? deckStore.state.list
      : synergyStore.state.list.filter((s) => (list === 'combos' ? s.type === 'combo' : s.type !== 'combo'));
  const q = query.value.trim().toLowerCase();
  return q ? all.filter((x) => x.name.toLowerCase().includes(q)) : all;
});
const isCurrent = (list, id) => router.activeTabId.value === 'library' && router.activeSub.value === list && router.activeItem.value === id;

function openItem(list, id) {
  window.location.hash = itemHref(list, id);
  hide();
}
async function addNew(node) {
  const store = node.list === 'decks' ? deckStore : synergyStore;
  const created = await store.create(`New ${node.noun}`, node.list === 'decks' ? {} : { type: typeOfList(node.list) });
  if (!created) return;
  pendingRename.value = created.id;
  openItem(node.list, created.id);
}

// Close when the page changes underneath (e.g. the browser's back button)
watch(() => [router.activeTabId.value, router.activeSub.value, router.activeItem.value], () => open.value && hide());

// --- keyboard: arrows move between the panel's items -------------------------------------------
function onKey(e) {
  if (e.key === 'Escape' && open.value) {
    e.preventDefault();
    hide({ refocus: true });
    return;
  }
  if (!open.value && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') && e.target.classList.contains('side-nav-strip')) {
    e.preventDefault();
    show();
    nextTick(focusFirst);
    return;
  }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const all = [...(root.value?.querySelectorAll('.side-nav-panel [data-nav-item]') ?? [])];
  const at = all.indexOf(document.activeElement);
  if (!all.length) return;
  e.preventDefault();
  all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus();
}
</script>

<template>
  <nav
    ref="root"
    :class="['side-nav', { open }]"
    aria-label="Main"
    @mouseenter="show"
    @mouseleave="hideSoon"
    @focusin="show"
    @focusout="onFocusOut"
    @keydown="onKey"
  >
    <button type="button" class="side-nav-strip" :aria-expanded="open ? 'true' : 'false'" aria-label="Navigation" @click="show()">
      <span class="side-nav-dots" aria-hidden="true"><i /><i /><i /></span>
    </button>

    <div v-if="open" class="side-nav-panel">
      <a class="side-nav-brand" href="#/cards" data-nav-item title="RBDB: Riftbound Database" @click="hide()">RBDB</a>

      <ol v-if="path.length" class="side-nav-crumbs" aria-label="Breadcrumbs">
        <li v-for="(c, i) in trail" :key="c.id">
          <button v-if="i < trail.length - 1" type="button" class="crumb" data-nav-item @click="go(c.path)">{{ c.label }}</button>
          <span v-else class="crumb current" aria-current="location">{{ c.label }}</span>
        </li>
      </ol>

      <!-- A level with children: links and drill-downs -->
      <ul v-if="level.children" class="side-nav-list">
        <li v-for="node in level.children" :key="node.id">
          <a
            v-if="node.href"
            :href="node.href"
            :class="['side-nav-item', { active: router.activeTabId.value === node.id }]"
            :aria-current="router.activeTabId.value === node.id ? 'page' : undefined"
            data-nav-item
            @click="hide()"
          >
            {{ node.label }}
          </a>
          <button
            v-else
            type="button"
            :class="['side-nav-item', 'drill', { active: path.length === 0 && router.activeTabId.value === node.id }]"
            data-nav-item
            @click="go([...path, node.id])"
          >
            {{ node.label }} <span class="chevron" aria-hidden="true">›</span>
          </button>
        </li>
      </ul>

      <!-- A list level: search, + Add new, then the saved items -->
      <div v-else-if="level.list" class="side-nav-listing">
        <input
          v-model="query"
          type="search"
          class="side-nav-search"
          :placeholder="`Search ${level.label.toLowerCase()}…`"
          :aria-label="`Search ${level.label.toLowerCase()}`"
          data-nav-item
        />
        <ul class="side-nav-list">
          <li>
            <button type="button" class="side-nav-item add" data-nav-item @click="addNew(level)">+ Add new</button>
          </li>
          <li v-for="x in items" :key="x.id">
            <a
              :href="itemHref(level.list, x.id)"
              :class="['side-nav-item', { active: isCurrent(level.list, x.id) }]"
              :aria-current="isCurrent(level.list, x.id) ? 'page' : undefined"
              data-nav-item
              @click.prevent="openItem(level.list, x.id)"
            >
              <span class="side-nav-name">{{ x.name }}</span>
              <small class="side-nav-meta">{{ x.cardCount }}</small>
            </a>
          </li>
          <li v-if="!items.length" class="side-nav-empty">{{ query ? 'No matches' : `No ${level.label.toLowerCase()} yet` }}</li>
        </ul>
      </div>
    </div>
  </nav>
</template>
