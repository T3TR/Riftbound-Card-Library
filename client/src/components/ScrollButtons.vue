<script setup>
// Two floating buttons on the right edge: Jump to top and Jump to bottom.
// Each hides when already at that end. Smooth scroll unless the user prefers reduced
// motion. The up arrow sits just below the page's sticky bar.
//
// On most pages they cover the whole page (below the page's sticky bar). On the
// Collection page they belong to the collection section (its sticky search bar and
// grid): they only show while that section covers the middle of the screen, not over
// the heading, showcase or pets, and jump to the section's top and bottom. The page
// grows and changes as data loads, so this is checked on scroll, resize and size changes.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { router } from '../tabs/router.js';

const SCOPES = { collection: { section: '.collection-section', bar: '.collection-section .page-bar' } };
const scope = computed(() => SCOPES[router.activeTabId.value] ?? null);
// Pages without the buttons: the Meta Breakdown (short sections) and the deck builder
// and the Deck Builder's deck page
const HIDDEN = (tab, sub, item) => (tab === 'meta' && sub === 'breakdown') || (tab === 'library' && sub === 'decks') || (tab === 'builder' && sub === 'decks' && Boolean(item));
const hidden = computed(() => HIDDEN(router.activeTabId.value, router.activeSub.value, router.activeItem.value));

const atTop = ref(true);
const atBottom = ref(false);
const inScope = ref(true); // the scoped section is on screen (always true without a scope)
const topOffset = ref(140); // px from the viewport top: just below the sticky bar
const EDGE = 48; // px from an end that counts as "at" it

const sectionEl = () => (scope.value ? document.querySelector(scope.value.section) : null);
const barEl = () => document.querySelector(scope.value ? scope.value.bar : '.page-bar.sticky');

function update() {
  const bar = barEl();
  topOffset.value = bar ? Math.round(Math.max(0, bar.getBoundingClientRect().bottom)) + 12 : 24;
  if (scope.value) {
    const section = sectionEl();
    const r = section?.getBoundingClientRect();
    // In view while the section covers the middle of the screen
    inScope.value = Boolean(r && r.top < window.innerHeight / 2 && r.bottom > window.innerHeight / 2);
    if (r) {
      atTop.value = r.top >= -EDGE; // the section's start is on screen
      atBottom.value = r.bottom <= window.innerHeight + EDGE;
    }
    return;
  }
  inScope.value = true;
  const max = document.documentElement.scrollHeight - window.innerHeight;
  atTop.value = window.scrollY <= EDGE;
  atBottom.value = window.scrollY >= max - EDGE;
}

// Scroll, resize and size changes come in bursts (many a frame while scrolling or zooming):
// measure at most once a frame
let frame = 0;
function schedule() {
  if (!frame) frame = requestAnimationFrame(() => {
    frame = 0;
    update();
  });
}

const behavior = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
function toTop() {
  const section = sectionEl();
  const top = section ? window.scrollY + section.getBoundingClientRect().top : 0;
  window.scrollTo({ top, behavior: behavior() });
}
function toBottom() {
  const section = sectionEl();
  const top = section ? window.scrollY + section.getBoundingClientRect().bottom - window.innerHeight : document.documentElement.scrollHeight;
  window.scrollTo({ top, behavior: behavior() });
}

// The page (and its section) may render after a route change: check again once it has.
watch(scope, () => nextTick(() => requestAnimationFrame(update)));

let resizeObserver = null;
onMounted(() => {
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
  // The page grows as cards load or filters change.
  resizeObserver = new ResizeObserver(schedule);
  resizeObserver.observe(document.body);
  // The bar may mount after this component; observe it once it exists.
  requestAnimationFrame(() => {
    const bar = barEl();
    if (bar) resizeObserver.observe(bar);
    update();
  });
  update();
});
onBeforeUnmount(() => {
  window.removeEventListener('scroll', schedule);
  window.removeEventListener('resize', schedule);
  resizeObserver?.disconnect();
  cancelAnimationFrame(frame);
});
</script>

<template>
  <div v-show="inScope && !hidden" class="scroll-buttons" :style="{ top: `${topOffset}px` }">
    <button
      type="button"
      :class="['scroll-button', 'scroll-up', { hidden: atTop }]"
      aria-label="Jump to top"
      title="Jump to top"
      :tabindex="atTop ? -1 : 0"
      @click="toTop"
    >
      ↑
    </button>
    <button
      type="button"
      :class="['scroll-button', 'scroll-down', { hidden: atBottom }]"
      aria-label="Jump to bottom"
      title="Jump to bottom"
      :tabindex="atBottom ? -1 : 0"
      @click="toBottom"
    >
      ↓
    </button>
  </div>
</template>
