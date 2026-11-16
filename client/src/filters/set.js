// Set, ordered by release. Labels come from /api/sets.
import { makeMultiFilter, buildOptions } from './helpers.js';

export default makeMultiFilter({
  id: 'set',
  label: 'Set',
  param: 'set',
  getValues: (n) => n.setId,
  options(ctx) {
    const sets = ctx.sets ?? [];
    const names = new Map(sets.map((s) => [s.set_id, s.name]));
    const order = ctx.setOrder ? [...ctx.setOrder.keys()] : undefined;
    return buildOptions(ctx, (n) => n.setId, {
      known: order,
      order,
      label: (id) => (names.has(id) ? `${names.get(id)} (${id})` : id),
    });
  },
});
