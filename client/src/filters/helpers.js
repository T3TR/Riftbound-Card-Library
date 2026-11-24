// Factories for the common filter shapes. Each filter file calls one of these
// (or writes the object by hand) and is added to the registry in index.js.
import { countValues } from './normalize.js';

// Match rules a multi-select filter can use. 'or' and 'exact' are offered as user-selectable
// modes (Domain); 'any' is the default fixed rule (Type, Set, ...) and 'includes' a fixed rule
// too (Keywords).
const MATCH_MODES = [
  { value: 'or', label: 'And/Or' }, // the card has any of the selected values (one, another, or several)
  { value: 'exact', label: 'Exactly' }, // the card's values are exactly the selected set
  { value: 'includes', label: 'Includes' }, // the card has every selected value (and may have others)
];

/**
 * Build option lists: known values (from /api/indexes or /api/sets) in the given
 * order, or values found on the cards when the index is unavailable. Options no
 * card uses are dropped. Each option: { value, label, count, glyphCode? }.
 */
export function buildOptions(ctx, getValues, { known, order, label = (v) => String(v), glyphCode, sort = 'order' } = {}) {
  const counts = countValues(ctx.cards ?? [], getValues);
  let values = known?.length ? known.filter((v) => counts.has(v)) : [...counts.keys()];
  if (order) {
    const rank = (v) => (order.indexOf(v) === -1 ? order.length : order.indexOf(v));
    values = [...values].sort((a, b) => rank(a) - rank(b) || String(a).localeCompare(String(b)));
  } else if (sort === 'alpha') {
    values = [...values].sort((a, b) => String(label(a)).localeCompare(String(label(b))));
  }
  return values.map((v) => ({ value: v, label: label(v), count: counts.get(v) ?? 0, glyphCode: glyphCode?.(v) ?? null }));
}

/**
 * Multi-select filter. Value: { values: [], mode }.
 * @param {object} cfg
 * @param {(n) => any[]|any} cfg.getValues   card._n -> the card's values for this filter
 * @param {string[]} [cfg.modes]             MATCH_MODES values the user can pick; the first is the default
 * @param {string} [cfg.match]               fixed rule when there is no choice: 'any' (default) or 'includes'
 * @param {'dropdown'|'icons'} [cfg.control] how the sidebar renders it
 * @param {(v) => string} [cfg.normalize]    compare values through this (e.g. lower-case)
 */
export function makeMultiFilter({ id, label, param, getValues, options, modes, match = 'any', control = 'dropdown', searchable = false, normalize }) {
  const norm = normalize ?? ((v) => v);
  const allowedModes = modes ? modes.map((m) => MATCH_MODES.find((x) => x.value === m)) : null;
  const defaultMode = allowedModes ? allowedModes[0].value : match;
  const modeLabel = (mode) => MATCH_MODES.find((m) => m.value === mode)?.label ?? mode;
  // A mode this filter doesn't offer (e.g. Domain's old 'includes', still in saved preferences) is its default
  const modeOf = (value) => (allowedModes ? (allowedModes.some((m) => m.value === value?.mode) ? value.mode : defaultMode) : match);

  return {
    id,
    label,
    control,
    searchable,
    modes: allowedModes,
    defaultValue: () => ({ values: [], mode: defaultMode }),
    isActive: (value) => value?.values?.length > 0,
    options,
    test(card, value) {
      const selected = value.values.map(norm);
      const have = [].concat(getValues(card._n) ?? []).map(norm);
      const mode = modeOf(value);
      if (mode === 'includes') return selected.every((v) => have.includes(v));
      if (mode === 'exact') return have.length === selected.length && selected.every((v) => have.includes(v));
      return selected.some((v) => have.includes(v));
    },
    chips(value, optionList = []) {
      const mode = modeOf(value);
      const prefix = allowedModes && mode !== defaultMode ? `${label} (${modeLabel(mode)})` : label;
      return value.values.map((v) => ({
        key: `${id}:${v}`,
        label: `${prefix}: ${optionList.find((o) => o.value === v)?.label ?? v}`,
        value: { ...value, mode: allowedModes ? mode : value.mode, values: value.values.filter((x) => x !== v) },
      }));
    },
    toQuery(value, params) {
      for (const v of value.values) params.append(param, v);
      if (allowedModes && modeOf(value) !== defaultMode) params.set(`${param}Mode`, modeOf(value));
    },
    fromQuery(params) {
      const mode = params.get(`${param}Mode`);
      return {
        values: params.getAll(param).filter(Boolean),
        mode: allowedModes?.some((m) => m.value === mode) ? mode : defaultMode,
      };
    },
  };
}

const STAT_OPS = [
  { value: 'eq', label: '=', name: 'Equal to', test: (v, n) => v === n },
  { value: 'gte', label: '≥', name: 'At least', test: (v, n) => v >= n },
  { value: 'lte', label: '≤', name: 'At most', test: (v, n) => v <= n },
];

/**
 * Compare a numeric stat with a number. Value: { op: 'eq' | 'gte' | 'lte', n: number | null }.
 * The filter is off while n is null. Cards with no value for the stat (e.g. Legends
 * have no energy) only drop out while it is on.
 */
export function makeStatFilter({ id, label, param, field }) {
  const opOf = (op) => STAT_OPS.find((o) => o.value === op) ?? STAT_OPS[0];
  const toNum = (s) => (s === null || s === '' || !/^\d+$/.test(s) ? null : Number(s));

  return {
    id,
    label,
    control: 'stat',
    ops: STAT_OPS.map(({ value, label, name }) => ({ value, label, name })),
    defaultValue: () => ({ op: 'eq', n: null }),
    isActive: (value) => value?.n !== null && value?.n !== undefined,
    options(ctx) {
      const values = (ctx.cards ?? []).map((c) => c._n[field]).filter((v) => v !== null);
      return values.length ? { min: Math.min(0, ...values), max: Math.max(...values) } : { min: 0, max: 0 };
    },
    test(card, { op, n }) {
      const v = card._n[field];
      if (v === null || v === undefined) return false;
      return opOf(op).test(v, n);
    },
    chips(value) {
      return [{ key: id, label: `${label} ${opOf(value.op).label} ${value.n}`, value: { ...value, n: null } }];
    },
    toQuery({ op, n }, params) {
      params.set(param, String(n));
      if (op !== 'eq') params.set(`${param}Op`, op);
    },
    fromQuery(params) {
      const op = params.get(`${param}Op`);
      return { op: STAT_OPS.some((o) => o.value === op) ? op : 'eq', n: toNum(params.get(param)) };
    },
  };
}
