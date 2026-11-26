<script setup>
// The Tournaments page (#/meta/tournaments, under Meta Analysis; #/tournaments redirects): Riftbound Constructed results from TopDeck.gg,
// cached by the server. No header: a search (legend or region) with a time toggle
// (2 weeks, 6 months, all time), then a table-like list: date ended, country, name,
// winner (legend and domains) and players. A row opens to its top 8, and a legend
// opens that deck's list.
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue';
import { tournamentStore } from '../tournaments/store.js';
import { cardStore } from '../stores/cards.js';
import { DEFAULT_RANGE, RANGES, cardIndex, countryCode, depthButtons, filterTournaments, flagUrl, legendIndex, ordinal, placeTier, rangeOf, record } from '../tournaments/tournaments.js';
import { readQuery, writeQuery } from '../tournaments/pageQuery.js';
import DeckListModal from '../components/DeckListModal.vue';
import LegendLabel from '../components/LegendLabel.vue';
import PageBar from '../components/PageBar.vue';

const state = ref({ loading: true, enabled: true, error: null, fetchedAt: null, refreshing: false, total: 0, all: 0, tournaments: [] });
let poll = 0;

// The server sends the selected time range, a page (500 rows) at a time. When the range has more
// rows than that ("paged"), the search runs on the server too; otherwise here, on every row.
const paged = ref(false);
const params = () => ({ range: range.value, withoutDecks: withoutDecks.value, query: paged.value ? query.value : '' });
let loadId = 0;
// From the shared store (the default range is prefetched at app start); `force` while a refresh runs
async function load(force = false) {
  const id = ++loadId;
  try {
    const p = params();
    const body = await tournamentStore.loadList(p, { force });
    if (id !== loadId) return; // a newer request (another range, a search) went out meanwhile
    if (!p.query) paged.value = body.total > body.tournaments.length;
    if (paged.value && query.value.trim() && !p.query) return load(force); // too many to search here
    state.value = { loading: false, error: null, ...body };
  } catch (err) {
    if (id !== loadId) return;
    state.value = { ...state.value, loading: false, error: `Could not load tournaments: ${err.message}` };
  }
  clearTimeout(poll);
  if (state.value.refreshing) poll = setTimeout(() => load(true), 10_000); // a refresh is running: show progress
}
// The next page from the server
const loadingMore = ref(false);
async function loadMore() {
  if (loadingMore.value) return;
  loadingMore.value = true;
  const id = loadId;
  try {
    const body = await tournamentStore.loadList({ ...params(), offset: state.value.tournaments.length });
    if (id === loadId) state.value = { ...state.value, total: body.total, tournaments: [...state.value.tournaments, ...body.tournaments] };
  } catch (err) {
    state.value = { ...state.value, error: `Could not load more tournaments: ${err.message}` };
  } finally {
    loadingMore.value = false;
  }
}
async function refresh() {
  await fetch('/api/tournaments/refresh', { method: 'POST' }).catch(() => {});
  state.value = { ...state.value, refreshing: true };
  poll = setTimeout(() => load(true), 3000);
}
onMounted(() => load());
onBeforeUnmount(() => clearTimeout(poll));

const legends = computed(() => legendIndex(cardStore.cards.value));
const cardsByName = computed(() => cardIndex(cardStore.cards.value));

