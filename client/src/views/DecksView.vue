<script setup>
// The Decks tab: pick or create a deck, search cards by name (limited to the
// legend's domains once a legend is chosen), and build the deck's sections.
// Clicking a deck card opens its details, where another printing can be chosen.
import { computed, defineAsyncComponent, nextTick, onMounted, ref, watch } from 'vue';
import { cardStore } from '../stores/cards.js';
import { deckStore } from '../stores/decks.js';
import {
  LIMIT,
  addCard,
  deckList,
  deckText,
  deckTotals,
  deckWarnings,
  groupIds,
  idsOf,
  removeCard,
  replacePrinting,
  searchDeckCards,
} from '../decks/rules.js';
import { formatEur, formatUsd } from '../prices.js';
import DeckTile from '../components/DeckTile.vue';
const CardDetail = defineAsyncComponent(() => import('../components/CardDetail.vue'));

const { cards } = cardStore;
const decks = deckStore.state;
onMounted(() => deckStore.init());

const lookup = computed(() => new Map(cards.value.map((c) => [c.id, c])));
const deck = computed(() => decks.deck);
const legend = computed(() => (deck.value ? lookup.value.get(deck.value.legend) ?? null : null));
const pricesOn = computed(() => Boolean(cardStore.state.meta?.prices?.enabled));

// --- deck picker -----------------------------------------------------------------------
const nameDraft = ref('');
watch(
  () => deck.value?.name,
  (name) => (nameDraft.value = name ?? ''),
  { immediate: true },
);
const commitName = () => (nameDraft.value.trim() ? deckStore.rename(nameDraft.value) : (nameDraft.value = deck.value?.name ?? ''));
const statusText = computed(() => ({ saving: 'Saving…', saved: 'Saved', error: decks.error ?? 'Not saved', loading: 'Loading…' })[decks.status] ?? '');
async function newDeck() {
  await deckStore.create('New deck');
  await nextTick();
  document.querySelector('.deck-name')?.select();
}
function deleteDeck() {
  if (deck.value && window.confirm(`Delete the deck "${deck.value.name}"? This can't be undone.`)) deckStore.remove(deck.value.id);
}

// --- search ------------------------------------------------------------------------------
const query = ref('');
const PAGE = 60;
const shown = ref(PAGE);
watch([query, () => deck.value?.legend], () => (shown.value = PAGE));
const results = computed(() => searchDeckCards(cards.value, query.value, legend.value));
const visibleResults = computed(() => results.value.slice(0, shown.value));
const legendDomains = computed(() => legend.value?._n.domains.join(' and ') ?? '');

const message = ref('');
let messageTimer = 0;
function say(text) {
  message.value = text;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => (message.value = ''), 3500);
}

function add(card, sideboard = false) {
  if (!deck.value) return;
  const r = addCard(deck.value, card, lookup.value, { sideboard });
  if (r.error) return say(r.error);
  deckStore.update(r.deck);
}
const addFromResults = (card, event) => add(card, event?.shiftKey);

// --- deck sections -------------------------------------------------------------------------
const slot = (section) => idsOf(deck.value ?? {}, section);
const grouped = (section) => groupIds(slot(section));
const battlefieldSlots = computed(() => Array.from({ length: LIMIT.battlefields }, (_, i) => slot('battlefields')[i] ?? null));

function remove(section, id) {
  deckStore.update(removeCard(deck.value, section, id));
}
function addCopy(section, id) {
  const card = lookup.value.get(id);
  if (!card) return;
  const ids = slot(section);
  if (ids.length >= LIMIT[section]) return say(`${section === 'main' ? 'Main deck' : 'Sideboard'} is full (${LIMIT[section]})`);
  deckStore.update({ ...deck.value, [section]: [...ids, id] });
}

// --- details and printing choice ------------------------------------------------------------
const detail = ref(null); // { card, section, id } (section null: a search result)
function openDetail(card, section = null) {
  if (card) detail.value = { card, section, id: card.id };
}
function choosePrinting(p) {
  const d = detail.value;
  if (d.section && p.id !== d.id) deckStore.update(replacePrinting(deck.value, d.section, d.id, p.id));
  detail.value = { ...d, card: p, id: p.id };
}

