<script setup>
// The deck page's Edit tab, in two halves:
//
//   [Search cards…]                                          | one box:  Legend       | Champion
//   [Legend | Champion | Battlefields | Mainboard | ... Runes] |          Battlefields | Runes
//   search results for the tab: left-click adds, right-click |           Mainboard (with the champion, of 40)
//   removes, "i" for details, copies in the deck at the foot |           Sideboard
//
// It opens on the first of Legend, Champion, Battlefields that isn't full (else the mainboard).
// The search matches names and rules text and keeps to the legend's domains. Adding moves along
// the tabs: a legend opens Champion, a champion Battlefields, the third battlefield the
// mainboard; never further. Removing a legend, champion or battlefield goes back to its tab. Legend, champion, battlefields and runes are plain lists (hover a name for a
// larger image, click it for details, right-click removes a copy, × the card; a click elsewhere on a
// rune's row adds a copy, up to 12); the mainboard and
// sideboard are tables (No. − n + | Name | Type | Cost | ×; click a row to add a copy,
// right-click or − to remove one, × to remove the card). The champion is listed in the mainboard
// and removed or dragged there like any card.
// Drag rows to reorder the battlefields, mainboard and sideboard, or to move cards between the
// mainboard and sideboard.
// The search bar (search, tabs, + Add combo) sticks just below the page bar while the page
// scrolls, so it can always be used; the page bar's height is measured into --ed-top.
// Changes go out through `change`.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { cardStore } from '../stores/cards.js';
import { groupStore } from '../stores/library.js';
import { insertSummary } from '../library/deck.js';
import { glyphStore } from '../stores/glyphs.js';
import { hoverPreview } from '../library/hoverPreview.js';
import { EDIT_TABS, REORDER, addCombo, addTo, backTo, canAddCopy, moveRow, startTab, countIn, deckTables, legendDomains, removeAll, removeCardFrom, removeMainCopy, removeMainRow, removeOne, searchTab } from '../builder/edit.js';
import DeckTile from './DeckTile.vue';
import GlyphIcon from './GlyphIcon.vue';
import DomainPill from './DomainPill.vue';

const props = defineProps({
  deck: { type: Object, required: true },
  lookup: { type: Map, required: true },
});
const emit = defineEmits(['change', 'open']);

const tab = ref(startTab(props.deck));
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

// Where the sticky search bar sits: below the page's own bar (sticky too), whatever its height
const root = ref(null);
let barObserver = null;
onMounted(() => {
  // The page bar is the page's first element, just before its <main>
  let bar = root.value?.closest('main')?.previousElementSibling ?? null;
  while (bar && !bar.classList.contains('page-bar')) bar = bar.previousElementSibling;
  if (!bar || typeof ResizeObserver === 'undefined') return;
  const set = () => root.value?.style.setProperty('--ed-top', `${Math.round(bar.getBoundingClientRect().height)}px`);
  set();
  barObserver = new ResizeObserver(set);
  barObserver.observe(bar);
});
onBeforeUnmount(() => barObserver?.disconnect());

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
// A new search (tab, words or domains) starts from the top; a change to the deck (adding or
// removing a card) keeps what's drawn, so the results don't jump
watch(
  () => [tab.value, query.value, domains.value.join()],
  () => {
    shown.value = BATCH;
    grow();
  },
);
watch(results, grow, { immediate: true });
// Adding or removing a card redraws the deck list beside the results (a new row, a count). Keep
// the results and the page where they were scrolled to, so the card just added stays in view.
const resultsBox = ref(null);
let kept = null;
let nextTab = false; // an add that moves on to the next tab starts that tab from the top
watch(
  () => props.deck,
  () => {
    if (nextTab) return (nextTab = false), (kept = null);
    kept = { box: resultsBox.value?.scrollTop ?? 0, page: window.scrollY, tab: tab.value };
  },
  { flush: 'pre' },
);
function restoreScroll() {
  if (!kept || kept.tab !== tab.value) return;
  const el = resultsBox.value;
  if (el && el.scrollTop !== kept.box) el.scrollTop = kept.box;
  if (window.scrollY !== kept.page) window.scrollTo(window.scrollX, kept.page);
}
watch(
  () => props.deck,
  () => {
    restoreScroll();
    const k = kept;
    requestAnimationFrame(() => {
      if (kept === k) restoreScroll();
    });
  },
  { flush: 'post' },
);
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
    nextTab = true;
    tab.value = r.next;
    query.value = '';
  }
}