// --- search and time --------------------------------------------------------------------------
// Its own search text (?tq=): the Card Gallery's ?q= stays the gallery's
const SEARCH_KEY = 'tq'; // see tournaments/pageQuery.js
const query = ref(readQuery(SEARCH_KEY) ?? '');
const range = ref(rangeOf(readQuery('range'))); // ?range=6m; old or unknown values open at 1 month
watch(range, (r) => writeQuery('range', r === DEFAULT_RANGE ? null : r));
// Off by default: only tournaments whose top 8 published decklists. Kept in the URL (?nodecks=1).
const withoutDecks = ref(readQuery('nodecks') === '1');
watch(withoutDecks, (on) => writeQuery('nodecks', on ? '1' : null));
// These settings belong to this page: out of the URL while it's hidden (it stays alive), back when shown
function clearPageQuery() {
  writeQuery('nodecks', null);
  writeQuery('range', null);
  writeQuery(SEARCH_KEY, null);
}
onDeactivated(clearPageQuery);
onBeforeUnmount(clearPageQuery);
onActivated(() => {
  writeQuery('range', range.value === DEFAULT_RANGE ? null : range.value);
  writeQuery('nodecks', withoutDecks.value ? '1' : null);
  writeQuery(SEARCH_KEY, query.value || null);
});
const PAGE = 100;
const shown = ref(PAGE);
watch([query, range, withoutDecks], () => (shown.value = PAGE));
// Another range or Show no decklist: ask the server again; a search too when the list is paged
watch([range, withoutDecks], () => {
  paged.value = false;
  load();
});
let searchTimer = 0;
watch(query, () => {
  if (!paged.value) return;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => load(), 300);
});
onBeforeUnmount(() => clearTimeout(searchTimer));
// Rows still on the server (paged lists); Show more shows the next 100, fetching the next page when needed
const notLoaded = computed(() => (paged.value ? Math.max(0, (state.value.total ?? 0) - state.value.tournaments.length) : 0));
const count = computed(() => (paged.value ? state.value.total : results.value.length));
function showMore() {
  shown.value += PAGE;
  if (shown.value > results.value.length && notLoaded.value) loadMore();
}
const results = computed(() => filterTournaments(state.value.tournaments ?? [], { query: query.value, range: range.value, withoutDecks: withoutDecks.value }));
const visible = computed(() => results.value.slice(0, shown.value));

