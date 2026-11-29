<script setup>
// One deck, laid out the same wherever a full decklist is shown (the Deck Builder's quick view
// and deck page, the tournament decklist popup; not the Meta Breakdown, which has no full lists):
//
//   [domains] Name [tags]                     [TCGplayer] $ / [Cardmarket] €  [×]
//   [Edit] [Copy list] [Duplicate | Add to decks] [Delete]
//   Legend | Champion (large) | Battlefield 1 (Blind Pick) | Runes                     | Energy curve
//                             | Battlefield 2 (Going 1st)  | Battlefield 3 (Going 2nd) | Power costs + rune split
//   (the two rows as tall as the legend's image, their top and bottom level with it)
//   Main deck
//   Sideboard
//
// The name can be renamed by clicking it only where `renamable` is set (the Deck Builder).
// The energy curve (the deck page Overview's, compact: by type, with the average and type counts)
// and the power costs (a donut, the rune split in its middle; keys stacked left) use the main
// deck and the champion, never the sideboard. Hover a card for a larger image; click it for its details (`open`).
import { computed, nextTick, ref } from 'vue';
import { hoverPreview } from '../library/hoverPreview.js';
import { cardStore } from '../stores/cards.js';
import { glyphStore } from '../stores/glyphs.js';
import { deckTotals } from '../library/deck.js';
import { formatEur, formatUsd } from '../prices.js';
import { deckDomains, deckSections, deckStats } from '../builder/deckView.js';
import { DECK_TAGS, tagClass } from '../builder/tags.js';
import { powerPie, runeSplit } from '../builder/overview.js';
import TypeCurve from './TypeCurve.vue';
import DomainDonut from './DomainDonut.vue';
import DeckTile from './DeckTile.vue';
import GlyphIcon from './GlyphIcon.vue';

const props = defineProps({
  deck: { type: Object, required: true }, // { name, tags, legend, champion, battlefields, runes, main, sideboard }
  lookup: { type: Map, required: true },
  name: { type: String, default: '' }, // the title (defaults to deck.name)
  subtitle: { type: String, default: '' },
  renamable: { type: Boolean, default: false },
  closable: { type: Boolean, default: false },
  editable: { type: Boolean, default: false }, // show Edit
  deletable: { type: Boolean, default: false }, // show Delete
  duplicateLabel: { type: String, default: 'Duplicate' }, // "Add to decks" for tournament decks
  duplicateTitle: { type: String, default: '' },
  duplicateBusy: { type: Boolean, default: false },
  duplicateDisabled: { type: Boolean, default: false },
  showActions: { type: Boolean, default: true },
  missing: { type: Array, default: () => [] }, // card names we couldn't match (tournament decks)
  notice: { type: String, default: '' },
  headOnly: { type: Boolean, default: false }, // just the header (the deck page, above its tabs)
  emptyTags: { type: Boolean, default: false }, // keep the tags' place with "No tags" (the deck page)
  tagToggles: { type: Boolean, default: false }, // every deck tag as a toggle, grey until on (the Edit tab)
});
const emit = defineEmits(['rename', 'edit', 'copy', 'duplicate', 'delete', 'close', 'open', 'tag']);
const hasTag = (t) => tags.value.some((x) => x.toLowerCase() === t.toLowerCase());

const title = computed(() => props.name || props.deck.name || 'Deck');
// Hovering the name shows the legend's card (as the Meta Breakdown's legend names do)
const legendCard = computed(() => (props.deck.legend ? props.lookup.get(props.deck.legend) ?? null : null));
const at = (e) => ({ x: e.clientX, y: e.clientY });
const previewOn = {
  mouseenter: (e) => legendCard.value && hoverPreview.enter(legendCard.value, at(e), e.currentTarget),
  mousemove: (e) => hoverPreview.move(at(e)),
  mouseleave: () => hoverPreview.leave(),
  mousedown: () => hoverPreview.leave(),
};
const tags = computed(() => props.deck.tags ?? []);
const sections = computed(() => deckSections(props.deck, props.lookup));
const domains = computed(() => deckDomains(props.deck, props.lookup));
const stats = computed(() => deckStats(props.deck, props.lookup));
const pricesOn = computed(() => Boolean(cardStore.state.meta?.prices?.enabled));
const totals = computed(() => deckTotals(props.deck, props.lookup));
const whole = (fmt, v) => fmt(v)?.replace(/\.00$/, '') ?? '–'; // as the Meta Breakdown shows deck prices
const hasCurve = computed(() => stats.value.counted > 0);
const power = computed(() => powerPie(props.deck, props.lookup));
const runeShares = computed(() => runeSplit(props.deck, props.lookup));
const top = computed(() => ['legend', 'champion'].map((id) => sections.value[id]).filter(Boolean));
// The battlefields one by one, in the deck's order (1st top left, 2nd and 3rd along the bottom)
// The battlefields' roles, in the order they were added
const BF_ROLES = ['Blind Pick', 'Going 1st', 'Going 2nd'];
const battlefields = computed(() => (sections.value.battlefields?.rows ?? []).flatMap((r) => Array.from({ length: r.qty }, () => r)));
// Runes: a pile the size of the legend's card, the most copies at the top left and the fewest at
// the bottom right (any others in between, along the diagonal)
const runes = computed(() => {
  const s = sections.value.runes;
  if (!s) return null;
  const rows = [...s.rows].sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
  const step = rows.length > 1 ? 1 / (rows.length - 1) : 0;
  return { ...s, rows: rows.map((r, i) => ({ ...r, style: { '--at': i * step, zIndex: i + 1 } })) };
});
const rest = computed(() => ['main', 'sideboard'].map((id) => sections.value[id]).filter(Boolean));