// After a removal from the legend, champion or battlefields (the champion from the mainboard
// list too): back to that tab
function removed(section, next) {
  if (next === props.deck) return;
  emit('change', next);
  const back = props.deck.champion && !next.champion ? 'champion' : backTo(section);
  if (back && tab.value !== back) {
    tab.value = back;
    query.value = '';
  }
}
// --- + Add combo: a combo's cards ×1, ×2 or ×3, each to its own section ------------------------
const comboPicker = ref(false);
const comboBox = ref(null);
const combos = computed(() => groupStore.state.list.filter((g) => g.type === 'combo'));
function toggleCombos() {
  comboPicker.value = !comboPicker.value;
  if (comboPicker.value) groupStore.init().then(() => groupStore.refreshList()).catch(() => {});
}
async function insertCombo(id, times) {
  comboPicker.value = false;
  let combo;
  try {
    const res = await fetch(`/api/groups/${id}`);
    if (!res.ok) throw new Error(String(res.status));
    combo = await res.json();
  } catch {
    return say("Couldn't load the combo");
  }
  const r = addCombo(props.deck, combo.cards ?? [], times, props.lookup);
  if (r.added) emit('change', r.deck);
  say(`${combo.name} ×${times}: ${insertSummary(r)}`);
}
const closeCombos = (e) => comboPicker.value && !comboBox.value?.contains(e.target) && (comboPicker.value = false);
document.addEventListener('pointerdown', closeCombos);
onBeforeUnmount(() => document.removeEventListener('pointerdown', closeCombos));

const countOf = (card) => countIn(props.deck, tab.value, card, props.lookup);
const removeResult = (card) => {
  hoverPreview.leave();
  if (countOf(card)) removed(tab.value, removeCardFrom(props.deck, tab.value, card, props.lookup));
};
function details(card) {
  hoverPreview.leave();
  emit('open', card);
}

// --- the tables ---------------------------------------------------------------------------------
const tables = computed(() => Object.fromEntries(deckTables(props.deck, props.lookup).map((s) => [s.id, s])));
// Plain lists, two by two: Legend | Champion, Battlefields | Runes
const LISTS = ['legend', 'champion', 'battlefields', 'runes'];
const canAdd = (section, row) => canAddCopy(props.deck, section, row.card, props.lookup);
function addCopy(section, row) {
  if (!canAdd(section, row)) return;
  apply(addTo(props.deck, section, row.card, props.lookup));
}
// A click on a rune's row (not its name): one more copy, as on the mainboard (a full rune deck says so)
const addRune = (row) => row.card && apply(addTo(props.deck, 'runes', row.card, props.lookup));
// Right-click or −: one copy (the mainboard's last copy of the champion removes the champion)
const removeCopy = (section, row) => {
  hoverPreview.leave();
  removed(section, section === 'main' ? removeMainCopy(props.deck, row.id) : removeOne(props.deck, section, row.id));
};
// ×: the card, every copy of it (in the mainboard, the champion too)
const removeRow = (section, row) => {
  hoverPreview.leave();
  removed(section, section === 'main' ? removeMainRow(props.deck, row.id) : removeAll(props.deck, section, row.id));
};
const energyGlyph = (e) => (e === null || e === undefined || e === '' ? null : glyphStore.getGlyph(`rb_energy_${Math.min(12, Number(e))}`));
const at = (e) => ({ x: e.clientX, y: e.clientY });
const nameHover = (row) => ({
  mouseenter: (e) => row.card && hoverPreview.enter(row.card, at(e), e.currentTarget),
  mousemove: (e) => hoverPreview.move(at(e)),
  mouseleave: () => hoverPreview.leave(),
});
// --- dragging rows (battlefields, mainboard, sideboard) -------------------------------------------
const drag = ref(null); // { section, id }
const dropAt = ref(null); // { section, before: row id or null (the end) }
const canDrag = (section, row) => REORDER.has(section) && (row.inSection > 0 || row.champion);
const canDrop = (section) => drag.value && REORDER.has(section) && (section === drag.value.section || (section !== 'battlefields' && drag.value.section !== 'battlefields'));
function dragStart(e, section, row) {
  hoverPreview.leave();
  drag.value = { section, id: row.id };
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', row.id);
}
// Over a row: in before it (top half) or after it (bottom half)
function dragOverRow(e, section, row) {
  if (!canDrop(section)) return;
  e.preventDefault();
  e.stopPropagation();
  const rows = tables.value[section].rows;
  const box = e.currentTarget.getBoundingClientRect();
  const i = rows.findIndex((x) => x.id === row.id) + (e.clientY > box.top + box.height / 2 ? 1 : 0);
  dropAt.value = { section, before: rows[i]?.id ?? null };
}
function dragOverSection(e, section) {
  if (!canDrop(section)) return;
  e.preventDefault();
  if (dropAt.value?.section !== section) dropAt.value = { section, before: null };
}
function dropRow(e) {
  e.preventDefault();
  const d = drag.value;
  const at = dropAt.value;
  dragEnd();
  if (d && at) apply(moveRow(props.deck, d.section, d.id, at.section, at.before, props.lookup));
}
function dragEnd() {
  drag.value = null;
  dropAt.value = null;
}
const dropBefore = (section, row) => dropAt.value?.section === section && dropAt.value.before === row.id;
const dropEnd = (section) => dropAt.value?.section === section && dropAt.value.before === null;

