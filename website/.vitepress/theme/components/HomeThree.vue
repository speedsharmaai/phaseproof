<script setup lang="ts">
import hosts from '../hosts.json';
import ArrowLink from './ArrowLink.vue';
import PpIcon from './PpIcon.vue';

const ROLES = [
  ['Reads', 'Claude Haiku'],
  ['Builds', 'Claude Sonnet'],
  ['Reviews', 'Claude Opus'],
] as const;

const CHIPS = [...hosts['tested live'].map((name) => ({ name, live: true })), ...hosts['built from the docs'].map((name) => ({ name, live: false }))];
</script>

<template>
  <section class="pp-section" aria-labelledby="three-title">
    <div class="pp-wrap">
      <h2 id="three-title">Any model. Any tool. Proof you can watch.</h2>
      <ul class="cards">
        <li>
          <dl class="card roles">
            <div v-for="[job, model] in ROLES" :key="job">
              <dt>{{ job }}</dt>
              <dd>{{ model }}</dd>
            </div>
          </dl>
          <h3>Any model</h3>
          <p class="pp-muted">One model reads, one builds, a stronger one reviews. Change any of them, or add a reviewer from another company.</p>
          <ArrowLink href="/guide/models-and-reviewers">Choose your models</ArrowLink>
        </li>
        <li>
          <ul class="card chips" aria-label="Tools the write gate installs into">
            <li v-for="chip in CHIPS" :key="chip.name" :class="{ live: chip.live }">{{ chip.name }}</li>
          </ul>
          <h3>Any tool</h3>
          <p class="pp-muted">Start in Claude Code or Codex. The write gate also installs into Copilot, Gemini and Antigravity, where you type the commands in a terminal.</p>
          <ArrowLink href="/guide/other-tools">Set up another tool</ArrowLink>
        </li>
        <li>
          <dl class="card cases" aria-label="An example comparison">
            <div>
              <dt>Order paid</dt>
              <dd>same</dd>
            </div>
            <div class="changed">
              <dt>Order total</dt>
              <dd>10.01<span role="img" aria-label="became"><PpIcon name="arrow" :size="16" /></span>10.02</dd>
            </div>
            <div>
              <dt>Sent twice</dt>
              <dd>same</dd>
            </div>
          </dl>
          <h3>Proof you can watch</h3>
          <p class="pp-muted">Your app runs in Docker, old code beside new. Every case is compared, and anything the plan did not list fails.</p>
          <ArrowLink href="/guide/simulate-a-system">See how it runs</ArrowLink>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 44px;
  margin: 40px 0 -10px !important;
}

.cards > li {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}

.card {
  box-sizing: border-box;
  align-self: stretch;
  min-height: 220px;
  margin: 0 0 18px !important;
  padding: 22px 23px !important;
  border: 1px solid var(--pp-line);
  border-radius: 16px;
  background: var(--pp-card);
}

/* The three links line up whatever the texts above them need. */
.cards > li > a {
  margin-top: auto;
}

h3 {
  margin-bottom: 16px !important;
}

.cards p {
  margin-bottom: 8px;
}

dt,
dd {
  margin: 0;
}

.roles div {
  display: flex;
  justify-content: space-between;
  align-items: center;
  height: 57px;
}

.roles div + div {
  border-top: 1px solid var(--pp-line);
}

.roles dt {
  font-family: 'Fraunces', Georgia, serif;
  font-size: 22px;
  font-weight: 600;
}

.roles div:last-child dt {
  color: var(--pp-accent);
}

.roles dd {
  font-size: 17px;
}

.chips {
  padding-top: 32px !important;
  padding-right: max(18px, 100% - 297px) !important;
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
  gap: 9px;
}

.chips li {
  padding: 0 14px;
  border: 1px solid var(--pp-line);
  border-radius: 8px;
  background: var(--pp-paper);
  font-size: 16px;
  font-weight: 500;
  line-height: 43px;
}

.chips li.live {
  border-color: var(--pp-accent);
  background: var(--pp-accent-soft);
  color: var(--pp-accent);
}

.cases div {
  display: flex;
  justify-content: space-between;
  align-items: center;
  box-sizing: border-box;
  height: 52px;
  padding: 0 15px;
  font-size: 16px;
}

.cases dt,
.cases dd {
  color: var(--pp-muted);
}

.cases dd span {
  margin: 0 8px;
}

.cases dd {
  display: flex;
  align-items: center;
  white-space: nowrap;
}

.cases dd {
  font-family: var(--vp-font-family-mono);
  font-size: 14px;
}

.cases .changed {
  height: 70px;
  border: 2px solid var(--pp-warn);
  border-radius: 10px;
  background: var(--pp-warn-soft);
}

.cases .changed dt {
  color: var(--pp-ink);
  font-size: 19px;
  font-weight: 600;
}

.cases .changed dd {
  color: var(--pp-warn);
  font-size: 19px;
  font-weight: 600;
}

@media (min-width: 1380px) {
  .cases dd span {
    margin: 0 20px;
  }
}

@media (min-width: 1200px) and (max-width: 1299px) {
  .cases .changed :is(dt, dd) {
    font-size: 17px;
  }
}

@media (max-width: 1199px) {
  .cards {
    grid-template-columns: minmax(0, 1fr);
    gap: 48px;
    max-width: 640px;
    margin-top: 28px !important;
  }

  .card {
    min-height: 0;
  }
}

@media (max-width: 639px) {
  .card {
    display: flex;
    flex-direction: column;
    justify-content: center;
    height: auto;
    min-height: 220px;
    padding: 0 18px !important;
  }

  .chips {
    flex-direction: row;
    justify-content: flex-start;
    align-content: center;
    padding-right: max(12px, 100% - 297px) !important;
  }

  .cards > li > a {
    margin-bottom: -10px;
  }

  .cards p {
    margin-bottom: 6px;
  }

  h3 {
    margin-bottom: 18px !important;
  }

  .cases div {
    height: 48px;
    padding: 0 14px;
  }

  .cases dd {
    font-size: 15px;
  }

  .cases .changed {
    height: auto;
    min-height: 68px;
  }

  .cases .changed :is(dt, dd) {
    font-size: 17px;
  }
}
</style>
