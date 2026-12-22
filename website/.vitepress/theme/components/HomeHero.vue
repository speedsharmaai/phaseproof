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
  padding-bottom: 122px;
}

.grid {
  display: grid;
  grid-template-columns: minmax(0, 596fr) minmax(0, 604fr);
  grid-template-areas:
    '. terminal'
    'intro terminal'
    'install terminal'
    'guide terminal'
    '. terminal';
  grid-template-rows: 23px auto auto auto 1fr;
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
  font-size: clamp(44px, 5vw, 72px);
  line-height: 1.06;
}

.pp-lead {
  margin-top: 26px;
  line-height: 1.5;
}

.install {
  grid-area: install;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 26px;
  padding: 9px 10px 9px 19px;
  border: 1px solid var(--pp-line);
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
  margin: 16px 0 -10px;
}

@media (max-width: 1199px) {
  .hero {
    padding-top: 40px;
    padding-bottom: 64px;
  }

  .hero .grid {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      'intro'
      'install'
      'terminal'
      'guide';
    grid-template-rows: none;
    max-width: 640px;
    margin: 0;
  }

  .terminal {
    margin-top: 20px;
  }
}

@media (max-width: 639px) {
  .hero {
    padding-top: 28px;
    padding-bottom: 56px;
  }

  h1 {
    font-size: clamp(36px, 11.3vw, 44px);
  }

  .pp-lead {
    margin-top: 22px;
    line-height: 1.55;
  }

  .install {
    --pp-copy-width: 100%;
    --pp-copy-height: 48px;
    flex-flow: column nowrap;
    align-items: stretch;
    gap: 14px;
    margin-top: 22px;
    padding: 16px 15px;
  }

  .pp-command {
    flex: none;
    line-height: 1.45;
  }

  .terminal {
    margin-top: 22px;
  }

  .guide {
    margin-top: 12px;
  }
}
</style>
