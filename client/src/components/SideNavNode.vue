<script setup>
// One entry of the side nav (see SideNav.vue): a link (Card Gallery), a section that opens
// below itself to more entries (Library, Groups, Meta Analysis), or a list section (Decks, Combos,
// Synergies) that opens to a search box, "+ Add new" and the saved items.
import { computed, inject } from 'vue';
import { isLinkActive, itemHref } from '../nav/tree.js';

const props = defineProps({
  node: { type: Object, required: true },
  depth: { type: Number, default: 0 },
});
const nav = inject('sideNav');
const isOpen = computed(() => nav.expanded.value.has(props.node.id));
const panelId = computed(() => `nav-${props.node.id}`);
const items = computed(() => (props.node.list ? nav.itemsOf(props.node.list) : []));
const linkActive = computed(() => isLinkActive(props.node, nav.activeTab.value, nav.activeSub.value));
</script>

<template>
  <li :class="['side-nav-node', `depth-${depth}`]">
    <!-- A plain link -->
    <a
      v-if="node.href"
      :href="node.href"
      :class="['side-nav-item', { current: linkActive }]"
      :aria-current="linkActive ? 'page' : undefined"
      data-nav-item
      @click="nav.hide()"
    >
      {{ node.label }}
    </a>

    <!-- A section: the toggle, then its contents opening below it -->
    <template v-else>
      <button
        type="button"
        class="side-nav-item toggle"
        :aria-expanded="isOpen ? 'true' : 'false'"
        :aria-controls="panelId"
        data-nav-item
        @click="nav.toggle(node.id)"
      >
        <span>{{ node.label }}</span>
        <svg class="chevron" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path d="M5.5 3.5 10 8l-4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <div :id="panelId" :class="['accordion', { open: isOpen }]" :inert="isOpen ? null : ''">
        <div class="accordion-inner">
          <ul v-if="node.children" class="side-nav-list nested">
            <SideNavNode v-for="child in node.children" :key="child.id" :node="child" :depth="depth + 1" />
          </ul>
          <div v-else-if="node.list" class="side-nav-listing">
            <input
              v-model="nav.queries[node.list]"
              type="search"
              class="side-nav-search"
              :placeholder="`Search ${node.label.toLowerCase()}…`"
              :aria-label="`Search ${node.label.toLowerCase()}`"
              data-nav-item
            />
            <button type="button" class="side-nav-item add" data-nav-item @click="nav.addNew(node)">+ Add new</button>
            <ul class="side-nav-list side-nav-scroll">
              <li v-for="x in items" :key="x.id">
                <a
                  :href="itemHref(node.list, x.id)"
                  :class="['side-nav-item', { current: nav.isCurrent(node.list, x.id) }]"
                  :aria-current="nav.isCurrent(node.list, x.id) ? 'page' : undefined"
                  data-nav-item
                  @click.prevent="nav.openItem(node.list, x.id)"
                >
                  <span class="side-nav-name">{{ x.name }}</span>
                  <small class="side-nav-meta">{{ x.cardCount }}</small>
                </a>
              </li>
              <li v-if="!items.length" class="side-nav-empty">{{ nav.queries[node.list] ? 'No matches' : `No ${node.label.toLowerCase()} yet` }}</li>
            </ul>
          </div>
        </div>
      </div>
    </template>
  </li>
</template>
