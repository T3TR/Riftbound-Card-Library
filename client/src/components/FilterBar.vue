<script setup>
// Filter bar: a slim row that sticks to the top of the page, with a panel of the
// remaining filters that drops down over the grid on hover.
//
//   Always visible: search, the domain runes (+ Includes / Exactly), a "Filters"
//   button, the result count, sort, and the active filter chips.
//   Panel (in registry order): Type, Supertype, Keyword, Tag, Cost and Might, Set,
//   Rarity, Printings.
//
// The panel opens when the pointer enters the bar and closes ~300 ms after it leaves,
// unless a dropdown inside is open or keyboard focus is inside. The Filters button
// pins it open (keyboard and touch); tapping empty space in the bar does the same.
// The panel overlays the grid, so opening it never moves the cards.
import { computed, onBeforeUnmount, ref } from 'vue';
import { filters } from '../filters/index.js';
import { SORTS } from '../sorting.js';
import DropdownControl from './controls/DropdownControl.vue';
import IconToggleControl from './controls/IconToggleControl.vue';
import StatControl from './controls/StatControl.vue';
import PrintingsControl from './controls/PrintingsControl.vue';
import ActiveFilters from './ActiveFilters.vue';

const props = defineProps({
  values: { type: Object, required: true },
  optionsById: { type: Object, required: true },
  chips: { type: Array, default: () => [] },
  resultCount: { type: Number, default: 0 },
  sort: { type: String, required: true },
  dir: { type: String, required: true },
});
const emit = defineEmits(['update', 'clear', 'remove', 'update:sort', 'update:dir']);

const CONTROLS = { dropdown: DropdownControl, icons: IconToggleControl, stat: StatControl, printings: PrintingsControl };
const domain = filters.find((f) => f.id === 'domain');
const panelFilters = filters.filter((f) => f.placement !== 'toolbar' && f.id !== 'domain' && CONTROLS[f.control]);
const statFilters = panelFilters.filter((f) => f.control === 'stat');
const firstStatId = statFilters[0]?.id;
const panelActiveCount = computed(() => panelFilters.filter((f) => f.isActive(props.values[f.id])).length);

// --- open / close ------------------------------------------------------------------
const CLOSE_DELAY_MS = 300;
const root = ref(null);
const panel = ref(null);
const hovered = ref(false);
const pinned = ref(false);
const held = ref(false); // a dropdown is open or keyboard focus is in the panel
const expanded = computed(() => hovered.value || pinned.value || held.value);
let closeTimer = null;

function shouldHold() {
  const el = panel.value;
  if (!el) return false;
  if (el.querySelector('.msd.open')) return true;
  const active = document.activeElement;
  return Boolean(active && el.contains(active) && active.matches(':focus-visible'));
}

function scheduleCheck(delay = CLOSE_DELAY_MS) {
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => {
    held.value = !hovered.value && shouldHold();
  }, delay);
}

function onEnter() {
  clearTimeout(closeTimer);
  hovered.value = true;
}
function onLeave() {
  // Stay open for the grace period, then re-check whether anything holds it open.
  held.value = true;
  hovered.value = false;
  scheduleCheck();
}
function onFocusIn(e) {
  if (panel.value?.contains(e.target) && e.target.matches(':focus-visible')) held.value = true;
}
function onFocusOut() {
  if (!hovered.value) scheduleCheck(0);
}
// A dropdown closed by clicking elsewhere: re-check once it has closed.
function onDocPointerDown(e) {
  if (!root.value?.contains(e.target) && !hovered.value) scheduleCheck(0);
}
document.addEventListener('pointerdown', onDocPointerDown, true);
onBeforeUnmount(() => {
  clearTimeout(closeTimer);
  document.removeEventListener('pointerdown', onDocPointerDown, true);
});

