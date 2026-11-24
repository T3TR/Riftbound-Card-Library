// Domain (colour), shown as rune icon toggles.
//   And/Or:   the card has any selected domain (Fury + Chaos -> Fury cards, Chaos cards and
//             Fury/Chaos cards; Fury -> any card with Fury, including Fury/Order)
//   Exactly:  the card's domains are exactly the selected ones (Fury -> mono-Fury cards only;
//             Fury + Chaos -> Fury/Chaos cards only)
import { makeMultiFilter, buildOptions } from './helpers.js';
import { DOMAIN_ORDER } from './normalize.js';

const glyphCode = (d) => (d === 'Colorless' ? 'rb_colorless' : `rb_rune_${d.toLowerCase()}`);

export default makeMultiFilter({
  id: 'domain',
  label: 'Domain',
  param: 'domain',
  control: 'icons',
  modes: ['or', 'exact'], // 'or' is the default; an old saved 'includes' counts as it
  getValues: (n) => n.domains,
  options: (ctx) => buildOptions(ctx, (n) => n.domains, { known: ctx.indexes?.domains, order: DOMAIN_ORDER, glyphCode }),
});
