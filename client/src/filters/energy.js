// Energy: =, ≥ or ≤ a number. Cards without energy (null) only drop out while this is set.
import { makeStatFilter } from './helpers.js';

export default makeStatFilter({ id: 'energy', label: 'Energy', param: 'energy', field: 'energy' });
