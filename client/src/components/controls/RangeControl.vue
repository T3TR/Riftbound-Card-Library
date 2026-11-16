<script setup>
const props = defineProps({
  filter: { type: Object, required: true },
  value: { type: Object, required: true }, // { min, max }
  options: { type: Object, default: () => ({ min: 0, max: 0 }) },
});
const emit = defineEmits(['update']);

function set(key, raw) {
  const n = raw === '' ? null : Number(raw);
  emit('update', { ...props.value, [key]: Number.isNaN(n) ? null : n });
}
</script>

<template>
  <div class="range-control">
    <label>
      <span class="visually-hidden">{{ filter.label }} minimum</span>
      <input
        type="number"
        inputmode="numeric"
        :min="options.min"
        :max="options.max"
        :placeholder="`${options.min}`"
        :value="value.min ?? ''"
        @input="set('min', $event.target.value)"
      />
    </label>
    <span aria-hidden="true">to</span>
    <label>
      <span class="visually-hidden">{{ filter.label }} maximum</span>
      <input
        type="number"
        inputmode="numeric"
        :min="options.min"
        :max="options.max"
        :placeholder="`${options.max}`"
        :value="value.max ?? ''"
        @input="set('max', $event.target.value)"
      />
    </label>
  </div>
</template>
