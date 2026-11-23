// Keyword reminder texts from every loaded card (see cards/cardText.js), built once per card load.
import { computed } from 'vue';
import { cardStore } from './cards.js';
import { reminderIndex } from '../cards/cardText.js';

export const keywordReminders = computed(() => reminderIndex(cardStore.cards.value.map((c) => c.text?.plain ?? '')));
