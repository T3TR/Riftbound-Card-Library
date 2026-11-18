<script setup>
// The showcase's preferences (a small popover by the panel title): which domains,
// how many cards (a counter, default 10) and which market ranks them.
import { onBeforeUnmount, onMounted, ref } from 'vue';
import domainFilter from '../filters/domain.js';
import { MAX_SHOWCASE } from '../library/collection.js';
import IconToggleControl from './controls/IconToggleControl.vue';

const props = defineProps({
  prefs: { type: Object, required: true },
  domainOptions: { type: Array, default: () => [] },
});
const emit = defineEmits(['update', 'close']);

const root = ref(null);
const set = (patch) => emit('update', { ...props.prefs, ...patch });
const step = (d) => set({ showcaseCount: Math.max(1, Math.min(MAX_SHOWCASE, props.prefs.showcaseCount + d)) });
function onInput(e) {
  const n = Number(e.target.value);
  if (Number.isInteger(n)) set({ showcaseCount: Math.max(1, Math.min(MAX_SHOWCASE, n)) });
}
const onOutside = (e) => !root.value?.contains(e.target) && !e.target.closest('.showcase-prefs-button') && emit('close');
onMounted(() => {
  document.addEventListener('pointerdown', onOutside);
  root.value?.querySelector('button, input')?.focus();
});
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside));
</script>

<template>
  <div ref="root" class="showcase-prefs" role="dialog" aria-label="Showcase preferences" @keydown.esc.stop="emit('close')">
    <div class="prefs-row">
      <span class="filter-label">Domains</span>
      <IconToggleControl :filter="domainFilter" :value="prefs.showcaseDomains" :options="domainOptions" @update="set({ showcaseDomains: $event })" />
    </div>
    <div class="prefs-row">
      <label class="filter-label" for="showcase-count">Cards shown</label>
      <div class="counter">
        <button type="button" class="counter-btn" aria-label="Fewer" :disabled="prefs.showcaseCount <= 1" @click="step(-1)">−</button>
        <input id="showcase-count" class="counter-value" type="text" inputmode="numeric" :value="prefs.showcaseCount" @change="onInput" />
        <button type="button" class="counter-btn" aria-label="More" :disabled="prefs.showcaseCount >= MAX_SHOWCASE" @click="step(1)">+</button>
      </div>
    </div>
    <div class="prefs-row">
      <span class="filter-label">Rank by</span>
      <div class="segmented" role="group" aria-label="Rank by">
        <button type="button" :class="{ active: prefs.showcaseMarket !== 'eur' }" :aria-pressed="prefs.showcaseMarket !== 'eur'" @click="set({ showcaseMarket: 'usd' })">TCGplayer</button>
        <button type="button" :class="{ active: prefs.showcaseMarket === 'eur' }" :aria-pressed="prefs.showcaseMarket === 'eur'" @click="set({ showcaseMarket: 'eur' })">Cardmarket</button>
      </div>
    </div>
  </div>
</template>
