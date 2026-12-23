<script setup lang="ts">
import hosts from '../hosts.json';

const LEVELS = [
  { level: 'tested live', title: 'Tested live', means: 'We ran it in the real tool and watched a write get refused.' },
  { level: 'built from the docs', title: 'Built from the docs', means: "Written to the tool's own docs. Nobody has run it there yet." },
  { level: 'advisory', title: 'Advisory', means: 'Reviews and checks run beside it. Nothing stops a write.' },
] as const;
</script>

<template>
  <section class="pp-section" aria-labelledby="tools-title">
    <div class="pp-wrap">
      <h2 id="tools-title">Which tools, and how sure we are.</h2>
      <div class="levels">
        <div v-for="{ level, title, means } in LEVELS" :key="level" :class="['level', level.split(' ')[0]]">
          <h3>{{ title }}</h3>
          <p class="pp-muted">{{ means }}</p>
          <ul :data-level="level">
            <li v-for="name in hosts[level]" :key="name">{{ name }}</li>
          </ul>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.levels {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 44px;
  margin-top: 40px;
}

.level {
  border-top: 3px solid var(--pp-ink);
  padding-top: 14px;
}

.level.tested {
  border-color: var(--pp-accent);
}

.level.advisory {
  border-color: var(--pp-muted);
}

.level h3 {
  margin-bottom: 12px;
  font-family: var(--vp-font-family-base);
  font-size: 19px;
  line-height: 26px;
}

.tested h3 {
  color: var(--pp-accent);
}

.advisory h3 {
  color: var(--pp-muted);
}

ul {
  margin-top: 20px !important;
}

li {
  font-family: 'Fraunces', Georgia, serif;
  font-size: 26px;
  font-weight: 600;
  line-height: 40px;
}

@media (max-width: 799px) {
  .levels {
    grid-template-columns: minmax(0, 1fr);
    gap: 36px;
    margin-top: 28px;
  }
}

@media (max-width: 639px) {
  .level h3 {
    margin-bottom: 14px;
  }

  ul {
    display: grid;
    gap: 8px;
    margin-top: 18px !important;
  }

  li {
    line-height: 32px;
  }
}
</style>
