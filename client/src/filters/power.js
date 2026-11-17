// Power: =, ≥ or ≤ a number. Cards without power (null) only drop out while this is set.
import { makeStatFilter } from './helpers.js';

export default makeStatFilter({ id: 'power', label: 'Power', param: 'power', field: 'power' });
