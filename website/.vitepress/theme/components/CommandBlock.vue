<script setup lang="ts">
import { breakPieces, displayParts } from '../commands';

defineProps<{ commands: string[] }>();
</script>

<template>
  <pre class="pp-command"><code><span v-for="command in commands" :key="command" class="line"><template v-for="(part, index) in displayParts(command)" :key="part"><template v-if="index"><span class="wide"> \
  </span><span class="narrow">{{ ' ' }}</span></template><template v-for="(piece, at) in breakPieces(part)" :key="piece"><wbr v-if="at" />{{ piece }}</template></template></span></code></pre>
</template>
