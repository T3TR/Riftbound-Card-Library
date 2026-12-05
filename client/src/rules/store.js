// The Rules page's data, each fetched once and kept for the session:
//   core  GET /api/rules/core  the Core Rules (the server checks the Rules Hub's "last updated"
//         date when it starts and downloads new rules only when it changed)
//   hub   GET /api/rules/hub   the legality lists, patch notes and errata from the Rules Hub
import { markRaw, reactive } from 'vue';

export const rulesStore = reactive({ core: null, hub: null, loading: false, error: '', hubLoading: false, hubError: '' });

const getJson = (url) =>
  fetch(url).then((r) =>
    r.ok
      ? r.json()
      : r.json().then(
          (b) => Promise.reject(new Error(b?.error ?? `${r.status} ${r.statusText}`)),
          () => Promise.reject(new Error(`${r.status} ${r.statusText}`)),
        ),
  );

const loads = {};
function load(key, url, flags) {
  if (rulesStore[key]) return Promise.resolve(rulesStore[key]);
  rulesStore[flags.loading] = true;
  rulesStore[flags.error] = '';
  loads[key] ??= getJson(url)
    .then((body) => (rulesStore[key] = markRaw(body)))
    .catch((err) => {
      rulesStore[flags.error] = err.message;
      throw err;
    })
    .finally(() => {
      rulesStore[flags.loading] = false;
      loads[key] = null;
    });
  return loads[key];
}

export const loadCoreRules = () => load('core', '/api/rules/core', { loading: 'loading', error: 'error' });
export const loadHub = () => load('hub', '/api/rules/hub', { loading: 'hubLoading', error: 'hubError' });
