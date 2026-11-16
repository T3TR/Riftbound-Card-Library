// Artist.
import { makeMultiFilter, buildOptions } from './helpers.js';

export default makeMultiFilter({
  id: 'artist',
  label: 'Artist',
  param: 'artist',
  searchable: true,
  getValues: (n) => n.artist,
  options: (ctx) => buildOptions(ctx, (n) => n.artist, { known: ctx.indexes?.artists, sort: 'alpha' }),
});