// --- totals, warnings, list -----------------------------------------------------------------
const totals = computed(() => (deck.value ? deckTotals(deck.value, lookup.value) : null));
const warnings = computed(() => (deck.value ? deckWarnings(deck.value, lookup.value) : []));
const list = computed(() => (deck.value ? deckList(deck.value, lookup.value) : []));
async function copyList() {
  try {
    await navigator.clipboard.writeText(`${deck.value.name}\n\n${deckText(deck.value, lookup.value)}`);
    say('Deck list copied');
  } catch {
    say("Couldn't copy the list");
  }
}
</script>

<template>
  <section class="container deck-view">
    <div class="deck-toolbar">
      <label class="deck-picker">
        <span class="visually-hidden">Deck</span>
        <select :value="deck?.id ?? ''" :disabled="!decks.list.length" @change="deckStore.open($event.target.value)">
          <option v-if="!decks.list.length" value="">No decks yet</option>
          <option v-for="d in decks.list" :key="d.id" :value="d.id">{{ d.name }}</option>
        </select>
      </label>
      <button type="button" class="deck-button" @click="newDeck">New deck</button>
      <template v-if="deck">
        <label class="deck-name-label">
          <span class="visually-hidden">Deck name</span>
          <input v-model="nameDraft" class="deck-name" maxlength="100" @blur="commitName" @keydown.enter="$event.target.blur()" />
        </label>
        <button type="button" class="deck-button danger" @click="deleteDeck">Delete</button>
      </template>
      <span :class="['deck-status', decks.status]" role="status">{{ statusText }}</span>
    </div>

    <p v-if="decks.status === 'loading' && !deck" class="status">Loading decks…</p>
    <p v-else-if="!deck" class="status">
      No deck open. <button type="button" class="link-button" @click="newDeck">Create a deck</button>
    </p>

    <div v-else class="deck-layout">
      <!-- Search -->
      <aside class="deck-search" aria-label="Add cards">
        <input v-model="query" type="search" class="search" placeholder="Search card names…" aria-label="Search card names" />
        <p class="deck-hint">
          <template v-if="legend">{{ legendDomains }} cards, from your legend. </template>
          Click to add · Shift+click or <b>SB</b> for the sideboard.
        </p>
        <p v-if="message" class="deck-message" role="alert">{{ message }}</p>
        <div class="deck-results">
          <DeckTile v-for="c in visibleResults" :key="c.id" :card="c" :id="c.id" :label="`Add ${c.name}`" @open="addFromResults(c, $event)">
            <button type="button" class="tile-action" :title="`Add ${c.name} to the sideboard`" @click="add(c, true)">SB</button>
            <button type="button" class="tile-action" :title="`${c.name}: details`" @click="openDetail(c)">i</button>
          </DeckTile>
        </div>
        <p v-if="!results.length" class="status">No cards match.</p>
        <button v-else-if="results.length > shown" type="button" class="deck-button more" @click="shown += PAGE">
          Show more ({{ results.length - shown }})
        </button>
      </aside>

      <!-- Deck -->
      <section class="deck-board" aria-label="Deck">
        <ul v-if="warnings.length" class="deck-warnings">
          <li v-for="w in warnings" :key="w">{{ w }}</li>
        </ul>

        <div class="deck-top">
          <div class="deck-section">
            <h3>Legend <span class="deck-count">{{ slot('legend').length }}/1</span></h3>
            <div class="deck-slots">
              <DeckTile v-if="deck.legend" :card="lookup.get(deck.legend)" :id="deck.legend" @open="openDetail(lookup.get(deck.legend), 'legend')">
                <button type="button" class="tile-action" title="Remove" @click="remove('legend', deck.legend)">×</button>
              </DeckTile>
              <div v-else class="deck-empty">Legend</div>
            </div>
          </div>
          <div class="deck-section">
            <h3>Champion <span class="deck-count">{{ slot('champion').length }}/1</span></h3>
            <div class="deck-slots">
              <DeckTile v-if="deck.champion" :card="lookup.get(deck.champion)" :id="deck.champion" @open="openDetail(lookup.get(deck.champion), 'champion')">
                <button type="button" class="tile-action" title="Remove" @click="remove('champion', deck.champion)">×</button>
              </DeckTile>
              <div v-else class="deck-empty">Champion unit</div>
            </div>
          </div>
          <div class="deck-section battlefields">
            <h3>Battlefields <span class="deck-count">{{ slot('battlefields').length }}/3</span></h3>
            <div class="deck-slots">
              <template v-for="(id, i) in battlefieldSlots" :key="id ? `${id}-${i}` : `empty-${i}`">
                <DeckTile v-if="id" :card="lookup.get(id)" :id="id" @open="openDetail(lookup.get(id), 'battlefields')">
                  <button type="button" class="tile-action" title="Remove" @click="remove('battlefields', id)">×</button>
                </DeckTile>
                <div v-else class="deck-empty">Battlefield</div>
              </template>
            </div>
          </div>
        </div>

        <div v-for="section in ['main', 'sideboard']" :key="section" class="deck-section">
          <h3>
            {{ section === 'main' ? 'Main deck' : 'Sideboard' }}
            <span class="deck-count">{{ slot(section).length }}/{{ LIMIT[section] }}</span>
          </h3>
          <div class="deck-slots grid">
            <DeckTile
              v-for="g in grouped(section)"
              :key="g.id"
              :card="lookup.get(g.id)"
              :id="g.id"
              :qty="g.qty"
              @open="openDetail(lookup.get(g.id), section)"
            >
              <button type="button" class="tile-action" title="Remove one" @click="remove(section, g.id)">−</button>
              <button type="button" class="tile-action" title="Add one" :disabled="!lookup.get(g.id)" @click="addCopy(section, g.id)">+</button>
            </DeckTile>
            <div v-if="slot(section).length < LIMIT[section]" class="deck-empty">
              {{ LIMIT[section] - slot(section).length }} empty
            </div>
          </div>
        </div>
      </section>

      <!-- Text list with totals -->
      <aside class="deck-list" aria-label="Deck list">
        <div v-if="pricesOn && totals" class="deck-totals">
          <div class="deck-total">
            <img src="/brand/tcgplayer.png" alt="" width="18" height="18" />
            <span>TCGplayer <small>market</small></span>
            <b>{{ formatUsd(totals.usd) }}</b>
          </div>
          <div class="deck-total">
            <img src="/brand/cardmarket.png" alt="" width="18" height="18" />
            <span>Cardmarket <small>low</small></span>
            <b>{{ formatEur(totals.eur) }}</b>
          </div>
          <p v-if="totals.missingUsd || totals.missingEur" class="deck-note">
            Without a price: {{ totals.missingUsd }} on TCGplayer, {{ totals.missingEur }} on Cardmarket
          </p>
        </div>
        <template v-for="s in list" :key="s.id">
          <h4 v-if="s.rows.length">{{ s.label }} <span class="deck-count">{{ s.count }}</span></h4>
          <ul v-if="s.rows.length">
            <li v-for="r in s.rows" :key="r.id">
              <span class="qty">{{ r.qty }}</span>
              <button type="button" class="link-button" :disabled="!lookup.get(r.id)" @click="openDetail(lookup.get(r.id), s.id)">{{ r.name }}</button>
            </li>
          </ul>
        </template>
        <p v-if="!list.some((s) => s.rows.length)" class="status">The deck is empty: search for cards to add them.</p>
        <button v-else type="button" class="deck-button" @click="copyList">Copy list</button>
      </aside>
    </div>
  </section>

  <CardDetail
    v-if="detail"
    :card="detail.card"
    :printings="cardStore.printingsOf(detail.card)"
    :printings-note="detail.section ? 'Choosing a printing swaps it in your deck.' : ''"
    @select="choosePrinting"
    @close="detail = null"
  />
</template>
