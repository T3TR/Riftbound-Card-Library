<script setup>
import { collectionStore } from '../stores/collection.js';
import { ownedByCard, ownedLabel } from '../library/collection.js';
import { computed, onBeforeUnmount, onMounted } from 'vue';
import { glyphStore } from '../stores/glyphs.js';
import { printingCodes } from '../filters/printings.js';
import { legalityOf } from '../legality.js';
import { sizedImage } from '../images.js';
import { marketLinks } from '../prices.js';
import { cardStore } from '../stores/cards.js';
import CardText from './CardText.vue';
import GlyphIcon from './GlyphIcon.vue';

const props = defineProps({
  card: { type: Object, required: true },
  printings: { type: Array, default: () => [] }, // every printing of this card, best first
  printingsNote: { type: String, default: '' }, // e.g. in the deck builder: what choosing a printing does
});
const emit = defineEmits(['close', 'select']);

// "— N owned": copies in the collection across every printing of this card
const ownedMap = computed(() => ownedByCard(collectionStore.state.data ?? { entries: [] }, cardStore.lookup.value));
const owned = computed(() => ownedLabel(props.card, ownedMap.value));
collectionStore.init();

// "Origins · OGN-301*/298 · SIG · OVN" (same codes as the Printings dropdown)
const printingLabel = (p) => {
  const codes = printingCodes(p);
  const suffix = codes.length ? codes.join(' · ') : p.name.match(/\(([^)]*)\)\s*$/)?.[1];
  return [p.set?.label, p.public_code ?? p.riftbound_id, suffix].filter(Boolean).join(' · ');
};

// Market buttons, when prices are on (POKEWALLET_API_KEY set on the server).
const pricesOn = computed(() => Boolean(cardStore.state.meta?.prices?.enabled));
const markets = computed(() => marketLinks(props.card));
const pricesDate = computed(() => {
  const at = cardStore.state.meta?.prices?.fetchedAt;
  return at ? new Date(at).toLocaleDateString() : null;
});

const present = (v) => v !== null && v !== undefined && v !== '';
const legality = computed(() => legalityOf(props.card));

// Each field: { label, value } or { label, items: [{ glyph, text }] }
const fields = computed(() => {
  const c = props.card;
  const cls = c.classification ?? {};
  const attr = c.attributes ?? {};
  const typeText = [cls.supertype, cls.type].filter(Boolean).join(' ');
  const energyGlyph = present(attr.energy) ? glyphStore.getGlyph(`rb_energy_${attr.energy}`) : null;

  return [
    typeText && { label: 'Type', items: [{ glyph: glyphStore.cardTypeGlyph(cls.type), text: typeText }] },
    cls.domain?.length && {
      label: 'Domain',
      items: cls.domain.map((d) => ({ glyph: glyphStore.domainGlyph(d), text: d })),
    },
    present(cls.rarity) && { label: 'Rarity', value: cls.rarity },
    present(attr.energy) && {
      label: 'Energy',
      items: [energyGlyph ? { glyph: energyGlyph } : { text: String(attr.energy) }],
    },
    // Equip gear: Riot's Might for gear is the bonus the gear gives when attached.
    present(attr.might_bonus)
      ? { label: 'Might bonus', items: [{ glyph: glyphStore.getGlyph('rb_might'), text: `+${attr.might_bonus}` }] }
      : present(attr.might) && { label: 'Might', items: [{ glyph: glyphStore.getGlyph('rb_might'), text: String(attr.might) }] },
    present(attr.power) && { label: 'Power', value: attr.power },
    c.set && { label: 'Set', value: `${c.set.label} (${c.set.set_id})` },
    present(c.public_code ?? c.riftbound_id) && { label: 'Number', value: c.public_code ?? c.riftbound_id },
    present(c.media?.artist) && { label: 'Artist', items: [{ glyph: glyphStore.getGlyph('rb_artist'), text: c.media.artist }] },
    c.tags?.length && { label: 'Tags', value: c.tags.join(', ') },
    { label: 'Legality', value: legality.value.summary, banned: legality.value.active.length > 0 },
  ].filter(Boolean);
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
        <h2>{{ card.name }} <span class="detail-owned" :title="owned.title || undefined">{{ owned.text }}</span></h2>
        <p v-if="legality.banned" class="banned-line">Banned</p>
        <dl class="detail-fields">
          <template v-for="field in fields" :key="field.label">
            <dt>{{ field.label }}</dt>
            <dd v-if="field.items">
              <span v-for="(item, i) in field.items" :key="i" class="field-item">
                <GlyphIcon v-if="item.glyph" :glyph="item.glyph" />
                <span v-if="item.text">{{ item.text }}</span>
              </span>
            </dd>
            <dd v-else :class="{ 'banned-text': field.banned }">{{ field.value }}</dd>
          </template>
        </dl>
        <CardText v-if="card.text?.rich || card.text?.plain" :rich="card.text.rich" :plain="card.text.plain" />
        <p v-if="card.text?.flavour" class="flavour">{{ card.text.flavour }}</p>

        <div v-if="pricesOn" class="market-links">
          <a
            v-for="m in markets"
            :key="m.id"
            :href="m.url"
            target="_blank"
            rel="noopener noreferrer"
            class="market-link"
            :title="m.price ? `${m.label} ${m.kind} price${m.finish ? ` (${m.finish})` : ''} - opens ${m.label}` : `Search ${m.label}`"
          >
            <img :src="m.logo" alt="" width="20" height="20" />
            <span class="market-name">{{ m.label }} <small>{{ m.kind }}</small></span>
            <span class="market-price">{{ m.price ?? 'Search' }}</span>
          </a>
          <p v-if="pricesDate" class="market-note">Prices updated {{ pricesDate }}</p>
        </div>

        <section v-if="printings.length > 1" class="printings">
          <h3>Printings ({{ printings.length }})</h3>
          <p v-if="printingsNote" class="printings-note">{{ printingsNote }}</p>
          <ul>
            <li v-for="p in printings" :key="p.id">
              <button
                type="button"
                :class="['printing', { current: p.id === card.id }]"
                :aria-current="p.id === card.id ? 'true' : undefined"
                @click="emit('select', p)"
              >
                <img :src="sizedImage(p.media?.image_url, 120)" alt="" loading="lazy" :class="['printing-thumb', p.orientation]" />
                <span>
                  <span class="printing-rarity">
                    {{ p.classification?.rarity }}
                    <span v-if="p._n?.isBase" class="base-tag">Base</span>
                  </span>
                  {{ printingLabel(p) }}
                </span>
                <span v-if="pricesOn" class="printing-prices">
                  <span v-for="m in marketLinks(p)" :key="m.id" :title="`${m.label} ${m.kind} price`" :aria-label="`${m.label} ${m.kind}: ${m.price ?? 'no price'}`">
                    <img :src="m.logo" alt="" width="14" height="14" />{{ m.price ?? '–' }}
                  </span>
                </span>
              </button>
            </li>
          </ul>
        </section>
      </div>
    </aside>
  </div>
</template>
