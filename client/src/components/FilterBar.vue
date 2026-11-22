<script setup>
// Filter bar: a slim row that sticks under the header, with a panel of the remaining
// filters that drops down over the grid.
//
//   Always visible: search, the domain runes (+ Includes/Exactly toggle), a "Filters"
//   button, the result count, sort, and the active filter chips.
//   Panel (in registry order): Type, Supertype, Keyword, Tag, Energy, Power, Might,
//   Set, Rarity, Printings.
//
// The panel opens while the pointer is over the "Filters" label or the open panel, and
// closes ~300 ms after it leaves both, unless a dropdown inside is open or keyboard
// focus is inside. There is no click toggle: keyboard users open it by focusing the
// label (Tab), touch users by tapping it. Escape or a click outside closes it. The
// panel overlays the grid, so opening it never moves the cards.
// Rows: search + domains + Filters; then the active chips on the left with the card
// count and sort on the right (count + sort wrap below the chips on narrow screens).
import ZoomControl from './ZoomControl.vue';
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

// Controls for the panel's filters (Domain's icon toggles sit in the bar row).
const CONTROLS = { dropdown: DropdownControl, stat: StatControl, printings: PrintingsControl };
const domain = filters.find((f) => f.id === 'domain');
const panelFilters = filters.filter((f) => f.placement !== 'toolbar' && f.id !== 'domain' && CONTROLS[f.control]);
const panelActiveCount = computed(() => panelFilters.filter((f) => f.isActive(props.values[f.id])).length);

// --- open / close ------------------------------------------------------------------
const CLOSE_DELAY_MS = 300;
const root = ref(null);
const panel = ref(null);
const hovered = ref(false);
const held = ref(false); // a dropdown is open or keyboard focus is in the label or panel
const expanded = computed(() => hovered.value || held.value);
let closeTimer = null;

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
  const onTrigger = e.target === trigger.value && !closedByEscape;
  const inPanel = panel.value?.contains(e.target) || onTrigger;
  if (inPanel && e.target.matches(':focus-visible')) held.value = true;
}
function onFocusOut(e) {
  if (e.target === trigger.value) closedByEscape = false; // leaving the label re-arms focus-to-open
  if (!hovered.value) scheduleCheck(0);
}
// A click outside closes the panel (on touch there is no "leave"); a dropdown closed
// that way is re-checked too. Clicks in a dropdown's floating list count as inside.
function onDocPointerDown(e) {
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
const trigger = ref(null);
let closedByEscape = false;
function onKey(e) {
  if (e.key !== 'Escape' || e.defaultPrevented || !expanded.value) return;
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
    :class="['filter-bar', { expanded }]"
    @focusin="onFocusIn"
    @focusout="onFocusOut"
    @keydown="onKey"
  >
    <div class="container filter-bar-row">
      <h1 class="item-title gallery-title">Card Gallery</h1>
      <div class="bar-search">
        <input
          :value="values.text.query"
          class="search"
          type="search"
          :placeholder="values.text.nameOnly ? 'Search card names…' : 'Search names and text, &quot;exact phrase&quot;…'"
          title='Words can appear anywhere; text in "double quotes" must appear exactly as written, e.g. deal "3 damage"'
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

      <span
        ref="trigger"
        class="filters-trigger"
        tabindex="0"
        aria-haspopup="true"
        aria-controls="filter-panel"
        :aria-expanded="expanded"
        @mouseenter="onEnter"
        @mouseleave="onLeave"
        @pointerdown="onTriggerPointerDown"
      >
        Filters
        <span v-if="panelActiveCount" class="badge">{{ panelActiveCount }}</span>
        <span aria-hidden="true">{{ expanded ? '▴' : '▾' }}</span>
      </span>
    </div>

    <!-- The panel comes right after the Filters label in the DOM so Tab moves into it;
         it is absolutely positioned under the whole bar. -->
    <div
      id="filter-panel"
      ref="panel"
      class="filter-panel"
      :aria-hidden="!expanded"
      :inert="!expanded || undefined"
      @mouseenter="expanded && onEnter()"
      @mouseleave="onLeave"
    >
      <div class="container filter-panel-grid">
        <section v-for="f in panelFilters" :key="f.id" :class="['filter-section', `filter-${f.control}`]">
          <h3 :id="`filter-label-${f.id}`" class="filter-label">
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
      </div>
    </div>

    <!-- Active filters on the left; count + sort grouped on the right. When the row is
         too narrow for both, the group wraps onto its own line below the filters. -->
    <div class="container filter-bar-row bar-end">
      <ActiveFilters
        v-if="chips.length"
        class="bar-chips"
        :chips="chips"
        @remove="emit('remove', $event)"
        @clear="emit('clear')"
      />
      <div class="bar-results">
        <span class="result-count" aria-live="polite">
          {{ resultCount.toLocaleString() }} {{ resultCount === 1 ? 'card' : 'cards' }}
        </span>
        <ZoomControl />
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
  </div>
</template>
