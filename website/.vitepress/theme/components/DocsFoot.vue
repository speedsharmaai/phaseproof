<script setup lang="ts">
import { withBase } from 'vitepress';
import { REPO } from '../commands';
</script>

<template>
  <footer class="pp-docs-foot">
    <span>MIT licence. A guardrail against drift, not a sandbox.</span>
    <nav aria-label="Footer">
      <a :href="REPO">GitHub</a>
      <a :href="withBase('/changelog')">Changelog</a>
      <a :href="`${REPO}/blob/main/PRIVACY.md`">Privacy</a>
    </nav>
  </footer>
</template>
