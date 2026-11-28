<script setup>
// Compact multi-select dropdown.
// Closed: one button summarising the selection. Open: a listbox of options with
// check marks, plus an optional search box. Keyboard: Enter/Space/ArrowDown opens,
// arrows move, Enter/Space toggles, Home/End jump, Escape or Tab closes.
// Clicking outside closes it.
//
// The options list is teleported to <body> and positioned (fixed) from the button, so
// it floats above everything and can extend past its container (the filter panel)
// without resizing or scrolling it. It opens downwards, or upwards when there is more
// room above, with its own maximum height and internal scroll.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { glyphStore } from '../../stores/glyphs.js';
import GlyphIcon from '../GlyphIcon.vue';
import { keywordInfo } from '../../cards/keywords.js';

const props = defineProps({
  modelValue: { type: Array, required: true },
  options: { type: Array, default: () => [] }, // [{ value, label, short?, title?, count?, glyphCode? }]
  label: { type: String, required: true }, // accessible name, e.g. "Type"
  searchable: { type: Boolean, default: false },
  placeholder: { type: String, default: 'Any' },
});
const emit = defineEmits(['update:modelValue']);

const uid = `msd-${Math.random().toString(36).slice(2, 9)}`;
const root = ref(null);
const popover = ref(null);
const button = ref(null);
const list = ref(null);
const search = ref(null);
const open = ref(false);
const query = ref('');
const activeIndex = ref(0);
const popoverStyle = ref({});

const GAP = 4;
const MAX_HEIGHT = 340;
function position() {
  const r = button.value?.getBoundingClientRect();
  if (!r) return;
  const below = window.innerHeight - r.bottom - GAP - 8;
  const above = r.top - GAP - 8;
  const up = below < 220 && above > below;
  const maxHeight = Math.max(140, Math.min(MAX_HEIGHT, up ? above : below));
  const width = Math.max(r.width, 220);
  const left = Math.min(Math.max(8, r.left), window.innerWidth - width - 8);
  // The popover is zoomed like the filter bar (--filter-scale), so its own lengths
  // are in zoomed pixels: convert the viewport measurements.
  const z = Number(getComputedStyle(document.documentElement).getPropertyValue('--filter-scale')) || 1;
  const px = (v) => `${v / z}px`;
  popoverStyle.value = {
    left: px(left),
    width: px(width),
    maxHeight: px(maxHeight),
    ...(up ? { bottom: px(window.innerHeight - r.top + GAP) } : { top: px(r.bottom + GAP) }),
  };
}

const selected = computed(() => new Set(props.modelValue));
// The closed button uses an option's `short` label when it has one.
const labelOf = (v) => {
  const o = props.options.find((x) => x.value === v);
  return o ? (o.short ?? o.label) : String(v);
};

const summary = computed(() => {
  const labels = props.modelValue.map(labelOf);
  if (!labels.length) return props.placeholder;
  return labels.length <= 2 ? labels.join(', ') : `${labels.slice(0, 2).join(', ')} +${labels.length - 2}`;
});

const visibleOptions = computed(() => {
  const q = query.value.trim().toLowerCase();
  return q ? props.options.filter((o) => o.label.toLowerCase().includes(q)) : props.options;
});
watch(visibleOptions, () => (activeIndex.value = 0));

const optionId = (i) => `${uid}-opt-${i}`;
const glyphFor = (o) => (o.glyphCode ? glyphStore.getGlyph(o.glyphCode) : null);

function toggle(value) {
  const next = selected.value.has(value) ? props.modelValue.filter((v) => v !== value) : [...props.modelValue, value];
  emit('update:modelValue', next);
}

async function openPanel() {
  if (open.value) return;
  open.value = true;
  query.value = '';
  const firstSelected = props.options.findIndex((o) => selected.value.has(o.value));
  activeIndex.value = Math.max(0, firstSelected);
  position();
  document.addEventListener('pointerdown', onOutside, true);
  window.addEventListener('scroll', position, true); // any scrolling ancestor moves the button
  window.addEventListener('resize', position);
  await nextTick();
  (search.value ?? list.value)?.focus();
  scrollActiveIntoView();
}

function closePanel({ focusButton = false } = {}) {
  if (!open.value) return;
  open.value = false;
  removeListeners();
  if (focusButton) button.value?.focus();
}

function removeListeners() {
  document.removeEventListener('pointerdown', onOutside, true);
  window.removeEventListener('scroll', position, true);
  window.removeEventListener('resize', position);
}

function onOutside(e) {
  if (!root.value?.contains(e.target) && !popover.value?.contains(e.target)) closePanel();
}
onBeforeUnmount(removeListeners);

