// Supertype: Champion, Signature, Basic, Token.
import { makeMultiFilter, buildOptions } from './helpers.js';

export default makeMultiFilter({
  id: 'supertype',
  label: 'Supertype',
  param: 'super',
  getValues: (n) => n.supertype,
  options: (ctx) =>
    buildOptions(ctx, (n) => n.supertype, {
      known: ctx.indexes?.['card-supertypes'],
      order: ['Champion', 'Signature', 'Basic', 'Token'],
    }),
});
