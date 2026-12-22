<script setup lang="ts">
import ArrowLink from './ArrowLink.vue';
import ThemePicture from './ThemePicture.vue';
</script>

<template>
  <section class="pp-section alt" aria-labelledby="proof-title">
    <div class="pp-wrap">
      <div class="head">
        <div>
          <h2 id="proof-title">Open the proof and watch it run.</h2>
          <p class="pp-lead">One page per run: each case, before and after, with its pictures and video.</p>
        </div>
        <ArrowLink href="/sample-proof/chat/index.html" target="_self">Open the sample report</ArrowLink>
      </div>
      <div class="wide">
        <ThemePicture
          name="report"
          :width="1248"
          :height="980"
          alt="The sample proof report: PASSED, 2 of 2 test cases. One case is open with its steps and its video, beside what changed: the Send button before, after, and where the two differ."
        />
      </div>
      <div class="narrow">
        <ThemePicture
          name="report-phone-case"
          :width="354"
          :height="290"
          alt="A case in the sample report: a person types a message in the page and sees it appear. PASSED. It changed, as the plan for this phase says it should."
        />
        <ThemePicture name="report-phone" :width="354" :height="342" alt="What changed in that case: the Send button before, after, and where the two differ." />
      </div>
    </div>
  </section>
</template>

<style scoped>
.head {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: 12px 24px;
}

.head .pp-arrow {
  margin-bottom: -11px;
}

.wide {
  margin-top: 44px;
}

.wide :deep(img),
.narrow :deep(img) {
  border: 1px solid var(--pp-line);
  border-radius: 16px;
}

.narrow {
  display: none;
}

@media (max-width: 1199px) {
  .wide {
    display: none;
  }

  .narrow {
    display: grid;
    gap: 26px;
    align-items: start;
    max-width: 354px;
    margin-top: 24px;
  }
}

@media (min-width: 740px) and (max-width: 1199px) {
  .narrow {
    grid-template-columns: 1fr 1fr;
    max-width: 736px;
  }
}

@media (max-width: 639px) {
  .head {
    row-gap: 10px;
  }

  .head .pp-arrow {
    margin-bottom: -10px;
  }
}
</style>
