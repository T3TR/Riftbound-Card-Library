<script setup>
// The "New tag" popup (from "+ New Tag" in the New deck / synergy / combo popup).
//   Left:  the name; below it a live preview of the tag (centred in its box); below that the
//          colour: a swatch, then the hex code and the RGB values, each editable and each with
//          a copy button.
//   Right: the colour picker itself: a colour square (saturation and brightness), the rainbow
//          bar (hue) and, where the browser has one, an eyedropper to pick a colour off the screen.
//   Below, centred: Save and Cancel. Save (or Enter) emits `create` with { name, color };
//   Escape, Cancel or a click outside closes it.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { formatRgb, hexToRgb, hsvToRgb, parseRgb, rgbToHex, rgbToHsv } from '../builder/tags.js';
import TagChip from './TagChip.vue';

const props = defineProps({
  noun: { type: String, default: 'deck' }, // whose tags: 'deck' | 'synergy' | 'combo'
  taken: { type: Array, default: () => [] }, // the names already in use
  busy: { type: Boolean, default: false },
  error: { type: String, default: '' },
});
const emit = defineEmits(['create', 'close']);
const name = ref('');
const input = ref(null);

// --- the colour: kept as hue / saturation / brightness so the picker doesn't jump ----------------
const START = '#3f8fd4';
const hsv = ref(rgbToHsv(hexToRgb(START)));
const rgb = computed(() => hsvToRgb(hsv.value));
const color = computed(() => rgbToHex(rgb.value));
const hueColor = computed(() => rgbToHex(hsvToRgb({ h: hsv.value.h, s: 1, v: 1 })));
const setRgb = (value) => {
  const next = rgbToHsv(value);
  // A grey has no hue (and black no saturation): keep the picker's
  hsv.value = { h: next.s ? next.h : hsv.value.h, s: next.v ? next.s : hsv.value.s, v: next.v };
};

// The two fields: what's typed stays while it's being typed; a whole value sets the colour
const hexDraft = ref(null);
const rgbDraft = ref(null);
const hexShown = computed(() => hexDraft.value ?? color.value);
const rgbShown = computed(() => rgbDraft.value ?? formatRgb(rgb.value));
function typeHex(v) {
  hexDraft.value = v;
  const h = hexToRgb(v.trim().startsWith('#') ? v.trim() : `#${v.trim()}`);
  if (h) setRgb(h);
}
function typeRgb(v) {
  rgbDraft.value = v;
  const parsed = parseRgb(v);
  if (parsed) setRgb(parsed);
}

// --- the picker --------------------------------------------------------------------------------
const square = ref(null);
const bar = ref(null);
const clamp = (x) => Math.max(0, Math.min(1, x));
function track(el, e, apply) {
  const at = (ev) => {
    const r = el.getBoundingClientRect();
    apply(clamp((ev.clientX - r.left) / r.width), clamp((ev.clientY - r.top) / r.height));
  };
  hexDraft.value = rgbDraft.value = null;
  at(e);
  const move = (ev) => at(ev);
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}
const onSquare = (e) => track(square.value, e, (x, y) => (hsv.value = { ...hsv.value, s: x, v: 1 - y }));
const onBar = (e) => track(bar.value, e, (x) => (hsv.value = { ...hsv.value, h: Math.min(x * 360, 359.9) }));
// Arrow keys move the picker too
function keySquare(e) {
  const step = e.shiftKey ? 0.1 : 0.02;
  const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
  if (!d) return;
  e.preventDefault();
  hexDraft.value = rgbDraft.value = null;
  hsv.value = { ...hsv.value, s: clamp(hsv.value.s + d[0]), v: clamp(hsv.value.v + d[1]) };
}
function keyBar(e) {
  const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
  if (!d) return;
  e.preventDefault();
  hexDraft.value = rgbDraft.value = null;
  hsv.value = { ...hsv.value, h: Math.max(0, Math.min(359.9, hsv.value.h + d * (e.shiftKey ? 15 : 3))) };
}
const canDrop = typeof window !== 'undefined' && 'EyeDropper' in window;
async function eyedrop() {
  try {
    const { sRGBHex } = await new window.EyeDropper().open();
    const h = hexToRgb(sRGBHex);
    if (h) {
      hexDraft.value = rgbDraft.value = null;
      setRgb(h);
    }
  } catch {
    // cancelled
  }
}

// --- copy buttons ------------------------------------------------------------------------------
const copied = ref('');
let copiedTimer = 0;
async function copy(what) {
  try {
    await navigator.clipboard.writeText(what === 'hex' ? color.value : formatRgb(rgb.value));
    copied.value = what;
  } catch {
    copied.value = '';
  }
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => (copied.value = ''), 1200);
}

