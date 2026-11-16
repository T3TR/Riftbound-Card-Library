// Domain (colour). Any of / All of / Exactly: "Fury + Chaos, All of" finds dual-domain cards.
import { makeMultiFilter, buildOptions } from './helpers.js';
import { DOMAIN_ORDER } from './normalize.js';

const glyphCode = (d) => (d === 'Colorless' ? 'rb_colorless' : `rb_rune_${d.toLowerCase()}`);

export default makeMultiFilter({
  id: 'domain',
  label: 'Domain',
  param: 'domain',
  modes: ['any', 'all', 'exact'],
  getValues: (n) => n.domains,
  options: (ctx) => buildOptions(ctx, (n) => n.domains, { known: ctx.indexes?.domains, order: DOMAIN_ORDER, glyphCode }),
});
