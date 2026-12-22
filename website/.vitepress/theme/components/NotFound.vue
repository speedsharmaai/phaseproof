<script setup lang="ts">
import { useData } from 'vitepress';
import ArrowLink from './ArrowLink.vue';
import PpIcon from './PpIcon.vue';

const { theme } = useData();
const reference: string = theme.value.nav.find((item: { text: string }) => item.text === 'Reference').link;
</script>

<template>
  <main class="pp-404">
    <div class="pp-wrap">
      <PpIcon name="unknown" :size="54" />
      <h1>This page is not here.</h1>
      <p>The address may have changed. These are the pages most people look for.</p>
      <nav aria-label="Pages to try">
        <ArrowLink href="/">Home</ArrowLink>
        <ArrowLink href="/guide/start-a-project">First-project guide</ArrowLink>
        <ArrowLink :href="reference">Reference</ArrowLink>
      </nav>
    </div>
  </main>
</template>

<style scoped>
.pp-404 {
  display: flex;
  align-items: center;
  min-height: calc(100vh - var(--vp-nav-height));
  padding: 48px max(20px, min(96px, 6.67vw));
}

.pp-wrap {
  width: 100%;
}

svg {
  color: var(--pp-muted);
}

h1 {
  margin: 32px 0 26px;
  font-size: clamp(40px, 5vw, 72px);
  line-height: 1.15;
}

p {
  margin: 0;
  color: var(--pp-muted);
  font-size: 20px;
  line-height: 30px;
}

nav {
  display: flex;
  flex-wrap: wrap;
  column-gap: 36px;
  margin-top: 12px;
}
</style>
