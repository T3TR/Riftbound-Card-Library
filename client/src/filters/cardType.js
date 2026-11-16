// Card type: Unit, Spell, Gear, Legend, Battlefield, Rune.
import { makeMultiFilter, buildOptions } from './helpers.js';
import { TYPE_ORDER } from './normalize.js';

export default makeMultiFilter({
  id: 'type',
  label: 'Type',
  param: 'type',
  getValues: (n) => n.type,
  options: (ctx) =>
    buildOptions(ctx, (n) => n.type, {
      known: ctx.indexes?.['card-types'],
      order: TYPE_ORDER,
      glyphCode: (t) => `rb_card_type_${t.toLowerCase()}`,
    }),
});
