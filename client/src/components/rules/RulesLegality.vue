<script setup>
// Card Legality (#/rules/legality): the Rules Hub's legality lists ("Constructed Format Legality",
// "2v2 Constructed Legality"), each with its date and intro, then one gray box per banned category
// (Cards, Battlefields, Legends, ...). A category the hub adds later gets its own box by itself.
defineProps({
  lists: { type: Array, required: true },
  hubUrl: { type: String, default: '' },
});
</script>

<template>
  <div class="rules-panel legality">
    <section v-for="list in lists" :key="list.title" class="legality-list">
      <h2 class="rules-panel-title">{{ list.title }}</h2>
      <p v-if="list.lastUpdated" class="legality-updated">Last updated: <b>{{ list.lastUpdated }}</b></p>
      <p v-for="(text, i) in list.intro" :key="i" class="legality-intro">{{ text }}</p>
      <div class="legality-groups">
        <div v-for="g in list.groups" :key="g.title" class="legality-group">
          <h3>
            Banned {{ g.title }}
            <span class="legality-count">{{ g.items.length }}</span>
          </h3>
          <ul>
            <li v-for="name in g.items" :key="name">{{ name }}</li>
          </ul>
        </div>
      </div>
    </section>
    <p v-if="hubUrl" class="rules-source status">From the official <a :href="hubUrl" target="_blank" rel="noopener">Riftbound Rules Hub</a>.</p>
  </div>
</template>
