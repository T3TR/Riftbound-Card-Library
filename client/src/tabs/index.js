// Tab registry: every top-level view of the app is one entry here.
// To add a tab, create a view component in src/views/ and add an entry below;
// the header and the router pick it up automatically.
//
//   id        – stable key, also the URL hash (#/<id>)
//   label     – text shown in the header tab bar
//   component – the view rendered while the tab is active
import { defineAsyncComponent } from 'vue';
import CardsView from '../views/CardsView.vue';

// Loaded the first time the tab opens, so the Cards tab's first paint stays small.
const DeckBuilderView = defineAsyncComponent(() => import('../views/DeckBuilderView.vue'));
const LibraryView = defineAsyncComponent(() => import('../views/LibraryView.vue'));
const CollectionView = defineAsyncComponent(() => import('../views/CollectionView.vue'));
const MetaView = defineAsyncComponent(() => import('../views/MetaView.vue'));
const RulesView = defineAsyncComponent(() => import('../views/RulesView.vue'));

export const TABS = [
  { id: 'cards', label: 'Card Gallery', component: CardsView },
  { id: 'builder', label: 'Deck Builder', component: DeckBuilderView }, // #/builder/decks, /synergies, /combos
  { id: 'library', label: 'Card Groups', component: LibraryView }, // #/library/combos, /synergies
  { id: 'collection', label: 'Collection', component: CollectionView },
  // Tournaments (#/meta/tournaments) and Meta Breakdown (#/meta/breakdown)
  { id: 'meta', label: 'Tournaments and Meta Breakdown', component: MetaView },
  // Core Rules (#/rules/core, the default), Card Legality, Erratas, Patch Notes
  { id: 'rules', label: 'Rules', component: RulesView },
];

export const DEFAULT_TAB = TABS[0].id;

// Old tab ids that now live elsewhere (#/decks is the Library's Decks sub-tab,
// #/tournaments is Meta Analysis › Tournaments).
export const TAB_ALIASES = { tournaments: 'meta' };

/** Old hashes rewritten to their current form when they're opened. */
export const HASH_REDIRECTS = [
  [/^#\/?tournaments(?=$|[/?])/, '#/meta/tournaments'],
  // The old deck editor is gone: its links open the deck in the Deck Builder
  [/^#\/?(?:library\/)?decks(?=$|[/?])/, '#/builder/decks'],
];

export function findTab(id) {
  return TABS.find((t) => t.id === id) ?? null;
}
