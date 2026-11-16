// Filter and sort state <-> URL query string, so a view can be bookmarked.
import { valuesFromQuery, valuesToQuery } from './filters/index.js';
import { DEFAULT_SORT, SORTS } from './sorting.js';

export function readUrlState(search = window.location.search) {
  const params = new URLSearchParams(search);
  const sort = SORTS.some((s) => s.value === params.get('sort')) ? params.get('sort') : DEFAULT_SORT.sort;
  const dir = params.get('dir') === 'desc' ? 'desc' : 'asc';
  return { values: valuesFromQuery(params), sort, dir };
}

export function buildQuery(values, sort, dir) {
  const params = valuesToQuery(values);
  if (sort !== DEFAULT_SORT.sort) params.set('sort', sort);
  if (dir !== DEFAULT_SORT.dir) params.set('dir', dir);
  return params.toString();
}

let timer = null;
/** Update the address bar without adding history entries (debounced while typing). */
export function writeUrlState(values, sort, dir) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const query = buildQuery(values, sort, dir);
    const url = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
    if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(null, '', url);
    }
  }, 250);
}
