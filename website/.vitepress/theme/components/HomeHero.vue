<script setup lang="ts">
import { CLAUDE_COMMANDS, shellText } from '../commands';
import ArrowLink from './ArrowLink.vue';
import CommandBlock from './CommandBlock.vue';
import CopyButton from './CopyButton.vue';
import HomeTerminal from './HomeTerminal.vue';
</script>

<template>
  <section class="pp-section hero" aria-labelledby="hero-title">
    <div class="pp-wrap grid">
      <div class="intro">
        <h1 id="hero-title">Make the AI <br />build in phases.</h1>
        <p class="pp-lead">Your coding agent plans first. Code stays locked until you approve the plan, and each phase can end with proof you can open and watch.</p>
      </div>
      <div class="install">
        <CommandBlock :commands="CLAUDE_COMMANDS" />
        <CopyButton :text="shellText(CLAUDE_COMMANDS)" label="the Claude Code install commands" />
      </div>
      <p class="guide"><ArrowLink href="/guide/start-a-project">Read the first-project guide</ArrowLink></p>
      <HomeTerminal class="terminal" />
    </div>
  </section>
</template>

<style scoped>
.hero {
  padding-top: 64px;
  padding-bottom: 120px;
}

.grid {
  display: grid;
  grid-template-columns: minmax(0, 572fr) minmax(0, 628fr);
  grid-template-areas:
    '. terminal'
    'intro terminal'
    'install terminal'
    'guide terminal'
    '. terminal';
  grid-template-rows: 1fr auto auto auto 1fr;
  column-gap: 48px;
}

.intro {
  grid-area: intro;
}

.terminal {
  grid-area: terminal;
  align-self: center;
}

h1 {
  font-size: clamp(44px, 4.9vw, 70px);
  line-height: 1.09;
}

.pp-lead {
  margin-top: 30px;
}

.install {
  grid-area: install;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 28px;
  padding: 8px 9px 8px 18px;
  border: 2px solid var(--pp-line);
  border-radius: 12px;
  background: var(--pp-card);
}

.pp-command {
  flex: 1 1 0;
  min-width: 0;
  line-height: 26px;
}

@media (min-width: 640px) {
  .pp-command :deep(.line + .line) {
    margin-top: 0;
  }
}

.guide {
  grid-area: guide;
  margin: 14px 0 0;
}

@media (max-width: 1099px) {
  .hero {
    padding-top: 40px;
    padding-bottom: 64px;
  }

  .grid {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      'intro'
      'install'
      'terminal'
      'guide';
    grid-template-rows: none;
    max-width: 640px;
  }

  .terminal {
    margin-top: 20px;
  }
}

@media (max-width: 639px) {
  .hero {
    padding-top: 24px;
  }

  .pp-lead {
    margin-top: 24px;
  }

  .install {
    --pp-copy-width: 100%;
    --pp-copy-height: 48px;
    flex-direction: column;
    align-items: stretch;
    gap: 20px;
    padding: 15px;
  }

  .pp-command {
    flex: none;
    line-height: 20px;
  }
}
</style>
