<script setup>
// Two floating buttons on the right edge: back to top and skip to bottom.
// Each hides when the page is already at that end. Smooth scroll unless the user
// prefers reduced motion. The up arrow always sits just below the sticky filter bar,
// whose height changes with the active filter chips.
import { onBeforeUnmount, onMounted, ref } from 'vue';

const atTop = ref(true);
const atBottom = ref(false);
const topOffset = ref(140); // px from the viewport top: just below the filter bar
const EDGE = 48; // px from an end that counts as "at" it

function update() {
  const bar = document.querySelector('.filter-bar');
  if (bar) topOffset.value = Math.round(bar.getBoundingClientRect().bottom) + 12;
  const max = document.documentElement.scrollHeight - window.innerHeight;
  atTop.value = window.scrollY <= EDGE;
  atBottom.value = window.scrollY >= max - EDGE;
}

const behavior = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
const toTop = () => window.scrollTo({ top: 0, behavior: behavior() });
const toBottom = () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: behavior() });

let resizeObserver = null;
onMounted(() => {
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  // The page grows as cards load or filters change.
  resizeObserver = new ResizeObserver(update);
  resizeObserver.observe(document.body);
  // The filter bar may mount after this component; observe it once it exists.
  requestAnimationFrame(() => {
    const bar = document.querySelector('.filter-bar');
    if (bar) resizeObserver.observe(bar);
    update();
  });
  update();
});
onBeforeUnmount(() => {
  window.removeEventListener('scroll', update);
  window.removeEventListener('resize', update);
  resizeObserver?.disconnect();
});
</script>

<template>
  <div class="scroll-buttons" :style="{ top: `${topOffset}px` }">
    <button
      type="button"
      :class="['scroll-button', 'scroll-up', { hidden: atTop }]"
      aria-label="Back to top"
      title="Back to top"
      :tabindex="atTop ? -1 : 0"
      @click="toTop"
    >
      ↑
    </button>
    <button
      type="button"
      :class="['scroll-button', 'scroll-down', { hidden: atBottom }]"
      aria-label="Skip to bottom"
      title="Skip to bottom"
      :tabindex="atBottom ? -1 : 0"
      @click="toBottom"
    >
      ↓
    </button>
  </div>
</template>
