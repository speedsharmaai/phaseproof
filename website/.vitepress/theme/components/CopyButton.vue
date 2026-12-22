<script setup lang="ts">
import { onUnmounted, ref } from 'vue';
import { createCopier, type CopyState } from '../copier';

const props = defineProps<{ text: string; label: string }>();
const state = ref<CopyState>('idle');
const { copy, stop } = createCopier(
  async (text) => navigator.clipboard.writeText(text),
  (next) => (state.value = next),
);
onUnmounted(stop);
</script>

<template>
  <button type="button" class="pp-copy" :class="{ copied: state === 'copied' }" :aria-label="state === 'copied' ? `Copied: ${props.label}` : `Copy ${props.label}`" @click="copy(props.text)">
    {{ state === 'copied' ? 'Copied' : 'Copy' }}
  </button>
  <span role="status" class="pp-copy-status" :class="{ failed: state === 'failed' }">
    {{ state === 'failed' ? 'Copying did not work. Select the text and copy it by hand.' : state === 'copied' ? 'Copied to the clipboard.' : '' }}
  </span>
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
