<script setup lang="ts">
import PpIcon from './PpIcon.vue';
import ThemePicture from './ThemePicture.vue';

type Step = { name: string; note: string; who: 'Builder' | 'Checks' | 'You' };

const GROUPS: { title?: string; zone?: 'locked' | 'open'; steps: Step[] }[] = [
  {
    zone: 'locked',
    title: 'Code locked',
    steps: [
      { name: 'Plan', note: 'scope, tasks', who: 'Builder' },
      { name: 'Plan review', note: 'must pass', who: 'Checks' },
    ],
  },
  { steps: [{ name: 'Approve', note: 'only you can', who: 'You' }] },
  {
    zone: 'open',
    title: 'Code open, this phase only',
    steps: [
      { name: 'Build', note: 'with tests', who: 'Builder' },
      { name: 'Proof', note: 'if planned', who: 'Checks' },
      { name: 'Review', note: 'FAIL goes back to Build', who: 'Checks' },
      { name: 'Gate', note: 'runs tests', who: 'Checks' },
    ],
  },
  { steps: [{ name: 'Go live', note: 'you say when', who: 'You' }] },
];
</script>

<template>
  <section class="pp-section alt" aria-labelledby="flow-title">
    <div class="pp-wrap">
      <h2 id="flow-title">You sign the plan. Others check the work.</h2>
      <p class="pp-lead">The agent that writes the code never reviews it, and only you can approve.</p>
      <div class="picture">
        <ThemePicture
          name="flow-desktop"
          :width="1248"
          :height="466"
          alt="A phase in three lanes: you, the builder, the checks. Code is locked while the builder plans and the plan is reviewed. You approve. Then code is open for this phase only: build with tests, proof if planned, review, which on FAIL goes back to build, and the gate, which runs the tests. You say when it goes live."
        />
      </div>
      <ol class="steps">
        <li v-for="group in GROUPS" :key="group.steps[0]!.name" :class="group.zone">
          <p v-if="group.title" class="zone">
            <PpIcon :name="group.zone === 'locked' ? 'lock' : 'unlock'" />
            {{ group.title }}
          </p>
          <ol>
            <li v-for="step in group.steps" :key="step.name" :class="['step', step.who.toLowerCase()]">
              <span><span class="name">{{ step.name }}</span><span class="note">{{ step.note }}</span></span>
              <span class="who">{{ step.who }}</span>
            </li>
          </ol>
        </li>
      </ol>
    </div>
  </section>
</template>

<style scoped>
.picture {
  margin-top: 36px;
}

.steps {
  display: none;
}

@media (max-width: 1023px) {
  .picture {
    display: none;
  }

  .steps {
    display: grid;
    gap: 22px;
    max-width: 640px;
    margin-top: 28px;
  }
}

.locked,
.open {
  padding: 13px;
  border: 1.5px dashed var(--pp-warn);
  border-radius: 14px;
}

.open {
  border-color: var(--pp-accent);
}

.zone {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  color: var(--pp-warn);
  font-weight: 600;
}

.open .zone {
  color: var(--pp-accent);
}

ol ol {
  display: grid;
  gap: 10px;
}

.step {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--pp-line);
  border-radius: 12px;
  background: var(--pp-paper);
}

.step.checks {
  border-color: var(--pp-accent);
  background: var(--pp-accent-soft);
}

.step.you {
  border: 2px solid var(--pp-warn);
  background: var(--pp-warn-soft);
}

.name {
  display: block;
  font-family: 'Fraunces', Georgia, serif;
  font-size: 20px;
  font-weight: 600;
  line-height: 28px;
}

.note {
  display: block;
  color: var(--pp-muted);
  font-size: 16px;
  line-height: 22px;
}

.who {
  font-size: 16px;
  font-weight: 600;
  white-space: nowrap;
}

.checks .who {
  color: var(--pp-accent);
}

.you .who {
  color: var(--pp-warn);
}
</style>
