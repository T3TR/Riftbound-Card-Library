// Domain (colour), shown as rune icon toggles.
//   Includes: the card has every selected domain (Fury -> any card with Fury, including Fury/Chaos)
//   Exactly:  the card's domains are exactly the selected ones (Fury -> mono-Fury cards only)
import { makeMultiFilter, buildOptions } from './helpers.js';
import { DOMAIN_ORDER } from './normalize.js';

const glyphCode = (d) => (d === 'Colorless' ? 'rb_colorless' : `rb_rune_${d.toLowerCase()}`);

export default makeMultiFilter({
  id: 'domain',
  label: 'Domain',
  param: 'domain',
  control: 'icons',
  modes: ['includes', 'exact'],
  getValues: (n) => n.domains,
  options: (ctx) => buildOptions(ctx, (n) => n.domains, { known: ctx.indexes?.domains, order: DOMAIN_ORDER, glyphCode }),
});
