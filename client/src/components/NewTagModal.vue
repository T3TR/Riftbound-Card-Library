<script setup>
// The "New tag" popup (from "+ New Tag" in the New deck / synergy / combo popup): a name, a
// colour picker with its hex code and RGB values (either can be typed in), and a live preview of
// the tag below the name. Create (or Enter) emits `create` with { name, color }; Escape, Cancel
// or a click outside closes it.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { hexToRgb, rgbToHex } from '../builder/tags.js';
import TagChip from './TagChip.vue';

const props = defineProps({
  noun: { type: String, default: 'deck' }, // whose tags: 'deck' | 'synergy' | 'combo'
  taken: { type: Array, default: () => [] }, // the names already in use
  busy: { type: Boolean, default: false },
  error: { type: String, default: '' },
});
const emit = defineEmits(['create', 'close']);
const name = ref('');
const color = ref('#3f8fd4');
const hexDraft = ref(color.value);
const input = ref(null);

const rgb = computed(() => hexToRgb(color.value));
const shown = computed(() => name.value.trim() || 'New tag');
const clash = computed(() => props.taken.some((t) => t.toLowerCase() === name.value.trim().toLowerCase()));
const canCreate = computed(() => Boolean(name.value.trim()) && !clash.value && !props.busy);

function pick(hex) {
  color.value = hex.toLowerCase();
  hexDraft.value = color.value;
}
// The hex code: taken when it is whole ("#a1b2c3", with or without the #)
function typeHex(v) {
  hexDraft.value = v;
  const h = v.trim().startsWith('#') ? v.trim() : `#${v.trim()}`;
  if (hexToRgb(h)) color.value = h.toLowerCase();
}
// One RGB value (0-255)
function typeRgb(part, v) {
  const n = Math.max(0, Math.min(255, Math.round(Number(v) || 0)));
  const hex = rgbToHex({ ...rgb.value, [part]: n });
  if (hex) pick(hex);
}
function submit() {
  if (canCreate.value) emit('create', { name: name.value.trim().replace(/\s+/g, ' '), color: color.value });
}
const onKey = (e) => e.key === 'Escape' && (e.stopPropagation(), emit('close'));
onMounted(() => {
  window.addEventListener('keydown', onKey, true);
  input.value?.focus();
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true));
</script>

<template>
  <div class="detail-backdrop confirm-backdrop new-tag-backdrop" @click.self="emit('close')">
    <form class="confirm-modal new-deck-modal new-tag-modal" role="dialog" aria-modal="true" aria-labelledby="new-tag-title" @submit.prevent="submit">
      <h2 id="new-tag-title">New {{ noun }} tag</h2>
      <label class="new-deck-field">
        <span>Name</span>
        <input ref="input" v-model="name" type="text" class="search" maxlength="30" placeholder="Tag name" />
      </label>
      <div class="new-tag-preview" aria-label="Preview">
        <TagChip :name="shown" :color="color" />
      </div>
      <p v-if="clash" class="error" role="alert">There's already a {{ noun }} tag called {{ name.trim() }}.</p>
      <div class="new-deck-field">
        <span id="new-tag-colour">Colour</span>
        <div class="new-tag-colour" role="group" aria-labelledby="new-tag-colour">
          <input type="color" class="new-tag-picker" :value="color" aria-label="Pick a colour" @input="pick($event.target.value)" />
          <label class="new-tag-code">
            <small>Hex</small>
            <input type="text" class="search" maxlength="7" spellcheck="false" :value="hexDraft" aria-label="Hex code" @input="typeHex($event.target.value)" @blur="hexDraft = color" />
          </label>
          <label v-for="part in ['r', 'g', 'b']" :key="part" class="new-tag-code new-tag-rgb">
            <small>{{ part.toUpperCase() }}</small>
            <input type="number" class="search" min="0" max="255" :value="rgb?.[part] ?? 0" :aria-label="`${{ r: 'Red', g: 'Green', b: 'Blue' }[part]} (0 to 255)`" @change="typeRgb(part, $event.target.value)" />
          </label>
        </div>
        <small class="deck-note">rgb({{ rgb?.r }}, {{ rgb?.g }}, {{ rgb?.b }}) · {{ color }}</small>
      </div>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="confirm-actions">
        <button type="submit" class="deck-button" :disabled="!canCreate">{{ busy ? 'Creating…' : 'Create' }}</button>
        <button type="button" class="deck-button" :disabled="busy" @click="emit('close')">Cancel</button>
      </div>
    </form>
  </div>
</template>
