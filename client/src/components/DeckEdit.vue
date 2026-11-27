<script setup>
// The deck page's Edit tab, in two halves:
//
//   [Search card names…]                                   | one box: Legend, Champion,
//   [Legend | Champion | Battlefields | Mainboard | ...]    |   Battlefields, Mainboard,
//   search results for the tab: left-click adds, right-click |   Sideboard, Runes, each a table:
//   removes, "i" for details, copies in the deck at the foot | No. (+ n −) | Name | Type | Cost | ×
//
// The search keeps to the legend's domains. Adding moves along the tabs: a legend opens Champion,
// a champion opens Battlefields, the third battlefield opens the mainboard; never further. In the
// tables, click a row to add a copy, right-click it to remove one; click a name for the card's
// details, hover it for a larger image. Changes go out through `change`.
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { cardStore } from '../stores/cards.js';
import { glyphStore } from '../stores/glyphs.js';
import { hoverPreview } from '../library/hoverPreview.js';
import { EDIT_TABS, addTo, canAddCopy, countIn, deckTables, legendDomains, removeAll, removeCardFrom, removeOne, searchTab } from '../builder/edit.js';
import DeckTile from './DeckTile.vue';
import GlyphIcon from './GlyphIcon.vue';

const props = defineProps({
  deck: { type: Object, required: true },
  lookup: { type: Map, required: true },
});
const emit = defineEmits(['change', 'open']);

const tab = ref('legend');
const query = ref('');
// The search keeps to the legend's domains (none chosen yet: every card)
const domains = computed(() => legendDomains(props.deck, props.lookup));

const message = ref('');
let messageTimer = 0;
function say(text) {
  message.value = text;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => (message.value = ''), 3500);
}
onBeforeUnmount(() => clearTimeout(messageTimer));

// --- search results (drawn a batch per frame, so long lists don't block) --------------------
const results = computed(() =>
  searchTab(cardStore.cards.value ?? [], { tab: tab.value, query: query.value, domains: domains.value, deck: props.deck, lookup: props.lookup }),
);
const BATCH = 60;
const shown = ref(BATCH);
let frame = 0;
function grow() {
  cancelAnimationFrame(frame);
  if (shown.value >= results.value.length) return;
  frame = requestAnimationFrame(() => {
    shown.value += BATCH;
    grow();
  });
}
watch(results, () => {
  shown.value = BATCH;
  grow();
}, { immediate: true });
onBeforeUnmount(() => cancelAnimationFrame(frame));
const visible = computed(() => results.value.slice(0, shown.value));

function apply(r) {
  if (r.error) return say(r.error), false;
  emit('change', r.deck);
  return true;
}
function addResult(card) {
  const section = tab.value;
  const r = addTo(props.deck, section, card, props.lookup);
  if (!apply(r)) return;
  if (r.next) {
    tab.value = r.next;
    query.value = '';
  }
}

const countOf = (card) => countIn(props.deck, tab.value, card, props.lookup);
const removeResult = (card) => {
  hoverPreview.leave();
  if (countOf(card)) emit('change', removeCardFrom(props.deck, tab.value, card, props.lookup));
};
function details(card) {
  hoverPreview.leave();
  emit('open', card);
}

// --- the tables ---------------------------------------------------------------------------------
const tables = computed(() => deckTables(props.deck, props.lookup));
const SINGLE = new Set(['legend', 'champion', 'battlefields']);
const canAdd = (section, row) => canAddCopy(props.deck, section, row.card, props.lookup);
function addCopy(section, row) {
  if (!canAdd(section, row)) return;
  apply(addTo(props.deck, section, row.card, props.lookup));
}
const removeCopy = (section, row) => emit('change', removeOne(props.deck, section, row.id));
const removeRow = (section, row) => emit('change', removeAll(props.deck, section, row.id));
const energyGlyph = (e) => (e === null || e === undefined || e === '' ? null : glyphStore.getGlyph(`rb_energy_${Math.min(12, Number(e))}`));
const at = (e) => ({ x: e.clientX, y: e.clientY });
const nameHover = (row) => ({
  mouseenter: (e) => row.card && hoverPreview.enter(row.card, at(e), e.currentTarget),
  mousemove: (e) => hoverPreview.move(at(e)),
  mouseleave: () => hoverPreview.leave(),
});
function openRow(row) {
  hoverPreview.leave();
  if (row.card) emit('open', row.card);
}
</script>

