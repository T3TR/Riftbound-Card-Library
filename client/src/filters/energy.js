// Energy range. Cards without energy (null) only drop out while this range is set.
import { makeRangeFilter } from './helpers.js';

export default makeRangeFilter({ id: 'energy', label: 'Energy', param: 'energy', field: 'energy' });
