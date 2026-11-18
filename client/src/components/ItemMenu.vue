<script setup>
// A "☰" menu that opens on hover or click (and from the keyboard: Enter/Space or
// ArrowDown opens it, arrows move, Escape closes). `items`: [{ id, label, danger? }].
import { nextTick, onBeforeUnmount, ref } from 'vue';

defineProps({
  items: { type: Array, required: true },
  label: { type: String, default: 'Options' },
});
const emit = defineEmits(['select']);

const open = ref(false);
const root = ref(null);
const button = ref(null);
let closeTimer = 0;

function show(focusFirst = false) {
  clearTimeout(closeTimer);
  open.value = true;
  if (focusFirst) nextTick(() => root.value?.querySelector('[role="menuitem"]')?.focus());
}
function hide({ refocus = false } = {}) {
  open.value = false;
  if (refocus) button.value?.focus();
}
const hideSoon = () => {
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => hide(), 250);
};

function choose(item) {
  hide({ refocus: true });
  emit('select', item.id);
}

function onKey(e) {
  const items = [...(root.value?.querySelectorAll('[role="menuitem"]') ?? [])];
  const at = items.indexOf(document.activeElement);
  if (e.key === 'Escape' && open.value) {
    e.preventDefault();
    hide({ refocus: true });
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (!open.value) show(true);
    else items[(at + 1) % items.length]?.focus();
  } else if (e.key === 'ArrowUp' && open.value) {
    e.preventDefault();
    items[(at - 1 + items.length) % items.length]?.focus();
  }
}

function onOutside(e) {
  if (open.value && !root.value?.contains(e.target)) hide();
}
document.addEventListener('pointerdown', onOutside);
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onOutside);
  clearTimeout(closeTimer);
});
</script>

<template>
  <div ref="root" class="item-menu" @mouseenter="show()" @mouseleave="hideSoon" @keydown="onKey" @focusout="(e) => !root?.contains(e.relatedTarget) && hide()">
    <button
      ref="button"
      type="button"
      class="item-menu-button"
      :aria-label="label"
      aria-haspopup="menu"
      :aria-expanded="open ? 'true' : 'false'"
      @click="show(true)"
    >
      <span aria-hidden="true">☰</span>
    </button>
    <div v-if="open" class="item-menu-list" role="menu" :aria-label="label">
      <button
        v-for="item in items"
        :key="item.id"
        type="button"
        role="menuitem"
        :class="['item-menu-item', { danger: item.danger }]"
        @click="choose(item)"
      >
        {{ item.label }}
      </button>
    </div>
  </div>
</template>
