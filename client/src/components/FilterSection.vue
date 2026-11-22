<script setup>
// One filter in a page bar's Filters panel: a small uppercase label over its control.
defineProps({
  label: { type: String, required: true },
  /** id for the label, for controls that point at it with aria-labelledby */
  labelId: { type: String, default: undefined },
  /** A dot beside the label while the filter is set */
  active: { type: Boolean, default: false },
});
</script>

<template>
  <section class="filter-section">
    <h3 :id="labelId" class="filter-label">
      {{ label }}
      <span v-if="active" class="active-dot" aria-label="active" />
    </h3>
    <slot />
  </section>
</template>
