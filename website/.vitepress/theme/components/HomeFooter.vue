<script setup lang="ts">
import { withBase } from 'vitepress';
import { REPO } from '../commands';
</script>

<template>
  <footer class="pp-section alt">
    <div class="pp-wrap">
      <p class="pp-muted">MIT licence. A guardrail against drift, not a sandbox.</p>
      <nav aria-label="Footer">
        <a :href="REPO">GitHub</a>
        <a :href="withBase('/changelog')">Changelog</a>
        <a :href="`${REPO}/blob/main/PRIVACY.md`">Privacy</a>
      </nav>
    </div>
  </footer>
</template>

<style scoped>
footer.pp-section {
  padding-top: 24px;
  padding-bottom: 24px;
}

.pp-wrap p {
  font-size: 16px;
}

.pp-wrap {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
}

nav {
  display: flex;
  gap: 32px;
}

a {
  display: inline-flex;
  align-items: center;
  min-width: 44px;
  min-height: 44px;
  font-size: 16px;
  font-weight: 500;
}

a:hover {
  color: var(--pp-accent);
}

@media (max-width: 639px) {
  footer.pp-section {
    padding: 28px 20px;
  }

  .pp-wrap {
    gap: 12px;
  }

  .pp-wrap p {
    line-height: 1.5;
  }
}
</style>
