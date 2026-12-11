<script setup>
// The larger card image for the app's hover preview (library/hoverPreview.js): still, over the
// hovered card or beside a hovered name.
// It never takes the pointer (pointer-events: none), so clicks and drag and drop work as usual.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { anchoredPosition, bindPreviewCleanup, hoverPreview, previewPosition, previewSize } from '../library/hoverPreview.js';
import { sizedImage } from '../images.js';

const s = hoverPreview.state;
const size = computed(() => previewSize(s.card));
const viewport = ref({ width: window.innerWidth, height: window.innerHeight });
const pos = computed(() => (s.box ? anchoredPosition(s.box, size.value, viewport.value, s.over) : previewPosition({ x: s.x, y: s.y }, size.value, viewport.value)));
// Full-size image, the thumbnail if that fails
const failed = ref(false);
watch(() => s.card, () => {
  failed.value = false;
  viewport.value = { width: window.innerWidth, height: window.innerHeight };
});
// Route changes, blur, scrolling or a press anywhere hide it
let unbind = () => {};
onMounted(() => (unbind = bindPreviewCleanup()));
onBeforeUnmount(() => unbind());
const src = computed(() => (failed.value ? sizedImage(s.card?.media?.image_url, 240) : s.card?.media?.image_url));
</script>

<template>
  <Teleport to="body">
  <div
    v-if="s.visible && !s.blocked && s.card?.media?.image_url"
    class="hover-preview"
    :style="{ left: `${pos.left}px`, top: `${pos.top}px`, width: `${size.width}px`, height: `${size.height}px` }"
    aria-hidden="true"
  >
    <img :src="src" alt="" @error="failed = true" />
  </div>
  </Teleport>
</template>