// --- save --------------------------------------------------------------------------------------
const shown = computed(() => name.value.trim() || 'New tag');
const clash = computed(() => props.taken.some((t) => t.toLowerCase() === name.value.trim().toLowerCase()));
const canCreate = computed(() => Boolean(name.value.trim()) && !clash.value && !props.busy);
function submit() {
  if (canCreate.value) emit('create', { name: name.value.trim().replace(/\s+/g, ' '), color: color.value });
}
const onKey = (e) => e.key === 'Escape' && (e.stopPropagation(), emit('close'));
onMounted(() => {
  window.addEventListener('keydown', onKey, true);
  input.value?.focus();
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey, true);
  clearTimeout(copiedTimer);
});
</script>

<template>
  <div class="detail-backdrop confirm-backdrop new-tag-backdrop" @click.self="emit('close')">
    <form class="confirm-modal new-tag-modal" role="dialog" aria-modal="true" aria-labelledby="new-tag-title" @submit.prevent="submit">
      <h2 id="new-tag-title">New {{ noun }} tag</h2>
      <div class="new-tag-body">
        <div class="new-tag-left">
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
              <span class="new-tag-swatch" :style="{ background: color }" aria-hidden="true" />
              <span class="new-tag-code">
                <input type="text" class="search new-tag-hex" maxlength="7" spellcheck="false" :value="hexShown" aria-label="Hex code" @input="typeHex($event.target.value)" @blur="hexDraft = null" />
                <button type="button" class="new-tag-copy" :title="copied === 'hex' ? 'Copied' : 'Copy the hex code'" :aria-label="copied === 'hex' ? 'Copied' : 'Copy the hex code'" @click="copy('hex')">
                  <svg v-if="copied !== 'hex'" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5" /><path d="M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5" fill="none" stroke="currentColor" stroke-width="1.5" /></svg>
                  <svg v-else viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
                </button>
              </span>
              <span class="new-tag-code">
                <input type="text" class="search new-tag-rgbtext" maxlength="13" spellcheck="false" :value="rgbShown" aria-label="RGB values (red, green, blue: 0 to 255)" @input="typeRgb($event.target.value)" @blur="rgbDraft = null" />
                <button type="button" class="new-tag-copy" :title="copied === 'rgb' ? 'Copied' : 'Copy the RGB values'" :aria-label="copied === 'rgb' ? 'Copied' : 'Copy the RGB values'" @click="copy('rgb')">
                  <svg v-if="copied !== 'rgb'" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5" /><path d="M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5" fill="none" stroke="currentColor" stroke-width="1.5" /></svg>
                  <svg v-else viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
                </button>
              </span>
            </div>
          </div>
        </div>

        <div class="new-tag-picker" aria-label="Colour picker">
          <div
            ref="square"
            class="new-tag-square"
            :style="{ background: hueColor }"
            role="slider"
            tabindex="0"
            aria-label="Saturation and brightness"
            :aria-valuetext="color"
            @pointerdown.prevent="onSquare"
            @keydown="keySquare"
          >
            <span class="new-tag-square-dot" :style="{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: color }" />
          </div>
          <div class="new-tag-hue-row">
            <button v-if="canDrop" type="button" class="new-tag-dropper" title="Pick a colour from the screen" aria-label="Pick a colour from the screen" @click="eyedrop">
              <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M10.5 2.2a1.9 1.9 0 0 1 2.7 2.7L11.6 6.5l.8.8-1.1 1.1-.8-.8-5.2 5.2H3v-2.3l5.2-5.2-.8-.8 1.1-1.1.8.8z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" /></svg>
            </button>
            <div
              ref="bar"
              class="new-tag-hue"
              role="slider"
              tabindex="0"
              aria-label="Hue"
              aria-valuemin="0"
              aria-valuemax="360"
              :aria-valuenow="Math.round(hsv.h)"
              @pointerdown.prevent="onBar"
              @keydown="keyBar"
            >
              <span class="new-tag-hue-thumb" :style="{ left: `${(hsv.h / 360) * 100}%`, background: hueColor }" />
            </div>
          </div>
        </div>
      </div>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="confirm-actions">
        <button type="submit" class="deck-button" :disabled="!canCreate">{{ busy ? 'Saving…' : 'Save' }}</button>
        <button type="button" class="deck-button" :disabled="busy" @click="emit('close')">Cancel</button>
      </div>
    </form>
  </div>
</template>
