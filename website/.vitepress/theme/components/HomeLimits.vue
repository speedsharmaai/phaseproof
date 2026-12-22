<script setup lang="ts">
import ArrowLink from './ArrowLink.vue';

const LIMITS = [
  ['Stop an attacker.', 'It is a guardrail against drift, not a security boundary.'],
  ['Catch every write before it happens.', "In Claude Code and Codex, most shell writes are reported right after. In the other tools, phaseproof doesn't see them."],
  ['Test what you did not list.', 'Proof covers the cases you wrote down, and nothing else.'],
] as const;
</script>

<template>
  <section class="pp-section alt" aria-labelledby="limits-title">
    <div class="pp-wrap">
      <h2 id="limits-title">What it will not do.</h2>
      <ul>
        <li v-for="[limit, meaning] in LIMITS" :key="limit">
          <h3>{{ limit }}</h3>
          <p class="pp-muted">{{ meaning }}</p>
        </li>
      </ul>
      <ArrowLink href="/guide/what-the-gate-cannot-stop">Read the full list of limits</ArrowLink>
    </div>
  </section>
</template>

<style scoped>
ul {
  margin: 36px 0 30px !important;
}

li {
  display: grid;
  grid-template-columns: 496fr 708fr;
  gap: 44px;
  align-items: center;
  padding: 24px 0;
  border-top: 1px solid var(--pp-line);
}

h3 {
  font-size: 26px !important;
}

li p {
  max-width: 43rem;
  font-size: 18px;
  line-height: 28px;
}

@media (max-width: 799px) {
  ul {
    margin: 28px 0 13px !important;
  }

  li {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    padding: 20px 0;
  }

  h3 {
    font-size: 23px !important;
    line-height: 28px;
  }

  li p {
    font-size: 17px;
    line-height: 1.55;
  }

  .pp-arrow {
    margin-bottom: -10px;
  }
}
</style>
