<script setup lang="ts">
import { computed } from 'vue';
import { BOXES, LINES, zones, type Frame } from '../flow/story';

const props = defineProps<{ frame: Frame | null; step: number; label: string }>();
const zone = computed(() => zones(props.frame));
const LANES = [
  { name: 'You', y: 120 },
  { name: 'Builder', y: 260 },
  { name: 'Checks', y: 400 },
] as const;
</script>

<template>
  <svg class="flow" viewBox="0 0 1248 464" role="img" :aria-label="label">
    <rect v-for="y in [184, 324]" :key="y" class="rule" x="0" :y="y" width="1248" height="1" />
    <rect :class="['zone', 'locked', zone.locked]" x="92" y="0.75" width="286" height="462.5" rx="18" />
    <rect :class="['zone', 'open', zone.open]" x="528" y="0.75" width="558" height="462.5" rx="18" />

    <g class="title locked" transform="translate(108 18)">
      <g class="icon" transform="scale(.75)">
        <rect x="3" y="11" width="18" height="11" rx="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </g>
      <text x="27" y="15">Code locked</text>
    </g>
    <g :class="['title', 'open', { waiting: !zone.unlocked }]" transform="translate(544 18)">
      <g class="icon" transform="scale(.75)">
        <rect x="3" y="11" width="18" height="11" rx="2" />
        <path class="shackle" :class="{ hidden: zone.unlocked }" d="M7 11V7a5 5 0 0 1 10 0v4" />
        <path class="shackle" :class="{ hidden: !zone.unlocked }" d="M7 11V7a5 5 0 0 1 9.9-1" />
      </g>
      <text x="27" y="15">Code open, for this phase only</text>
    </g>

    <text v-for="lane in LANES" :key="lane.name" :class="['lane', lane.name.toLowerCase()]" x="0" :y="lane.y">{{ lane.name }}</text>

    <g v-for="(line, id) in LINES" :key="id" :class="['line', line.tone, { on: frame?.line === id }]" :data-line="id">
      <path class="stroke" :d="line.path" />
      <path class="tip" :d="line.tip" />
    </g>
    <text class="verdict pass" x="886" y="385">PASS</text>
    <text class="verdict fail" x="694" y="245">FAIL: fix it</text>

    <g v-for="(box, id) in BOXES" :key="id" :class="['box', box.who.toLowerCase(), { on: frame?.box === id }]" :data-box="id">
      <rect :x="box.x" :y="box.y" width="126" height="100" rx="12" />
      <text class="name" :x="box.x + 12" :y="box.y + 45">{{ box.name }}</text>
      <text class="note" :x="box.x + 12" :y="box.y + 69">{{ box.note }}</text>
    </g>

    <!-- A dash of no length with a round end is a dot; moving the dash moves it. Keyed so each trip starts afresh. -->
    <path v-if="frame?.line" :key="step" :class="['dot', LINES[frame.line].tone]" :d="LINES[frame.line].path" pathLength="100" />
  </svg>
</template>

<style scoped src="../flow/drawing.css"></style>
