<script setup lang="ts">
import { ref } from 'vue';
import { useFlow } from '../flow/useFlow';
import FlowDrawing from './FlowDrawing.vue';
import FlowSteps from './FlowSteps.vue';
import PpIcon from './PpIcon.vue';

const section = ref<Element | null>(null);
const { mounted, wanted, running, frame, step, toggle } = useFlow(section);

const LABEL =
  'A phase in three lanes: you, the builder, the checks. Code is locked while the builder plans and the plan is reviewed. You approve. Then code is open for this phase only: build with tests, proof if planned, review, which on FAIL goes back to build, and the gate, which runs the tests. You say when it goes live.';
</script>

<template>
  <section ref="section" class="pp-section alt" aria-labelledby="flow-title" :style="{ '--pp-play': running ? 'running' : 'paused' }">
    <div class="pp-wrap">
      <div class="head">
        <div>
          <h2 id="flow-title">You sign the plan. Others check the work.</h2>
          <p class="pp-lead">The agent that writes the code never reviews it, and only you can approve.</p>
        </div>
        <!-- Kept unseen until scripts run: without them there is nothing to play. -->
        <button type="button" class="pp-arrow play" :class="{ waiting: !mounted }" :aria-label="wanted ? 'Pause the animation' : 'Play the animation'" @click="toggle">
          <PpIcon :name="wanted ? 'pause' : 'play'" />
          <span class="words">
            <span :class="{ unseen: !wanted }">Pause</span>
            <span :class="{ unseen: wanted }">Play</span>
          </span>
        </button>
      </div>
      <div class="picture">
        <FlowDrawing :frame="frame" :step="step" :label="LABEL" />
      </div>
      <FlowSteps class="list" :frame="frame" />
    </div>
  </section>
</template>

<style scoped>
/* The title has the whole row; the button shares the sentence's. */
.head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
  column-gap: 24px;
}

.head > div {
  display: contents;
}

h2 {
  grid-column: 1 / -1;
}

/* Its 21 pixels of words end where the sentence ends; the touch area stays 44. */

.play {
  gap: 8px;
  margin-bottom: -11px;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}

.waiting {
  visibility: hidden;
}

/* Both words share one place, so the button is as wide with either. */
.words {
  display: grid;
  text-align: left;
}

.words span {
  grid-area: 1 / 1;
}

.unseen {
  visibility: hidden;
}

.picture {
  margin-top: 44px;
}

.list {
  display: none;
}

@media (max-width: 639px) {
  .head {
    grid-template-columns: minmax(0, 1fr);
  }

  .play {
    justify-self: start;
    margin: 28px 0 0;
  }
}

@media (max-width: 1199px) {
  .picture {
    display: none;
  }

  .list {
    display: grid;
  }
}
</style>
