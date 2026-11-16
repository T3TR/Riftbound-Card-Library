// Rarity, in rarity order rather than alphabetical.
import { makeMultiFilter, buildOptions } from './helpers.js';
import { RARITY_ORDER } from './normalize.js';

export default makeMultiFilter({
  id: 'rarity',
  label: 'Rarity',
  param: 'rarity',
  getValues: (n) => n.rarity,
  options: (ctx) => buildOptions(ctx, (n) => n.rarity, { known: ctx.indexes?.rarities, order: RARITY_ORDER }),
});
