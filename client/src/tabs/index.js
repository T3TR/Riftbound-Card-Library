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
const LibraryView = defineAsyncComponent(() => import('../views/LibraryView.vue'));
const CollectionView = defineAsyncComponent(() => import('../views/CollectionView.vue'));
const TournamentsView = defineAsyncComponent(() => import('../views/TournamentsView.vue'));

export const TABS = [
  { id: 'cards', label: 'Cards', component: CardsView },
  { id: 'collection', label: 'Collection', component: CollectionView },
  { id: 'tournaments', label: 'Tournaments', component: TournamentsView },
  { id: 'library', label: 'Library', component: LibraryView },
];

export const DEFAULT_TAB = TABS[0].id;

// Old tab ids that now live elsewhere (#/decks is the Library's Decks sub-tab).
export const TAB_ALIASES = { decks: 'library' };

export function findTab(id) {
  return TABS.find((t) => t.id === id) ?? null;
}
