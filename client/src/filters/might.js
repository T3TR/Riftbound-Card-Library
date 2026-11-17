// Might: =, ≥ or ≤ a number. Cards without might (null) only drop out while this is set.
import { makeStatFilter } from './helpers.js';

export default makeStatFilter({ id: 'might', label: 'Might', param: 'might', field: 'might' });
