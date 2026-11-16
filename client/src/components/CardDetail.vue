<script setup>
import { computed, onBeforeUnmount, onMounted } from 'vue';

const props = defineProps({
  card: { type: Object, required: true },
});
const emit = defineEmits(['close']);

// The API's rich text is HTML from a third party. Rather than injecting it
// with v-html, keep its line breaks and render it as plain text.
const rulesText = computed(() => {
  const rich = props.card.text?.rich;
  if (!rich) return props.card.text?.plain ?? '';
  const withBreaks = rich.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n');
  const doc = new DOMParser().parseFromString(withBreaks, 'text/html');
  return (doc.body.textContent ?? '').trim();
});

const fields = computed(() => {
  const c = props.card;
  const cls = c.classification ?? {};
  const attr = c.attributes ?? {};
  return [
    ['Type', [cls.supertype, cls.type].filter(Boolean).join(' ')],
    ['Domain', (cls.domain ?? []).join(', ')],
    ['Rarity', cls.rarity],
    ['Energy', attr.energy],
    ['Might', attr.might],
    ['Power', attr.power],
    ['Set', c.set ? `${c.set.label} (${c.set.set_id})` : null],
    ['Number', c.riftbound_id],
    ['Artist', c.media?.artist],
    ['Tags', (c.tags ?? []).join(', ')],
  ].filter(([, value]) => value !== null && value !== undefined && value !== '');
});

function onKey(e) {
  if (e.key === 'Escape') emit('close');
}
onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="detail-backdrop" @click.self="emit('close')">
    <aside class="detail-panel" role="dialog" aria-modal="true" :aria-label="card.name">
      <button type="button" class="detail-close" aria-label="Close" @click="emit('close')">×</button>
      <img :src="card.media?.image_url" :alt="card.name" :class="['detail-img', card.orientation]" />
      <div class="detail-body">
        <h2>{{ card.name }}</h2>
        <dl class="detail-fields">
          <template v-for="[label, value] in fields" :key="label">
            <dt>{{ label }}</dt>
            <dd>{{ value }}</dd>
          </template>
        </dl>
        <p v-if="rulesText" class="rules-text">{{ rulesText }}</p>
        <p v-if="card.text?.flavour" class="flavour">{{ card.text.flavour }}</p>
      </div>
    </aside>
  </div>
</template>
