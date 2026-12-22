<script setup lang="ts">
import { computed } from 'vue';
import { BOXES, zones, type BoxId, type Frame } from '../flow/story';
import PpIcon from './PpIcon.vue';

const props = defineProps<{ frame: Frame | null }>();
const zone = computed(() => zones(props.frame));

const GROUPS: { kind?: 'locked' | 'open'; title?: string; steps: BoxId[] }[] = [
  { kind: 'locked', title: 'Code locked', steps: ['plan', 'plan-review'] },
  { steps: ['approve'] },
  { kind: 'open', title: 'Code open, this phase only', steps: ['build', 'proof', 'review', 'gate'] },
  { steps: ['live'] },
];
// The drawing has a line for this; the list has to say it.
const note = (id: BoxId) => (id === 'review' ? 'FAIL goes back to Build' : BOXES[id].note);
</script>

<template>
  <ol class="steps">
    <li v-for="group in GROUPS" :key="group.steps[0]" :class="[group.kind, group.kind && zone[group.kind]]">
      <svg v-if="group.kind" class="ring" aria-hidden="true"><rect x="0.75" y="0.75" rx="14" /></svg>
      <p v-if="group.title" :class="['zone', { waiting: group.kind === 'open' && !zone.unlocked }]">
        <PpIcon :name="group.kind === 'open' && zone.unlocked ? 'unlock' : 'lock'" />
        {{ group.title }}
      </p>
      <ol>
        <li v-for="id in group.steps" :key="id" :class="['step', BOXES[id].who.toLowerCase(), { on: frame?.box === id }]" :data-box="id">
          <span><span class="name">{{ BOXES[id].name }}</span><span class="note">{{ note(id) }}</span></span>
          <span class="who">{{ BOXES[id].who }}</span>
        </li>
      </ol>
    </li>
  </ol>
</template>

<style scoped src="../flow/steps.css"></style>
