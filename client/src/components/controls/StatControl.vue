<script setup>
// One stat row: label, three stacked operator buttons (=, ≥, ≤) and a number counter.
// The counter starts empty (filter off). − / + step by 1 within the data's range;
// the box is also typeable (↑/↓ step too). × clears it.
import { computed } from 'vue';

const props = defineProps({
  filter: { type: Object, required: true },
  value: { type: Object, required: true }, // { op, n }
  options: { type: Object, default: () => ({ min: 0, max: 0 }) }, // { min, max } from the data
  hideLabel: { type: Boolean, default: false }, // when a widget heading already names the stat
});
const emit = defineEmits(['update']);

const min = computed(() => props.options?.min ?? 0);
const max = computed(() => props.options?.max ?? 0);
const inputId = `stat-${props.filter.id}`;

const clamp = (n) => Math.min(max.value, Math.max(min.value, n));
const setN = (n) => emit('update', { ...props.value, n });

function step(delta) {
  // From empty, + starts at the minimum and − starts at the maximum.
  if (props.value.n === null) return setN(delta > 0 ? min.value : max.value);
  setN(clamp(props.value.n + delta));
}

function onInput(e) {
  const raw = e.target.value.trim();
  if (raw === '') return setN(null);
  const n = Number(raw);
  if (Number.isInteger(n)) setN(clamp(n));
}

function onKey(e) {
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    step(1);
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    step(-1);
  }
}
</script>

<template>
  <div :class="['stat-row', { 'no-label': hideLabel }]">
    <label v-if="!hideLabel" class="stat-label" :for="inputId">{{ filter.label }}</label>
    <div class="stat-ops" role="group" :aria-label="`${filter.label} comparison`">
      <button
        v-for="o in filter.ops"
        :key="o.value"
        type="button"
        :class="['stat-op', { active: value.op === o.value }]"
        :aria-pressed="value.op === o.value"
        :aria-label="`${filter.label} ${o.name.toLowerCase()}`"
        :title="o.name"
        @click="emit('update', { ...value, op: o.value })"
      >
        {{ o.label }}
      </button>
    </div>
    <div class="counter">
      <button
        type="button"
        class="counter-btn"
        :aria-label="`Decrease ${filter.label}`"
        :disabled="value.n !== null && value.n <= min"
        @click="step(-1)"
      >
        −
      </button>
      <input
        :id="inputId"
        class="counter-value"
        type="text"
        inputmode="numeric"
        pattern="[0-9]*"
        autocomplete="off"
        placeholder="Any"
        :aria-label="hideLabel ? filter.label : undefined"
        :value="value.n ?? ''"
        @input="onInput"
        @keydown="onKey"
      />
      <button
        type="button"
        class="counter-btn"
        :aria-label="`Increase ${filter.label}`"
        :disabled="value.n !== null && value.n >= max"
        @click="step(1)"
      >
        +
      </button>
    </div>
    <button
      type="button"
      class="stat-clear"
      :aria-label="`Clear ${filter.label}`"
      :style="{ visibility: value.n === null ? 'hidden' : 'visible' }"
      @click="setN(null)"
    >
      ×
    </button>
  </div>
</template>
