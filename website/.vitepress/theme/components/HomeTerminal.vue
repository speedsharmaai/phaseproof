<script setup lang="ts">
import PpIcon from './PpIcon.vue';
</script>

<template>
  <figure class="term" aria-label="A Claude Code session, abridged">
    <figcaption>Claude Code, abridged session</figcaption>
    <div class="body">
      <p class="ask">&gt; Add OTP sign-in</p>
      <p class="said">Write(src/auth/otp.ts)</p>
      <p class="refused">
        <PpIcon name="lock" :size="20" />
        <span>phaseproof: phase 01 is not approved, so code stays closed. Finish and review the phase docs, then the owner runs /phaseproof:approve 01.</span>
      </p>
      <p class="said gap">Writing scope.md and tasks.md instead.</p>
      <p class="said">Sending them to the doc reviewer... VERDICT: PASS</p>
      <p class="ask gap">&gt; /phaseproof:approve 01</p>
      <p class="ok">phase 01 approved. Code is open for this phase.</p>
      <p class="said">Write(src/auth/otp.ts)</p>
      <p class="ok">Wrote 48 lines</p>
    </div>
  </figure>
</template>

<style scoped>
/* A terminal looks the same in both themes; only its ground is darker in the dark one. */
.term {
  margin: 0;
  overflow: hidden;
  border-radius: 16px;
  background: #1d1b18;
  font-family: var(--vp-font-family-mono);
  font-size: 15.5px;
  line-height: 31px;
}

figcaption {
  padding: 0 20px;
  background: #292724;
  color: #9b9387;
  font-size: 14px;
  line-height: 44px;
}

.body {
  padding: 20px 26px 25px;
}

p {
  margin: 0;
  padding-left: 18px;
  font-size: inherit;
  line-height: inherit;
}

.gap {
  margin-top: 17px;
}

.ask {
  padding-left: 0;
  color: #9b9387;
  text-indent: 0;
}

.said {
  color: #efe9de;
}

.ok {
  color: #9bc4b0;
}

.refused {
  display: flex;
  gap: 14px;
  margin: 4px 0;
  padding: 14px 32px 14px 16px;
  border-radius: 10px;
  background: #352b24;
  color: #e89a7e;
  line-height: 22px;
}

.refused svg {
  flex: none;
}

.refused + .gap {
  margin-top: 22px;
}

.dark .term {
  background: #0e0d0c;
}

.dark figcaption {
  background: #1a1918;
}

.dark .refused {
  background: #281e1a;
}

@media (max-width: 639px) {
  .term {
    border-radius: 14px;
    padding: 18px;
    font-size: 14px;
    line-height: 1.5;
  }

  figcaption {
    padding: 0;
    background: none;
    font-size: 14px;
    line-height: 1.5;
  }

  .dark figcaption {
    background: none;
  }

  .body {
    padding: 0;
  }

  p,
  .gap,
  .refused,
  .refused + .gap {
    margin: 12px 0 0;
    padding-left: 0;
  }

  .refused {
    padding: 0;
    background: none;
  }

  .dark .refused {
    background: none;
  }

  .refused svg {
    display: none;
  }
}
</style>
