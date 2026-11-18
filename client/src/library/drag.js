// The card being dragged in the Library (native HTML5 drag and drop). Browsers hide
// the drag data until the drop, so the drop targets read it here to show whether a
// drop is allowed while hovering.
import { ref } from 'vue';

/** null, or { id, from: 'search' | <deck section> | 'synergy', index? } */
export const dragging = ref(null);

export function startDrag(event, info) {
  dragging.value = info;
  event.dataTransfer.effectAllowed = info.from === 'search' ? 'copy' : 'move';
  event.dataTransfer.setData('text/plain', info.id); // Firefox only starts a drag with data
}

export function endDrag() {
  dragging.value = null;
}
