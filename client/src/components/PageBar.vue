<script setup>
// Every page's top bar, so titles, search boxes, filters and sorting look and behave the
// same everywhere (the Card Gallery's bar is the reference):
//
//   [logo + title] [default slot: search, toggles, counts ...] [Filters ▾] [after slot]
//   [end slot: chips or Clear on the left, count / sort on the right]
//
// The bar is drawn at --filter-scale (style.css), sticks to the top of the page unless
// `sticky` is false, and spans the page's full width with the content on the page grid.
//
// With a `panel` slot it gets a "Filters" label: the panel of extra filters opens while
// the pointer is over the label or the open panel, and closes ~300 ms after it leaves
// both, unless a dropdown inside is open or keyboard focus is inside. There is no click
// toggle: keyboard users open it by focusing the label (Tab), touch users by tapping it.
// Escape or a click outside closes it. The panel overlays the content below, so opening
// it never moves anything.
import { computed, onBeforeUnmount, ref, useId, useSlots } from 'vue';
import RecentTrail from './RecentTrail.vue';

const props = defineProps({
  title: { type: String, default: '' },
  sticky: { type: Boolean, default: true },
  /** How many of the panel's filters are set (a badge on the Filters label) */
  activeCount: { type: Number, default: 0 },
});

const slots = useSlots();
// Read on each use, not cached: a page can drop the panel (the Collection does in Add mode)
const hasPanel = () => Boolean(slots.panel);
const panelId = `filter-panel-${useId()}`;

// --- open / close ------------------------------------------------------------------
const CLOSE_DELAY_MS = 300;
const root = ref(null);
const panel = ref(null);
const trigger = ref(null);
const hovered = ref(false);
const held = ref(false); // a dropdown is open or keyboard focus is in the label or panel
const expanded = computed(() => hovered.value || held.value);
let closeTimer = null;
let closedByEscape = false;

function shouldHold() {
  const el = panel.value;
  if (!el) return false;
  if (el.querySelector('.msd.open')) return true;
  const active = document.activeElement;
  const onTrigger = active === trigger.value && !closedByEscape;
  const inside = active && (el.contains(active) || onTrigger);
  return Boolean(inside && active.matches(':focus-visible'));
}

function scheduleCheck(delay = CLOSE_DELAY_MS) {
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => {
    held.value = !hovered.value && shouldHold();
  }, delay);
}

function onEnter() {
  clearTimeout(closeTimer);
  closedByEscape = false;
  hovered.value = true;
}
function onLeave() {
  // Stay open for the grace period, then re-check whether anything holds it open.
  held.value = true;
  hovered.value = false;
  scheduleCheck();
}
// Keyboard: focusing the Filters label (or anything in the panel) opens it.
function onFocusIn(e) {
  if (!hasPanel()) return;
  const onTrigger = e.target === trigger.value && !closedByEscape;
  const inPanel = panel.value?.contains(e.target) || onTrigger;
  if (inPanel && e.target.matches(':focus-visible')) held.value = true;
}
function onFocusOut(e) {
  if (!hasPanel()) return;
  if (e.target === trigger.value) closedByEscape = false; // leaving the label re-arms focus-to-open
  if (!hovered.value) scheduleCheck(0);
}
// A click outside closes the panel (on touch there is no "leave"); a dropdown closed
// that way is re-checked too. Clicks in a dropdown's floating list count as inside.
function onDocPointerDown(e) {
  if (!expanded.value) return;
  if (root.value?.contains(e.target) || e.target.closest?.('.msd-floating')) return;
  hovered.value = false;
  scheduleCheck(0);
}
// Touch: a tap on the Filters label opens the panel, a second tap closes it.
function onTriggerPointerDown(e) {
  if (e.pointerType === 'mouse') return;
  e.preventDefault(); // no emulated mouse/focus events that would fight the toggle
  hovered.value = !expanded.value;
  if (!hovered.value) held.value = false;
}
document.addEventListener('pointerdown', onDocPointerDown, true);
onBeforeUnmount(() => {
  clearTimeout(closeTimer);
  document.removeEventListener('pointerdown', onDocPointerDown, true);
});

// Escape closes the panel; focus returns to the Filters label, which then keeps the
// panel closed until focus leaves the label or the mouse comes back. An Escape that
// just closed a dropdown (it calls preventDefault) leaves the panel open.
function onKey(e) {
  if (e.key !== 'Escape' || e.defaultPrevented || !expanded.value || !hasPanel()) return;
  const focusWasInPanel = panel.value?.contains(document.activeElement);
  closedByEscape = true;
  held.value = false;
  hovered.value = false;
  clearTimeout(closeTimer);
  if (focusWasInPanel) trigger.value?.focus();
}
</script>

<template>
  <div
    ref="root"
    :class="['page-bar', { sticky: props.sticky, expanded: expanded && !!$slots.panel }]"
    @focusin="onFocusIn"
    @focusout="onFocusOut"
    @keydown="onKey"
  >
    <!-- The recent-pages trail, small, over a titled bar -->
    <div v-if="title" class="container recent-trail-row"><RecentTrail /></div>
    <div class="container page-bar-row">
      <h1 v-if="title" class="page-title"><img class="page-logo" src="/rbdb-logo.png" alt="" width="480" height="772" /><span>{{ title }}</span></h1>
      <slot />
      <span
        v-if="$slots.panel"
        ref="trigger"
        class="filters-trigger"
        tabindex="0"
        aria-haspopup="true"
        :aria-controls="panelId"
        :aria-expanded="expanded"
        @mouseenter="onEnter"
        @mouseleave="onLeave"
        @pointerdown="onTriggerPointerDown"
      >
        Filters
        <span v-if="activeCount" class="badge">{{ activeCount }}</span>
        <span aria-hidden="true">{{ expanded ? '▴' : '▾' }}</span>
      </span>
      <slot name="after" />
    </div>

    <!-- The panel comes right after the Filters label in the DOM so Tab moves into it;
         it is absolutely positioned under the whole bar. -->
    <div
      v-if="$slots.panel"
      :id="panelId"
      ref="panel"
      class="filter-panel"
      :aria-hidden="!expanded"
      :inert="!expanded || undefined"
      @mouseenter="expanded && onEnter()"
      @mouseleave="onLeave"
    >
      <div class="container filter-panel-grid">
        <slot name="panel" />
      </div>
    </div>

    <div v-if="$slots.end" class="container page-bar-row bar-end">
      <slot name="end" />
    </div>
  </div>
</template>