<template>
  <div class="ed-root">
    <div class="ed-search-side">
      <div class="ed-bar">
        <input v-model="query" type="search" class="search ed-search" placeholder="Search card names…" aria-label="Search card names" />
        <nav class="segmented ed-tabs" aria-label="What to add">
          <button v-for="t in EDIT_TABS" :key="t.id" type="button" :class="{ active: tab === t.id }" :aria-pressed="tab === t.id" @click="tab = t.id">{{ t.label }}</button>
        </nav>
      </div>
      <p v-if="message" class="deck-message ed-message" role="alert">{{ message }}</p>
      <div class="ov-box ed-results" :aria-label="`Add to ${EDIT_TABS.find((t) => t.id === tab).label}`">
        <div v-if="visible.length" class="ed-results-grid">
          <div v-for="c in visible" :key="c.id" class="ed-tile" @contextmenu.prevent="removeResult(c)">
            <DeckTile :card="c" :id="c.id" :label="`Add ${c.name}`" preview @open="addResult(c)" />
            <button type="button" class="ed-info" :aria-label="`${c.name}: details`" title="Details" @click.stop="details(c)">i</button>
            <span v-if="countOf(c)" class="ed-tile-count" :title="`${countOf(c)} in the deck`">×{{ countOf(c) }}</span>
          </div>
        </div>
        <p v-else class="status">No cards match.</p>
      </div>
    </div>

    <div class="ov-box ed-deck" aria-label="The deck">
      <section v-for="s in tables" :key="s.id" class="ed-section" :aria-label="s.label">
        <h3 class="dv-stat-label">
          {{ s.label }} <span :class="['deck-count', { over: s.count > s.limit }]">{{ s.count }}/{{ s.limit }}</span>
        </h3>
        <table v-if="s.rows.length" class="ed-table">
          <thead>
            <tr>
              <th class="ed-no">No.</th>
              <th>Name</th>
              <th class="ed-type-col">Type</th>
              <th class="ed-cost-col">Cost</th>
              <th class="ed-x"><span class="visually-hidden">Remove</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in s.rows" :key="r.id" :class="{ 'ed-unknown': !r.card }" @click="addCopy(s.id, r)" @contextmenu.prevent="removeCopy(s.id, r)">
              <td class="ed-no">
                <span class="ed-counter">
                  <button v-if="!SINGLE.has(s.id)" type="button" class="ed-step" :disabled="!canAdd(s.id, r)" :aria-label="`Add a copy of ${r.name}`" @click.stop="addCopy(s.id, r)">+</button>
                  <b>{{ r.qty }}</b>
                  <button v-if="!SINGLE.has(s.id)" type="button" class="ed-step" :aria-label="`Remove a copy of ${r.name}`" @click.stop="removeCopy(s.id, r)">−</button>
                </span>
              </td>
              <td class="ed-name">
                <button type="button" class="ed-name-button" v-on="nameHover(r)" @click.stop="openRow(r)">{{ r.name }}</button>
              </td>
              <td class="ed-type">{{ r.type }}</td>
              <td class="ed-cost">
                <span class="ed-cost-icons" :aria-label="`${r.energy ?? 'no'} energy${r.power.length ? `, ${r.power.length} power` : ''}`">
                  <template v-if="r.energy !== null && r.energy !== undefined">
                    <GlyphIcon v-if="energyGlyph(r.energy)" :glyph="energyGlyph(r.energy)" class="ed-energy" />
                    <b v-else>{{ r.energy }}</b>
                  </template>
                  <span v-for="(p, pi) in r.power" :key="pi" :class="['ed-power', { hybrid: p.length > 1 }]">
                    <template v-for="d in p" :key="d"><GlyphIcon v-if="glyphStore.domainGlyph(d)" :glyph="glyphStore.domainGlyph(d)" /></template>
                  </span>
                </span>
              </td>
              <td class="ed-x">
                <button type="button" class="ed-remove" :aria-label="`Remove every ${r.name}`" title="Remove all" @click.stop="removeRow(s.id, r)">×</button>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-else class="deck-note">Empty</p>
      </section>
    </div>
  </div>
</template>
