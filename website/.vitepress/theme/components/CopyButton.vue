<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { copyWords, createCopier, type CopyState } from '../copier';

const props = defineProps<{ text: string; label: string }>();
const state = ref<CopyState>('idle');
const { copy, stop } = createCopier(
  async (text) => navigator.clipboard.writeText(text),
  (next) => (state.value = next),
);
const words = computed(() => copyWords(state.value, props.label));
const mounted = ref(false);
onMounted(() => (mounted.value = true));
onUnmounted(stop);
</script>

<template>
  <!-- Kept unseen until scripts run: without them it would do nothing. -->
  <button type="button" class="pp-copy" :class="{ copied: state === 'copied', waiting: !mounted }" :aria-label="words.name" @click="copy(props.text)">
    {{ words.button }}
  </button>
  <span role="status" class="pp-copy-status" :class="{ failed: state === 'failed' }">{{ words.status }}</span>
</template>

<style scoped>
.pp-copy {
  flex: none;
  box-sizing: border-box;
  width: var(--pp-copy-width, 76px);
  height: var(--pp-copy-height, 44px);
  border: 1px solid var(--pp-accent);
  border-radius: 10px;
  background: var(--pp-accent);
  color: var(--pp-on-accent);
  font-size: 17px;
  font-weight: 600;
  cursor: pointer;
}

.pp-copy.waiting {
  visibility: hidden;
}

.pp-copy.copied {
  background: var(--pp-accent-soft);
  color: var(--pp-accent);
}

.pp-copy-status {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.pp-copy-status.failed {
  position: static;
  flex-basis: 100%;
  width: auto;
  height: auto;
  overflow: visible;
  clip-path: none;
  white-space: normal;
  color: var(--pp-warn);
  font-size: 16px;
  line-height: 24px;
}
</style>