const dateLabel = (t) => {
  const s = t.endDate ?? t.startDate;
  return s ? new Date(s * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '–';
};
const place = (t) => [t.city, t.state, t.country].filter(Boolean).join(', ') || (t.online ? 'Online' : 'Location not given');
const flagOf = (t) => flagUrl(countryCode(t.country));

// --- rows and decklists -----------------------------------------------------------------------------
const open = ref(new Set());
function toggle(tid) {
  const next = new Set(open.value);
  if (next.has(tid)) next.delete(tid);
  else next.add(tid);
  open.value = next;
}
// How many places an open tournament shows: its top 8 (from the list), or the top 32 or every
// player, fetched once from /standings
const depth = ref(new Map()); // tid -> 32 | Infinity (8 when missing)
const full = ref(new Map()); // tid -> every standing
const standingsBusy = ref(null); // the tid being fetched
const standingsError = ref('');
const depthOf = (tid) => depth.value.get(tid) ?? 8;
const standingsOf = (t) => (depthOf(t.tid) > 8 && full.value.has(t.tid) ? full.value.get(t.tid).slice(0, depthOf(t.tid)) : t.top);
async function showDepth(t, n) {
  standingsError.value = '';
  if (n > 8 && !full.value.has(t.tid)) {
    standingsBusy.value = t.tid;
    try {
      const res = await fetch(`/api/tournaments/${encodeURIComponent(t.tid)}/standings`);
      if (!res.ok) throw new Error(`${res.status}`);
      full.value = new Map(full.value).set(t.tid, (await res.json()).standings ?? []);
    } catch (err) {
      standingsError.value = `Couldn't load the standings (${err.message})`;
      return;
    } finally {
      standingsBusy.value = null;
    }
  }
  depth.value = new Map(depth.value).set(t.tid, n);
}
const decks = new Map(); // tid -> every published decklist (fetched once)
const modal = ref(null); // { entry, tournament }
const modalError = ref('');
async function openDeck(t, standing) {
  modalError.value = '';
  try {
    if (!decks.has(t.tid)) {
      const res = await fetch(`/api/tournaments/${encodeURIComponent(t.tid)}/decks`);
      if (!res.ok) throw new Error(`${res.status}`);
      decks.set(t.tid, await res.json());
    }
    // The list row has the record (W-L-D); the decks call adds the decklist
    const row = (full.value.get(t.tid) ?? t.top).find((s) => s.standing === standing);
    const entry = { ...row, ...decks.get(t.tid).top.find((s) => s.standing === standing) };
    modal.value = { entry, tournament: t.name };
  } catch (err) {
    modalError.value = `Couldn't load the decklist (${err.message})`;
  }
}
// --- Add an event from a Play Riftbound link ---------------------------------------------------
// Riot's events site has no public list of events, so they're added one at a time from a link:
// the server reads that event's page once. Added events can be refreshed and removed again.
const adding = ref(false); // the form is open
const addUrl = ref('');
const addBusy = ref(false);
const addMessage = ref(null); // { text, error }
async function importEvent(url) {
  addBusy.value = true;
  addMessage.value = null;
  try {
    const res = await fetch('/api/tournaments/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      addMessage.value = { text: `${body.status === 'updated' ? 'Updated' : 'Added'} ${body.name} (${body.players} players)` };
      addUrl.value = '';
      tournamentStore.invalidate();
      withoutDecks.value = true; // Play Riftbound events have no decklists: they show with "Show no decklist"
      await load(true);
    } else addMessage.value = { text: body.message ?? `Couldn't add it (${res.status})`, error: true };
  } catch (err) {
    addMessage.value = { text: `Couldn't add it (${err.message})`, error: true };
  } finally {
    addBusy.value = false;
  }
}
async function removeEvent(t) {
  if (!window.confirm(`Remove "${t.name}" from the list? You can add it again from its link.`)) return;
  addMessage.value = null;
  const res = await fetch(`/api/tournaments/import/${encodeURIComponent(t.tid)}`, { method: 'DELETE' }).catch((err) => ({ ok: false, statusText: err.message }));
  if (!res.ok) {
    addMessage.value = { text: `Couldn't remove it (${res.status ?? res.statusText})`, error: true };
    return;
  }
  tournamentStore.invalidate();
  await load(true);
}

// Toast after Add to decks, with a link to the new deck
const toast = ref(null); // { text, href }
let toastTimer = 0;
function onAdded(t) {
  toast.value = t;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.value = null), 8000);
}
onBeforeUnmount(() => clearTimeout(toastTimer));

const updated = computed(() => (state.value.fetchedAt ? new Date(state.value.fetchedAt).toLocaleString() : 'not yet'));
</script>

