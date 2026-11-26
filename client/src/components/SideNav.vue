<script setup>
// The app's navigation: a thin strip on the left edge with three centred dots. Hovering
// it (or focusing it) opens the nav over the page, and the strip moves to the panel's inner
// (right) edge, with any scrollbar just left of it; it closes shortly after the pointer
// leaves, unless focus is inside, and Escape closes it.
//
// Inside, accordion menus (see nav/tree.js): Cards, and Library, which opens below
// itself to Decks and Groups; Groups opens to Combos and Synergies. Decks, Combos and
// Synergies open to a search box, "+ Add new" and the saved items (scrolling when
// long). Several sections can be open at once; the open ones are remembered for the
// session, and the path to the current page opens by itself.
import { computed, onBeforeUnmount, provide, reactive, ref, watch } from 'vue';
import { router } from '../tabs/router.js';
import { deckStore, groupStore, pendingRename } from '../stores/library.js';
import { NAV, expandForRoute, itemHref, toggleSection, typeOfList } from '../nav/tree.js';
import SideNavNode from './SideNavNode.vue';
import { NAV_OPEN } from '../library/hoverPreview.js';

const CLOSE_DELAY_MS = 300;
const EXPANDED_KEY = 'rbdb.nav.expanded';

const root = ref(null);
const open = ref(false);
let closeTimer = 0;

// --- which sections are open (remembered for the session) ----------------------------------
const readExpanded = () => {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(EXPANDED_KEY) ?? '[]'));
  } catch {
    return new Set();
  }
};
const expanded = ref(readExpanded());
watch(
  expanded,
  (set) => {
    try {
      sessionStorage.setItem(EXPANDED_KEY, JSON.stringify([...set]));
    } catch {
      // storage unavailable: just don't remember
    }
  },
  { deep: true },
);
const toggle = (id) => (expanded.value = toggleSection(expanded.value, id));

function show() {
  clearTimeout(closeTimer);
  if (open.value) return;
  expanded.value = expandForRoute(expanded.value, router.activeTabId.value, router.activeSub.value); // the path to the current page
  open.value = true;
  window.dispatchEvent(new Event(NAV_OPEN)); // hover previews under it hide
  deckStore.refreshList().catch(() => {});
  groupStore.refreshList().catch(() => {});
}
function hide({ refocus = false } = {}) {
  clearTimeout(closeTimer);
  open.value = false;
  if (refocus) root.value?.querySelector('.side-nav-strip')?.focus();
}
function hideSoon() {
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => {
    const active = document.activeElement;
    if (!root.value?.contains(active) || active === root.value?.querySelector('.side-nav-strip')) hide();
  }, CLOSE_DELAY_MS);
}
function onFocusOut(e) {
  if (!root.value?.contains(e.relatedTarget)) hideSoon();
}
onBeforeUnmount(() => clearTimeout(closeTimer));

// --- lists -------------------------------------------------------------------------------------
const queries = reactive({ decks: '', combos: '', synergies: '' });
function itemsOf(list) {
  const all =
    list === 'decks' ? deckStore.state.list : groupStore.state.list.filter((g) => (list === 'combos' ? g.type === 'combo' : g.type !== 'combo'));
  const q = queries[list].trim().toLowerCase();
  return q ? all.filter((x) => x.name.toLowerCase().includes(q)) : all;
}
const isCurrent = (list, id) => router.activeTabId.value === 'library' && router.activeSub.value === list && router.activeItem.value === id;
function openItem(list, id) {
  window.location.hash = itemHref(list, id);
  hide();
}
async function addNew(node) {
  const store = node.list === 'decks' ? deckStore : groupStore;
  const created = await store.create(`New ${node.noun}`, node.list === 'decks' ? {} : { type: typeOfList(node.list) });
  if (!created) return;
  pendingRename.value = created.id;
  openItem(node.list, created.id);
}

// Close when the page changes underneath (e.g. the browser's back button)
watch(() => [router.activeTabId.value, router.activeSub.value, router.activeItem.value], () => open.value && hide());

provide('sideNav', {
  expanded: computed(() => expanded.value),
  toggle,
  queries,
  itemsOf,
  isCurrent,
  openItem,
  addNew,
  hide,
  activeTab: router.activeTabId,
  activeSub: router.activeSub,
});

// --- keyboard: arrows move between the visible items ---------------------------------------------
function onKey(e) {
  if (e.key === 'Escape' && open.value) {
    e.preventDefault();
    hide({ refocus: true });
    return;
  }
  if (!open.value && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') && e.target.classList.contains('side-nav-strip')) {
    e.preventDefault();
    show();
    return;
  }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const all = [...(root.value?.querySelectorAll('.side-nav-panel [data-nav-item]') ?? [])].filter((el) => !el.closest('[inert]'));
  if (!all.length) return;
  e.preventDefault();
  const at = all.indexOf(document.activeElement);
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
      <a class="side-nav-brand" href="#/cards" data-nav-item title="Riftbound Database" @click="hide()">
        <img class="side-nav-logo" src="/rbdb-logo.png" alt="" width="480" height="772" />
        <span class="side-nav-title"><span>Riftbound</span><span>Database</span></span>
      </a>
      <ul class="side-nav-list">
        <SideNavNode v-for="node in NAV.children" :key="node.id" :node="node" :depth="0" />
      </ul>
    </div>
  </nav>
</template>
