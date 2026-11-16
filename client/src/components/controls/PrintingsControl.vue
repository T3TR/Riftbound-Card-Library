<script setup>
// Printing toggles: variant printings are excluded unless shown here.
const props = defineProps({
  filter: { type: Object, required: true },
  value: { type: Object, required: true },
});
const emit = defineEmits(['update']);

const set = (key, checked) => emit('update', { ...props.value, [key]: checked });
</script>

<template>
  <div class="printings-control">
    <label v-for="t in filter.toggles" :key="t.key" class="option">
      <input type="checkbox" :checked="value[t.key]" @change="set(t.key, $event.target.checked)" />
      <span class="option-label">{{ t.label }}</span>
    </label>
    <label class="option">
      <input type="checkbox" :checked="value.group" @change="set('group', $event.target.checked)" />
      <span class="option-label">Group printings <small>(one tile per card)</small></span>
    </label>
  </div>
</template>
