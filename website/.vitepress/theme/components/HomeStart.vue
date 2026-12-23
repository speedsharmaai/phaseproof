<script setup lang="ts">
import { withBase } from 'vitepress';
import { CLAUDE_COMMANDS, CODEX_COMMANDS, shellText } from '../commands';
import ArrowLink from './ArrowLink.vue';
import CommandBlock from './CommandBlock.vue';
import CopyButton from './CopyButton.vue';

const INSTALLS = [
  { tool: 'Claude Code', commands: CLAUDE_COMMANDS },
  { tool: 'Codex', commands: CODEX_COMMANDS },
];

const STEPS = [
  ['/phaseproof:kickoff', 'Set the goal and the list of phases.'],
  ['/phaseproof:phase 01', 'Write the plan and have it reviewed.'],
  ['/phaseproof:approve 01', 'You open the code. Only you can.'],
  ['/phaseproof:build', 'Build, test, review, close the phase.'],
] as const;
</script>

<template>
  <section class="pp-section" aria-labelledby="start-title">
    <div class="pp-wrap">
      <h2 id="start-title">Start your first phase.</h2>
      <p class="pp-lead">You need Node.js 20 or later, and git.</p>
      <div class="columns">
        <div>
          <div v-for="{ tool, commands } in INSTALLS" :key="tool" class="install">
            <h3>{{ tool }}</h3>
            <div class="box">
              <CommandBlock :commands="commands" />
              <CopyButton :text="shellText(commands)" :label="`the ${tool} install commands`" />
            </div>
          </div>
          <p class="pp-muted note">~/.local/bin has to be on your PATH, and npm test stands for your own test command. No Claude? <a :href="withBase('/guide/other-tools')">The Codex guide</a> shows how to name another reviewer.</p>
          <p class="pp-muted note">Keep the clone: the hook runs from it. Then open Codex, trust the project, and trust its hooks with /hooks. Until you do, nothing is refused.</p>
        </div>
        <div>
          <h3>Your first phase, in Claude Code</h3>
          <ol>
            <li v-for="[command, does] in STEPS" :key="command">
              <code>{{ command }}</code>
              <p class="pp-muted">{{ does }}</p>
            </li>
          </ol>
        </div>
      </div>
      <p class="links">
        <ArrowLink href="/guide/start-a-project">Start a new project</ArrowLink>
        <ArrowLink href="/guide/adopt-an-existing-project">Add it to a project you have</ArrowLink>
        <ArrowLink href="/guide/other-tools">The same phase in Codex</ArrowLink>
      </p>
    </div>
  </section>
</template>

<style scoped>
.columns {
  display: grid;
  grid-template-columns: 596fr 588fr;
  gap: 64px;
  margin-top: 36px;
}

.columns > div {
  min-width: 0;
}

h3 {
  font-family: var(--vp-font-family-base);
  font-size: 18px !important;
  line-height: 24px !important;
}

/* The button sits beside the tool's name on a wide screen and inside the box on a phone. */
.install {
  position: relative;
}

.install + .install {
  margin-top: 32px;
}

.install h3 {
  margin-bottom: 11px !important;
  line-height: 44px !important;
}

.install :deep(.pp-copy) {
  --pp-copy-width: 88px;
  position: absolute;
  top: 0;
  right: 0;
}

.box {
  padding: 16px 19px;
  border: 1px solid var(--pp-line);
  border-radius: 12px;
  background: var(--pp-card);
}

.note {
  margin-top: 12px !important;
}

.note a {
  padding: 12px 0;
  text-decoration: underline;
}

.note + .note {
  margin-top: 26px !important;
}

ol {
  counter-reset: step;
  margin-top: 26px !important;
}

li {
  position: relative;
  counter-increment: step;
  padding-left: 44px;
}

li + li {
  margin-top: 26px;
}

li::before {
  content: counter(step);
  position: absolute;
  top: 0;
  left: 0;
  color: var(--pp-accent);
  font-family: 'Fraunces', Georgia, serif;
  font-size: 26px;
  font-weight: 600;
  line-height: 30px;
}

li:nth-child(3)::before {
  color: var(--pp-warn);
}

li code {
  display: block;
  font-family: var(--vp-font-family-mono);
  font-size: 18px;
  font-weight: 600;
  line-height: 26px;
  overflow-wrap: anywhere;
}

li p {
  margin-top: 4px;
}

.links {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 42px;
  margin: 36px 0 -10px !important;
}

@media (max-width: 899px) {
  .columns {
    grid-template-columns: minmax(0, 1fr);
    gap: 28px;
    max-width: 640px;
  }

  .links {
    flex-direction: column;
    align-items: flex-start;
    gap: 18px;
  }
}

@media (max-width: 639px) {
  .columns {
    margin-top: 26px;
  }

  .note,
  li p {
    font-size: 16px;
    line-height: 1.5;
  }

  .note + .note {
    margin-top: 24px !important;
  }

  li {
    padding-left: 34px;
  }

  li + li {
    margin-top: 27px;
  }

  li p {
    margin-top: 1px;
  }

  .links {
    margin: 28px 0 0 !important;
  }

  li code {
    font-size: 16px;
  }

  .install + .install {
    margin-top: 28px;
  }

  .install h3 {
    line-height: 24px !important;
    margin-bottom: 12px !important;
  }

  .box {
    padding: 16px 15px;
  }

  .install :deep(.pp-copy) {
    --pp-copy-width: 100%;
    --pp-copy-height: 48px;
    position: static;
    margin-top: 14px;
  }
}
</style>