// Scroll only the options list (scrollIntoView would also scroll the filter panel).
function scrollActiveIntoView() {
  nextTick(() => {
    const el = document.getElementById(optionId(activeIndex.value));
    const box = list.value;
    if (!el || !box) return;
    if (el.offsetTop < box.scrollTop) box.scrollTop = el.offsetTop;
    else if (el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = el.offsetTop + el.offsetHeight - box.clientHeight;
  });
}

function move(delta) {
  const n = visibleOptions.value.length;
  if (!n) return;
  activeIndex.value = (activeIndex.value + delta + n) % n;
  scrollActiveIntoView();
}

function onButtonKey(e) {
  if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
    e.preventDefault();
    openPanel();
  }
}

function onPanelKey(e) {
  const inSearch = e.target === search.value;
  switch (e.key) {
    case 'Escape':
      e.preventDefault();
      closePanel({ focusButton: true });
      break;
    case 'Tab':
      closePanel();
      break;
    case 'ArrowDown':
      e.preventDefault();
      move(1);
      break;
    case 'ArrowUp':
      e.preventDefault();
      move(-1);
      break;
    case 'Home':
      if (!inSearch) {
        e.preventDefault();
        activeIndex.value = 0;
        scrollActiveIntoView();
      }
      break;
    case 'End':
      if (!inSearch) {
        e.preventDefault();
        activeIndex.value = visibleOptions.value.length - 1;
        scrollActiveIntoView();
      }
      break;
    case 'Enter':
    case ' ':
      if (e.key === ' ' && inSearch) break; // let the space be typed
      e.preventDefault();
      if (visibleOptions.value[activeIndex.value]) toggle(visibleOptions.value[activeIndex.value].value);
      break;
  }
}
</script>

<template>
  <div ref="root" :class="['msd', { open }]">
    <button
      ref="button"
      type="button"
      class="msd-button"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-controls="`${uid}-list`"
      :aria-label="`${label}: ${modelValue.length ? summary : placeholder}`"
      @click="open ? closePanel() : openPanel()"
      @keydown="onButtonKey"
    >
      <span :class="['msd-summary', { placeholder: !modelValue.length }]">{{ summary }}</span>
      <span class="msd-caret" aria-hidden="true">▾</span>
    </button>

    <Teleport to="body">
    <div v-if="open" ref="popover" class="msd-panel msd-floating" :style="popoverStyle" @keydown="onPanelKey">
      <input
        v-if="searchable"
        ref="search"
        v-model="query"
        type="search"
        class="msd-search"
        :placeholder="`Find ${label.toLowerCase()}…`"
        :aria-label="`Find ${label.toLowerCase()}`"
        role="combobox"
        aria-autocomplete="list"
        :aria-controls="`${uid}-list`"
        :aria-expanded="true"
        :aria-activedescendant="visibleOptions.length ? optionId(activeIndex) : undefined"
      />
      <ul
        :id="`${uid}-list`"
        ref="list"
        class="msd-list"
        role="listbox"
        aria-multiselectable="true"
        :aria-label="label"
        :tabindex="searchable ? -1 : 0"
        :aria-activedescendant="!searchable && visibleOptions.length ? optionId(activeIndex) : undefined"
      >
        <li
          v-for="(o, i) in visibleOptions"
          :id="optionId(i)"
          :title="o.title"
          :key="o.value"
          role="option"
          :aria-selected="selected.has(o.value)"
          :class="['msd-option', { active: i === activeIndex, selected: selected.has(o.value) }]"
          @pointerenter="activeIndex = i"
          @click="toggle(o.value)"
        >
          <span class="msd-check" aria-hidden="true">{{ selected.has(o.value) ? '✓' : '' }}</span>
          <GlyphIcon v-if="glyphFor(o)" :glyph="glyphFor(o)" aria-hidden="true" />
          <span v-if="o.badge === 'keyword'" class="msd-label msd-kw"
            ><span :class="['kw', `kw-${keywordInfo(o.label).shape}`, `kw-${keywordInfo(o.label).color}`]"><span class="kw-text">{{ o.label }}</span></span></span
          >
          <span v-else class="msd-label">{{ o.label }}</span>
          <span v-if="o.count !== undefined" class="msd-count">{{ o.count }}</span>
        </li>
        <li v-if="!visibleOptions.length" class="msd-empty" role="presentation">No matches</li>
      </ul>
      <div v-if="modelValue.length" class="msd-footer">
        <button type="button" class="link-button" @click="emit('update:modelValue', [])">Clear selection</button>
      </div>
    </div>
    </Teleport>
  </div>
</template>
