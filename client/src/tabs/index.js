// Tab registry: every top-level view of the app is one entry here.
// To add a tab, create a view component in src/views/ and add an entry below;
// the header and the router pick it up automatically.
//
//   id        – stable key, also the URL hash (#/<id>)
//   label     – text shown in the header tab bar
//   component – the view rendered while the tab is active
import CardsView from '../views/CardsView.vue';

export const TABS = [
  { id: 'cards', label: 'Cards', component: CardsView },
];

export const DEFAULT_TAB = TABS[0].id;

export function findTab(id) {
  return TABS.find((t) => t.id === id) ?? null;
}