<template>
  <PageBar title="Tournaments" class="tournaments-bar">
    <template v-if="state.loading || state.enabled">
      <input v-model="query" type="search" class="search" placeholder="Search a legend or a place…" aria-label="Search tournaments by legend or region" />
      <div class="segmented" role="group" aria-label="Time">
        <button v-for="r in RANGES" :key="r.value" type="button" :class="{ active: range === r.value }" :aria-pressed="range === r.value" @click="range = r.value">
          {{ r.label }}
        </button>
      </div>
      <button type="button" :class="['toggle-button', { active: withoutDecks }]" :aria-pressed="withoutDecks ? 'true' : 'false'" title="Also list tournaments where no top-8 player published a decklist" @click="withoutDecks = !withoutDecks">
        Show no decklist
      </button>
      <span class="collection-count" role="status"><b>{{ count.toLocaleString() }}</b> tournaments</span>
      <span class="tournaments-updated">
        <template v-if="state.refreshing">Updating…</template>
        <template v-else>Updated {{ updated }}</template>
        <!-- OpenRift decklists for UVS events: new UVS events wait while any are left to fetch -->
        <template v-if="state.decklists?.backlog"> · <span title="Decklists from OpenRift for UVS events we have are fetched first; new UVS events wait until they're done">Decklists: {{ state.decklists.backlog.toLocaleString() }} events to go</span></template>
        <button type="button" class="link-button" :disabled="state.refreshing" @click="refresh">Refresh</button>
        <button v-if="cardStore.state.meta?.tournaments?.playriftbound !== false" type="button" class="link-button" :aria-expanded="adding ? 'true' : 'false'" title="Add an event from its Play Riftbound link" @click="adding = !adding">Add event</button>
      </span>
    </template>
  </PageBar>

  <main class="container tournaments-page">
    <div v-if="!state.loading && !state.enabled" class="tournaments-setup">
      <p><b>Tournament results come from TopDeck.gg.</b> To load them, add your free TopDeck API key to the <code>.env</code> file:</p>
      <pre>TOPDECK_API_KEY=your-key-here</pre>
      <p>Get a key at <a href="https://topdeck.gg/developers" target="_blank" rel="noopener noreferrer">topdeck.gg/developers</a>, then restart the server.</p>
    </div>

    <template v-else>

      <form v-if="adding" class="tournament-add" @submit.prevent="importEvent(addUrl)">
        <label for="tournament-add-url">Play Riftbound event link</label>
        <input id="tournament-add-url" v-model="addUrl" type="url" required placeholder="https://playriftbound.com/en-US/events/…" :disabled="addBusy" />
        <button type="submit" class="deck-button" :disabled="addBusy || !addUrl.trim()">{{ addBusy ? 'Adding…' : 'Add' }}</button>
        <button type="button" class="link-button" @click="adding = false">Close</button>
        <small>Store events are on Riot's Play Riftbound site, which has no public list of events: paste an event's link to add its results (places and records; it has no legends or decklists).</small>
      </form>
      <p v-if="addMessage" :class="addMessage.error ? 'error' : 'status'" role="status">{{ addMessage.text }}</p>

      <p v-if="state.error" class="error">{{ state.error }}</p>
      <p v-else-if="state.loading" class="status">Loading tournaments…</p>
      <p v-else-if="!state.all" class="status">
        {{ state.refreshing ? 'Fetching tournaments. The first time takes a few minutes.' : 'No tournaments yet.' }}
      </p>
      <p v-else-if="!results.length" class="status">No tournaments match. Try a longer time range{{ withoutDecks ? '' : ', or Show no decklist' }}.</p>

      <div v-else class="t-table" role="table" aria-label="Tournaments">
        <div class="t-head" role="row">
          <span role="columnheader">Date</span>
          <span role="columnheader">Country</span>
          <span role="columnheader">Tournament</span>
          <span role="columnheader">Winner</span>
          <span role="columnheader" class="num">No. Players</span>
        </div>
        <div v-for="t in visible" :key="t.tid" :class="['t-row', { open: open.has(t.tid) }]" role="rowgroup">
          <div
            class="t-main"
            role="row"
            tabindex="0"
            :aria-expanded="open.has(t.tid) ? 'true' : 'false'"
            @click="toggle(t.tid)"
            @keydown.enter.self.prevent="toggle(t.tid)"
            @keydown.space.self.prevent="toggle(t.tid)"
          >
            <span role="cell" class="t-date">{{ dateLabel(t) }}</span>
            <span role="cell" class="t-country" :title="place(t)">
              <img v-if="flagOf(t)" :src="flagOf(t)" :alt="t.country" width="27" height="18" />
              <span v-else class="t-globe" :aria-label="t.online ? 'Online' : 'Country not given'">🌐</span>
            </span>
            <span role="cell" class="t-name">
              <span class="t-title">{{ t.name }}</span>
              <small><span v-if="t.source === 'uvs'" class="t-source" title="Results from UVS Games (Riot's Riftbound Gaming Network); decklists from OpenRift where players shared them">UVS</span><span v-else-if="t.source === 'openrift'" class="t-source" title="From OpenRift's Meta Archive: results and the decklists players shared">OpenRift</span><span v-else-if="t.source === 'playriftbound'" class="t-source" title="Added from its Play Riftbound link: places and records, no legends or decklists">Play Riftbound</span>{{ place(t) }}</small>
            </span>
            <span role="cell" class="t-winner">
              <!-- A deck to open only with a known legend and a decklist; otherwise plain text -->
              <span v-if="t.top[0] && !(t.top[0].leader && t.top[0].hasDeck)" class="t-legend plain"><LegendLabel preview :leader="t.top[0].leader" :index="legends" /></span>
              <button v-else-if="t.top[0]" type="button" class="t-legend" :title="`${t.top[0].name}'s deck`" @click.stop="openDeck(t, t.top[0].standing)">
                <LegendLabel preview :leader="t.top[0].leader" :index="legends" />
              </button>
            </span>
            <span role="cell" class="num t-players">{{ t.players }}</span>
          </div>
          <div v-if="open.has(t.tid)" class="t-top" role="row">
            <div class="t-standing t-standings-head" aria-hidden="true">
              <span>Placing</span>
              <span>Player</span>
              <span>Legend</span>
              <span class="t-record">Score</span>
            </div>
            <ol class="t-standings" :aria-label="`${t.name}: top ${standingsOf(t).length} (placing, player, legend, score)`">
              <li v-for="s in standingsOf(t)" :key="s.standing" :class="['t-standing', placeTier(s.standing) ? `tier-${placeTier(s.standing)}` : 'tier-none']">
                <span class="t-place">{{ ordinal(s.standing) }}</span>
                <span class="t-player">{{ s.name }}</span>
                <button v-if="s.leader && s.hasDeck" type="button" class="t-legend" :title="`${s.name}'s deck`" @click="openDeck(t, s.standing)">
                  <LegendLabel preview :leader="s.leader" :index="legends" />
                </button>
                <span v-else class="t-legend plain" :title="s.hasDeck ? 'No legend given' : 'No decklist published'"><LegendLabel preview :leader="s.leader" :index="legends" /></span>
                <span class="t-record" title="Wins - losses - draws">{{ record(s) }}</span>
              </li>
            </ol>
            <div v-if="depthButtons(t.players, depthOf(t.tid)).length" class="t-depth">
              <button
                v-for="b in depthButtons(t.players, depthOf(t.tid))"
                :key="b.label"
                type="button"
                class="deck-button"
                :disabled="standingsBusy === t.tid"
                @click="showDepth(t, b.depth)"
              >
                {{ standingsBusy === t.tid && b.depth > 8 ? 'Loading…' : b.label }}
              </button>
              <span v-if="standingsError" class="error">{{ standingsError }}</span>
            </div>
            <div v-if="t.source === 'playriftbound'" class="t-depth">
              <a v-if="t.url" class="deck-button" :href="t.url" target="_blank" rel="noopener noreferrer">View on Play Riftbound</a>
              <button type="button" class="deck-button" :disabled="addBusy" title="Read the event's page again" @click="importEvent(t.url)">Refresh</button>
              <button type="button" class="deck-button" @click="removeEvent(t)">Remove</button>
            </div>
          </div>
        </div>
        <button v-if="results.length > shown || notLoaded" type="button" class="deck-button more" :disabled="loadingMore" @click="showMore">Show more ({{ (Math.max(0, results.length - shown) + notLoaded).toLocaleString() }})</button>
      </div>
      <p v-if="modalError" class="error">{{ modalError }}</p>
    </template>

    <DeckListModal v-if="modal" :entry="modal.entry" :tournament="modal.tournament" :card-index="cardsByName" :legend-index="legends" @close="modal = null" @added="onAdded" />
    <p v-if="toast" class="toast tournaments-toast" role="status">
      {{ toast.text }}
      <a v-if="toast.href" :href="toast.href" @click="modal = null">Open the deck</a>
    </p>
  </main>
</template>