function togglePinned() {
  pinned.value = !pinned.value;
  if (!pinned.value) {
    held.value = false;
    hovered.value = false; // on touch, a tap also counts as "hover"; closing should close
  }
}
// Touch: tapping empty space in the bar toggles the panel.
function onBarClick(e) {
  if (e.target === e.currentTarget) togglePinned();
}
// Escape closes the panel and returns focus to the Filters button. An Escape that just
// closed a dropdown (it calls preventDefault) leaves the panel open.
const toggleButton = ref(null);
function onKey(e) {
  if (e.key !== 'Escape' || e.defaultPrevented || !expanded.value) return;
  const focusWasInPanel = panel.value?.contains(document.activeElement);
  pinned.value = false;
  held.value = false;
  hovered.value = false;
  if (focusWasInPanel) toggleButton.value?.focus();
}
</script>

<template>
  <div
    ref="root"
    :class="['filter-bar', { expanded }]"
    @mouseenter="onEnter"
    @mouseleave="onLeave"
    @focusin="onFocusIn"
    @focusout="onFocusOut"
    @keydown="onKey"
  >
    <div class="container filter-bar-row" @click="onBarClick">
      <div class="bar-search">
        <input
          :value="values.text.query"
          class="search"
          type="search"
          :placeholder="values.text.nameOnly ? 'Search card names…' : 'Search card names and text…'"
          aria-label="Search cards"
          @input="emit('update', 'text', { ...values.text, query: $event.target.value })"
        />
        <label class="inline-check">
          <input
            type="checkbox"
            :checked="values.text.nameOnly"
            @change="emit('update', 'text', { ...values.text, nameOnly: $event.target.checked })"
          />
          Names only
        </label>
      </div>

      <IconToggleControl
        class="bar-domain"
        :filter="domain"
        :value="values.domain"
        :options="optionsById.domain"
        @update="emit('update', 'domain', $event)"
      />

      <button
        ref="toggleButton"
        type="button"
        class="filters-toggle"
        aria-controls="filter-panel"
        :aria-expanded="expanded"
        @click="togglePinned"
      >
        {{ pinned ? 'Hide filters' : 'Filters' }}
        <span v-if="panelActiveCount" class="badge">{{ panelActiveCount }}</span>
        <span aria-hidden="true">{{ expanded ? '▴' : '▾' }}</span>
      </button>

      <div class="bar-end">
        <span class="result-count" aria-live="polite">
          {{ resultCount.toLocaleString() }} {{ resultCount === 1 ? 'card' : 'cards' }}
        </span>
        <div class="sort">
          <label for="sort-select">Sort</label>
          <select id="sort-select" :value="sort" @change="emit('update:sort', $event.target.value)">
            <option v-for="s in SORTS" :key="s.value" :value="s.value">{{ s.label }}</option>
          </select>
          <button
            type="button"
            class="dir-button"
            :aria-label="dir === 'asc' ? 'Ascending; switch to descending' : 'Descending; switch to ascending'"
            @click="emit('update:dir', dir === 'asc' ? 'desc' : 'asc')"
          >
            {{ dir === 'asc' ? '↑' : '↓' }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="chips.length" class="container filter-bar-chips">
      <ActiveFilters :chips="chips" @remove="emit('remove', $event)" @clear="emit('clear')" />
    </div>

    <div
      id="filter-panel"
      ref="panel"
      class="filter-panel"
      :aria-hidden="!expanded"
      :inert="!expanded || undefined"
    >
      <div class="container filter-panel-grid">
        <template v-for="f in panelFilters" :key="f.id">
          <section v-if="f.control !== 'stat'" class="filter-section">
            <h3 class="filter-label">
              {{ f.label }}
              <span v-if="f.isActive(values[f.id])" class="active-dot" aria-label="active" />
            </h3>
            <component
              :is="CONTROLS[f.control]"
              :filter="f"
              :value="values[f.id]"
              :options="optionsById[f.id]"
              @update="emit('update', f.id, $event)"
            />
          </section>
          <section v-else-if="f.id === firstStatId" class="filter-section stat-group" aria-label="Cost and Might">
            <h3 class="filter-label">Cost and Might</h3>
            <StatControl
              v-for="r in statFilters"
              :key="r.id"
              :filter="r"
              :value="values[r.id]"
              :options="optionsById[r.id]"
              @update="emit('update', r.id, $event)"
            />
          </section>
        </template>
      </div>
    </div>
  </div>
</template>
