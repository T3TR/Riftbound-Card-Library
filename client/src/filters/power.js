// Power range. Cards without power (null) only drop out while this range is set.
import { makeRangeFilter } from './helpers.js';

export default makeRangeFilter({ id: 'power', label: 'Power', param: 'power', field: 'power' });