// --- rename: click the name (only where renamable) -----------------------------------------------
const renaming = ref(false);
const draft = ref('');
const input = ref(null);
async function startRename() {
  if (!props.renamable) return;
  draft.value = title.value;
  renaming.value = true;
  await nextTick();
  input.value?.select();
}
function finishRename(keep) {
  if (!renaming.value) return;
  renaming.value = false;
  const next = draft.value.trim();
  if (keep && next && next !== title.value) emit('rename', next);
}
defineExpose({ renaming });
</script>

<template>
  <div class="dv-root">
    <!-- The header and its note, with a line beneath (like every section header) -->
    <div class="section-head dv-headline">
      <header class="dv-head">
        <div class="dv-title">
          <span v-if="domains.length" class="dv-domains" :aria-label="domains.join(', ')">
            <template v-for="d in domains" :key="d"><GlyphIcon v-if="glyphStore.domainGlyph(d)" :glyph="glyphStore.domainGlyph(d)" /></template>
          </span>
          <input
            v-if="renaming"
            ref="input"
            v-model="draft"
            class="quick-name-input"
            maxlength="100"
            aria-label="Deck name"
            @keydown.enter.prevent="finishRename(true)"
            @keydown.esc.stop.prevent="finishRename(false)"
            @blur="finishRename(true)"
          />
          <h2 v-else-if="renamable"><button type="button" class="quick-name" title="Click to rename" v-on="previewOn" @click="startRename">{{ title }}</button></h2>
          <h2 v-else><span class="dv-name" v-on="previewOn">{{ title }}</span></h2>
          <slot name="after-name" /><!-- e.g. the deck page's ☰ menu -->
          <span v-if="tagToggles" class="quick-tags" role="group" aria-label="Tags">
            <button
              v-for="t in DECK_TAGS"
              :key="t.id"
              type="button"
              :class="['b-tag', 'b-tag-toggle', hasTag(t.id) ? tagClass(t.id) : 'off']"
              :aria-pressed="hasTag(t.id)"
              @click="emit('tag', t.id)"
            >
              {{ t.id }}
            </button>
          </span>
          <span v-else-if="tags.length || emptyTags" class="quick-tags" aria-label="Tags">
            <span v-for="t in tags" :key="t" :class="['b-tag', tagClass(t)]">{{ t }}</span>
            <span v-if="!tags.length" class="b-tag b-tag-empty">No tags</span>
          </span>
        </div>
        <div v-if="pricesOn" class="dv-prices cost" :title="totals.missingUsd || totals.missingEur ? `Without a price: ${totals.missingUsd} on TCGplayer, ${totals.missingEur} on Cardmarket` : 'Every card, sideboard included'">
          <span v-if="headOnly" class="dv-price-label">Price –</span>
          <span class="cost-price"><img src="/brand/tcgplayer.png" alt="TCGplayer" width="16" height="16" />{{ whole(formatUsd, totals.usd) }}</span>
          <span class="cost-sep" aria-hidden="true">/</span>
          <span class="cost-price"><img src="/brand/cardmarket.png" alt="Cardmarket" width="16" height="16" />{{ whole(formatEur, totals.eur) }}</span>
        </div>
        <button v-if="closable" type="button" class="detail-close dv-close" aria-label="Close" @click="emit('close')">×</button>
      </header>
      <p v-if="subtitle" class="deck-note dv-subtitle">{{ subtitle }}</p>
    </div>

    <template v-if="!headOnly">
    <div v-if="showActions" class="deck-modal-actions dv-actions">
      <button v-if="editable" type="button" class="deck-button" title="Open in the deck builder" @click="emit('edit')">Edit</button>
      <button type="button" class="deck-button" @click="emit('copy')">Copy list</button>
      <button type="button" class="deck-button" :disabled="duplicateDisabled || duplicateBusy" :title="duplicateTitle" @click="emit('duplicate')">
        {{ duplicateBusy ? `${duplicateLabel}…` : duplicateLabel }}
      </button>
      <button v-if="deletable" type="button" class="deck-button danger" @click="emit('delete')">Delete</button>
      <slot name="actions" />
      <span v-if="notice" class="deck-note" role="status">{{ notice }}</span>
    </div>

    <p v-if="!top.length && !sections.battlefields && !rest.length" class="status">This deck has no cards yet.</p>
    <div v-else class="dv-top">
      <!-- Left: the legend and champion, large -->
      <div v-if="top.length" class="dv-hero">
        <section v-for="s in top" :key="s.id" :class="['deck-modal-section', 'dv-section', s.id]">
          <h3>{{ s.label }} <span class="deck-count">{{ s.count }}</span></h3>
          <div class="deck-modal-cards">
            <template v-for="r in s.rows" :key="r.id">
              <DeckTile v-if="r.card" :card="r.card" :id="r.id" :qty="r.qty" :label="`${r.qty} ${r.name}: details`" preview @open="emit('open', r.card)" />
              <span v-else class="deck-modal-text">{{ r.qty }} {{ r.name }}</span>
            </template>
          </div>
        </section>
      </div>
      <!-- Then the rune pile, and four quadrants as tall as the legend's image:
           battlefield 1 | average energy + curve
           battlefield 2 | battlefield 3 -->
      <!-- Beside them, as tall as the legend's image (tops and bottoms level with it):
           battlefield 1 | runes        | energy curve (with the average and card types)
           battlefield 2 | battlefield 3 | power costs and rune split -->
      <div :class="['dv-grid', { 'no-runes': !runes }]">
        <h3 class="dv-grid-head dv-head-bf">Battlefields <span class="deck-count">{{ sections.battlefields?.count ?? 0 }}</span></h3>
        <h3 v-if="runes" class="dv-grid-head dv-head-runes">{{ runes.label }} <span class="deck-count">{{ runes.count }}</span></h3>
        <div v-for="(b, i) in battlefields.slice(0, 3)" :key="`${b.id}-${i}`" :class="['dv-quad', 'dv-bf', `dv-bf-${i + 1}`]">
          <DeckTile v-if="b.card" :card="b.card" :id="b.id" :label="`${b.name} (${BF_ROLES[i]}): details`" preview @open="emit('open', b.card)" />
          <span v-else class="deck-modal-text">{{ b.name }}</span>
          <span class="dv-bf-role">{{ BF_ROLES[i] }}</span>
        </div>
        <div v-if="runes" class="dv-quad dv-runes">
          <div class="dv-rune-stack">
            <div v-for="r in runes.rows" :key="r.id" class="dv-rune" :style="r.style">
              <DeckTile v-if="r.card" :card="r.card" :id="r.id" :qty="r.qty" :label="`${r.qty} ${r.name}: details`" preview @open="emit('open', r.card)" />
              <span v-else class="deck-modal-text">{{ r.qty }} {{ r.name }}</span>
            </div>
          </div>
        </div>
        <TypeCurve v-if="hasCurve" class="dv-quad dv-curve" :deck="deck" :lookup="lookup" compact />
        <DomainDonut
          v-if="hasCurve"
          class="ov-box dv-quad dv-stats"
          :power="power"
          :runes="runeShares"
          hint="Power symbols in the main deck and champion, every copy. A hybrid card's can be paid with either domain, so they count once."
        />
      </div>
    </div>
    <!-- More than three battlefields (an overfilled deck): the rest on a row of their own -->
    <section v-if="battlefields.length > 3" class="deck-modal-section">
      <h3>More battlefields</h3>
      <div class="deck-modal-cards dv-bf-extra">
        <template v-for="(b, i) in battlefields.slice(3)" :key="`${b.id}-x${i}`">
          <DeckTile v-if="b.card" :card="b.card" :id="b.id" :label="`${b.name}: details`" preview @open="emit('open', b.card)" />
          <span v-else class="deck-modal-text">{{ b.name }}</span>
        </template>
      </div>
    </section>

    <section v-for="s in rest" :key="s.id" :class="['deck-modal-section', s.id]">
      <h3>{{ s.label }} <span class="deck-count">{{ s.count }}</span></h3>
      <div class="deck-modal-cards">
        <template v-for="r in s.rows" :key="r.id">
          <DeckTile v-if="r.card" :card="r.card" :id="r.id" :qty="r.qty" :label="`${r.qty} ${r.name}: details`" preview @open="emit('open', r.card)" />
          <span v-else class="deck-modal-text">{{ r.qty }} {{ r.name }}</span>
        </template>
      </div>
    </section>
    <section v-if="missing.length" class="deck-modal-section">
      <h3>Not in our card data</h3>
      <p class="deck-note">{{ missing.join(', ') }}</p>
    </section>
    </template>
  </div>
</template>
