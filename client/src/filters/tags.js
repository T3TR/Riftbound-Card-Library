// Tags: champion names and regions (e.g. Jinx, Zaun).
import { makeMultiFilter, buildOptions } from './helpers.js';

export default makeMultiFilter({
  id: 'tag',
  label: 'Tag',
  param: 'tag',
  searchable: true,
  getValues: (n) => n.tags,
  options: (ctx) => buildOptions(ctx, (n) => n.tags, { known: ctx.indexes?.tags, sort: 'alpha' }),
});
