<script setup>
// The deck page's Owned / Missing tab: two lists side by side, each the deck top to
// bottom (Legend, Champion, Battlefields, Runes, Mainboard, Sideboard) as No. | Name | Version |
// Price, one line per version. Owned: what the collection covers, rows tinted green (every copy
// owned), orange (some) or red (none). Missing: the copies still needed, in the deck's printing.
// Each heading has Copy list (just the cards, no title) and the list's total price. Each card's
// green + (Add) puts one copy of the deck's printing into the collection (as you trade), and both
// lists update from it.
// The matching rules are in builder/owned.js.
import { computed, onBeforeUnmount, ref } from 'vue';
import { collectionStore } from '../stores/collection.js';
import { hoverPreview } from '../library/hoverPreview.js';
import { formatEur, formatUsd } from '../prices.js';
import { linesText, ownedMissing } from '../builder/owned.js';
import { finishFor } from '../library/collection.js';

const props = defineProps({
  deck: { type: Object, required: true },
  lookup: { type: Map, required: true },
});

collectionStore.init();
const result = computed(() => ownedMissing(props.deck, collectionStore.state.data, props.lookup));
const lists = computed(() => [
  { id: 'owned', label: 'Owned', ...result.value.owned },
  { id: 'missing', label: 'Missing', ...result.value.missing },
]);

const money = (fmt, v) => fmt(v) ?? '–';
const whole = (fmt, v) => fmt(v)?.replace(/\.00$/, '') ?? '–';

const notice = ref({});
const timers = {};
async function copy(list) {
  const text = linesText(list.sections);
  let note;
  try {
    if (!text) throw new Error('empty');
    await navigator.clipboard.writeText(text);
    note = 'Copied';
  } catch {
    note = text ? "Couldn't copy" : 'Nothing to copy';
  }
  notice.value = { ...notice.value, [list.id]: note };
  clearTimeout(timers[list.id]);
  timers[list.id] = setTimeout(() => (notice.value = { ...notice.value, [list.id]: '' }), 2500);
}
onBeforeUnmount(() => Object.values(timers).forEach(clearTimeout));

const at = (e) => ({ x: e.clientX, y: e.clientY });
const nameHover = (card) => ({
  mouseenter: (e) => card && hoverPreview.enter(card, at(e), e.currentTarget),
  mousemove: (e) => hoverPreview.move(at(e)),
  mouseleave: () => hoverPreview.leave(),
});
onBeforeUnmount(() => hoverPreview.leave());
// One copy of the deck's printing into the collection (foil where the card only comes in foil)
const adding = ref(false);
async function addCopy(row) {
  const card = props.lookup.get(row.id);
  if (!card || adding.value) return;
  adding.value = true;
  try {
    const r = await collectionStore.add(row.id, 1, { foil: finishFor(card) });
    if (r?.error) notice.value = { ...notice.value, owned: r.error };
  } finally {
    adding.value = false;
  }
}
const statusText = { all: 'Every copy owned', some: 'Some copies owned', none: 'None owned' };
</script>

<template>
  <p v-if="collectionStore.state.error" class="error">{{ collectionStore.state.error }}</p>
  <div class="om-root">
    <section v-for="list in lists" :key="list.id" :class="['ov-box', 'om-list', `om-${list.id}`]" :aria-label="list.label">
      <header class="om-head">
        <h3 class="dv-stat-label">{{ list.label }} <span class="deck-count">{{ list.id === 'owned' ? `${list.totals.count}/${list.totals.need}` : list.totals.count }}</span></h3>
        <button type="button" class="deck-button om-copy" @click="copy(list)">Copy list</button>
        <span v-if="notice[list.id]" class="deck-note" role="status">{{ notice[list.id] }}</span>
        <span class="dv-prices cost om-total">
          <span class="dv-price-label">Price –</span>
          <span class="cost-price"><img src="/brand/tcgplayer.png" alt="TCGplayer" width="16" height="16" />{{ whole(formatUsd, list.totals.usd) }}</span>
          <span class="cost-sep" aria-hidden="true">/</span>
          <span class="cost-price"><img src="/brand/cardmarket.png" alt="Cardmarket" width="16" height="16" />{{ whole(formatEur, list.totals.eur) }}</span>
        </span>
      </header>
      <p v-if="!collectionStore.state.loaded && !collectionStore.state.error" class="status">Loading your collection…</p>
      <p v-else-if="!list.sections.length" class="deck-note">{{ list.id === 'missing' ? 'Nothing missing: you own the whole deck.' : 'The deck is empty.' }}</p>
      <table v-else class="ed-table om-table">
        <thead>
          <tr>
            <th class="om-no">No.</th>
            <th>Name</th>
            <th class="om-version">Version</th>
            <th class="om-price">Price</th>
            <th class="om-add"><span class="visually-hidden">Add</span></th>
          </tr>
        </thead>
        <tbody v-for="s in list.sections" :key="s.id">
          <tr class="om-section">
            <th colspan="5" scope="colgroup">{{ s.label }}</th>
          </tr>
          <template v-for="r in s.rows" :key="r.id">
            <tr
              v-for="(l, i) in r.lines"
              :key="`${l.id}-${l.foil}`"
              :class="[list.id === 'owned' ? `om-${r.status}` : '', { 'om-more': i > 0 }]"
              :title="list.id === 'owned' ? `${statusText[r.status]}: ${r.have} of ${r.need}` : ''"
            >
              <td class="om-no">{{ l.qty }}</td>
              <td class="om-name">
                <span v-if="i === 0" class="om-name-text" v-on="nameHover(r.lines[0].card)">{{ r.name }}</span>
              </td>
              <td class="om-version"><span class="om-code">{{ l.version }}</span> <small>{{ l.code }}</small></td>
              <td class="om-price">
                <template v-if="l.usd !== null || l.eur !== null">{{ money(formatUsd, l.usd) }} <span class="cost-sep" aria-hidden="true">/</span> {{ money(formatEur, l.eur) }}</template>
                <template v-else>–</template>
              </td>
              <td class="om-add">
                <button
                  v-if="i === 0 && lookup.has(r.id)"
                  type="button"
                  class="ed-remove om-add-button"
                  :aria-label="`Add a copy of ${r.name} to your collection`"
                  title="Add"
                  :disabled="adding"
                  @click="addCopy(r)"
                >
                  <svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true"><path d="M5 1v8M1 5h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
                </button>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </section>
  </div>
</template>
