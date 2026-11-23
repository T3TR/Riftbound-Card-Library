<script setup>
// "Sort [field] [↑/↓]", the same on every page bar.
import { useId } from 'vue';
defineProps({
  sorts: { type: Array, required: true }, // [{ value, label }]
  sort: { type: String, required: true },
  dir: { type: String, required: true }, // 'asc' | 'desc'
});
const emit = defineEmits(['update:sort', 'update:dir']);
const id = `sort-${useId()}`;
</script>

<template>
  <div class="sort">
    <label :for="id">Sort</label>
    <select :id="id" :value="sort" @change="emit('update:sort', $event.target.value)">
      <option v-for="s in sorts" :key="s.value" :value="s.value">{{ s.label }}</option>
    </select>
    <button
      type="button"
      class="dir-button"
      :title="dir === 'asc' ? 'Ascending' : 'Descending'"
      :aria-label="dir === 'asc' ? 'Ascending; switch to descending' : 'Descending; switch to ascending'"
      @click="emit('update:dir', dir === 'asc' ? 'desc' : 'asc')"
    >
      {{ dir === 'asc' ? '↑' : '↓' }}
    </button>
  </div>
</template>
