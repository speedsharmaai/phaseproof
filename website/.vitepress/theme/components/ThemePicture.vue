<script setup lang="ts">
import { withBase } from 'vitepress';

defineProps<{ name: string; alt: string; width: number; height: number }>();
</script>

<template>
  <!-- Lazy, so the picture of the theme not shown, or of the other screen width, is not downloaded. -->
  <img class="only-light" :src="withBase(`/landing/${name}-light.png`)" :alt="alt" :width="width" :height="height" loading="lazy" decoding="async" />
  <img class="only-dark" :src="withBase(`/landing/${name}-dark.png`)" :alt="alt" :width="width" :height="height" loading="lazy" decoding="async" />
</template>

<style scoped>
img {
  display: block;
  width: 100%;
  height: auto;
}
</style>
