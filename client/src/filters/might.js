// Might range. Cards without might (null) only drop out while this range is set.
import { makeRangeFilter } from './helpers.js';

export default makeRangeFilter({ id: 'might', label: 'Might', param: 'might', field: 'might' });
