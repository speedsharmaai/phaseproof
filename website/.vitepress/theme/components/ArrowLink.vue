<script setup lang="ts">
import { withBase } from 'vitepress';
import PpIcon from './PpIcon.vue';

defineProps<{ href: string; target?: string }>();
</script>

<template>
  <a class="pp-arrow" :href="withBase(href)" :target="target">
    <slot />
    <PpIcon name="arrow" />
  </a>
</template>