// A deck row's card window: choosing another version there swaps the row to it (see BuilderDeckPage)
function openRow(section, row) {
  hoverPreview.leave();
  if (row.card) emit('open', row.card, { section, id: row.id });
}
</script>

<template>
  <div ref="root" class="ed-root">
    <div class="ed-search-side">
      <div class="ed-bar">
        <input v-model="query" type="search" class="search ed-search" placeholder="Search card names and text…" aria-label="Search card names and text" />
        <nav class="segmented ed-tabs" aria-label="What to add">
          <button v-for="t in EDIT_TABS" :key="t.id" type="button" :class="{ active: tab === t.id }" :aria-pressed="tab === t.id" @click="tab = t.id">{{ t.label }}</button>
        </nav>
        <div ref="comboBox" class="combo-insert ed-combo">
          <button type="button" class="deck-button" :aria-expanded="comboPicker ? 'true' : 'false'" @click="toggleCombos">+ Add combo</button>
          <div v-if="comboPicker" class="combo-picker" role="dialog" aria-label="Add a combo" @keydown.esc="comboPicker = false">
            <p v-if="!combos.length" class="deck-note">No combos yet: add one in the side nav (Card Groups › Combos).</p>
            <div v-for="g in combos" :key="g.id" class="combo-pick">
              <span>{{ g.name }} <small>{{ g.cardCount }} {{ g.cardCount === 1 ? 'card' : 'cards' }}</small></span>
              <span class="combo-times">
                <button v-for="n in 3" :key="n" type="button" class="tile-action" :title="`Add ${g.name} ×${n}`" @click="insertCombo(g.id, n)">×{{ n }}</button>
              </span>
            </div>
          </div>
        </div>
      </div>
      <p v-if="message" class="deck-message ed-message" role="alert">{{ message }}</p>
      <div ref="resultsBox" class="ov-box ed-results" :aria-label="`Add to ${EDIT_TABS.find((t) => t.id === tab).label}`">
        <div v-if="visible.length" class="ed-results-grid">
          <div v-for="c in visible" :key="c.id" class="ed-tile" @contextmenu.prevent="removeResult(c)">
            <DeckTile :card="c" :id="c.id" :label="`Add ${c.name}`" preview @open="addResult(c)" />
            <button type="button" class="ed-info" :aria-label="`${c.name}: details`" title="Details" @click.stop="details(c)">i</button>
            <span v-if="countOf(c)" class="ed-tile-count" :title="`${countOf(c)} in the deck`" @click="addResult(c)">×{{ countOf(c) }}</span>
          </div>
        </div>
        <p v-else class="status">No cards match.</p>
      </div>
    </div>

    <div class="ov-box ed-deck" aria-label="The deck">
      <div class="ed-lists">
        <section
          v-for="id in LISTS"
          :key="id"
          :class="['ed-section', 'ed-list', `ed-list-${id}`, { 'ed-drop-end': dropEnd(id) }]"
          :aria-label="tables[id].label"
          @dragover="dragOverSection($event, id)"
          @drop="dropRow"
        >
          <h3 class="dv-stat-label">
            {{ tables[id].label }} <span v-if="tables[id].limit > 1" :class="['deck-count', { over: tables[id].count > tables[id].limit }]">{{ tables[id].count }}/{{ tables[id].limit }}</span>
          </h3>
          <ul v-if="tables[id].rows.length">
            <li
              v-for="r in tables[id].rows"
              :key="r.id"
              :class="{ 'ed-unknown': !r.card, 'ed-drop-before': dropBefore(id, r), 'ed-dragging': drag?.section === id && drag.id === r.id }"
              :draggable="canDrag(id, r)"
              @dragstart="dragStart($event, id, r)"
              @dragover="dragOverRow($event, id, r)"
              @dragend="dragEnd"
              @click="id === 'runes' && addRune(r)"
              @contextmenu.prevent="removeCopy(id, r)"
            >
              <button type="button" class="ed-name-button" v-on="nameHover(r)" @click.stop="openRow(id, r)">{{ r.name }}</button>
              <span v-if="r.qty > 1" class="ed-list-qty">×{{ r.qty }}</span>
              <button type="button" class="ed-remove" :aria-label="`Remove ${r.name}`" title="Remove" @click.stop="removeRow(id, r)">
                <svg viewBox="0 0 10 10" width="8" height="8" aria-hidden="true"><path d="M1 1l8 8M9 1l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
              </button>
            </li>
          </ul>
          <p v-else class="deck-note">Empty</p>
        </section>
      </div>

      <section
        v-for="s in [tables.main, tables.sideboard]"
        :key="s.id"
        :class="['ed-section', { 'ed-drop-end': dropEnd(s.id) }]"
        :aria-label="s.label"
        @dragover="dragOverSection($event, s.id)"
        @drop="dropRow"
      >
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
            <tr
              v-for="r in s.rows"
              :key="r.id"
              :class="{ 'ed-unknown': !r.card, 'ed-drop-before': dropBefore(s.id, r), 'ed-dragging': drag?.section === s.id && drag.id === r.id }"
              :draggable="canDrag(s.id, r)"
              @dragstart="dragStart($event, s.id, r)"
              @dragover="dragOverRow($event, s.id, r)"
              @dragend="dragEnd"
              @click="addCopy(s.id, r)"
              @contextmenu.prevent="removeCopy(s.id, r)"
            >
              <td class="ed-no">
                <span class="ed-counter">
                  <button type="button" class="ed-step" :disabled="!r.inSection && !r.champion" :aria-label="`Remove a copy of ${r.name}`" @click.stop="removeCopy(s.id, r)">−</button>
                  <b>{{ r.qty }}</b>
                  <button type="button" class="ed-step" :disabled="!canAdd(s.id, r)" :aria-label="`Add a copy of ${r.name}`" @click.stop="addCopy(s.id, r)">+</button>
                </span>
              </td>
              <td class="ed-name">
                <button type="button" class="ed-name-button" v-on="nameHover(r)" @click.stop="openRow(s.id, r)">{{ r.name }}</button>
              </td>
              <td class="ed-type">{{ r.champion ? 'Champion' : r.type }}</td>
              <td class="ed-cost">
                <span class="ed-cost-icons" :aria-label="`${r.energy ?? 'no'} energy${r.power.length ? `, ${r.power.length} power` : ''}`">
                  <template v-if="r.energy !== null && r.energy !== undefined">
                    <GlyphIcon v-if="energyGlyph(r.energy)" :glyph="energyGlyph(r.energy)" class="ed-energy" />
                    <b v-else>{{ r.energy }}</b>
                  </template>
                  <DomainPill v-for="(p, pi) in r.power" :key="pi" :domains="p" class="ed-power" />
                </span>
              </td>
              <td class="ed-x">
                <button type="button" class="ed-remove" :aria-label="`Remove every ${r.name}`" title="Remove" @click.stop="removeRow(s.id, r)">
                  <svg viewBox="0 0 10 10" width="8" height="8" aria-hidden="true"><path d="M1 1l8 8M9 1l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-else class="deck-note">Empty</p>
      </section>
    </div>
  </div>
</template>
