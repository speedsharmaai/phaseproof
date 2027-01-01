# phaseproof

![phaseproof: the AI builds in phases, code stays locked until you approve, and you get proof.](.github/assets/header-light.png#gh-light-mode-only)
![phaseproof: the AI builds in phases, code stays locked until you approve, and you get proof.](.github/assets/header-dark.png#gh-dark-mode-only)

**Your coding agent can't write code until you approve the plan.** Not a prompt asking it nicely: a hook refuses the write. [Read the docs](https://speedsharmaai.github.io/phaseproof/).

```
> Add OTP sign-in                                   (abridged session)

  Write(src/auth/otp.ts)
  ⎿  phaseproof: phase 01 is not approved, so code stays closed. Finish and
     review the phase docs, then the owner runs /phaseproof:approve 01.

  Writing phases/phase-01-sign-in/scope.md and tasks.md instead.
  Sending them to the doc reviewer (Opus)... VERDICT: PASS

> /phaseproof:approve 01
  phase 01 approved. Code is open for this phase. The gate will run: npm test.

  Write(src/auth/otp.ts)
  ⎿  Wrote 48 lines
```

**When the work is done, you get a report you can open.** phaseproof can run your whole system in Docker with the internet cut off, play the same steps on the old code and the new, and write one page: what was tried and what changed, with screenshots and video.

![A proof report: PASSED, 2 of 2 test cases, one case open with its steps, its video and what changed.](.github/assets/report-light.png#gh-light-mode-only)
![A proof report: PASSED, 2 of 2 test cases, one case open with its steps, its video and what changed.](.github/assets/report-dark.png#gh-dark-mode-only)

Two real ones: [a chat page](https://github.com/speedsharmaai/phaseproof/raw/main/docs/sample-proof/chat.zip) with screenshots and video, and [an orders service](https://github.com/speedsharmaai/phaseproof/raw/main/docs/sample-proof/orders.zip) with 13 cases, some with a database or a payment provider down. Unzip and open `index.html`.

**See what a change can break, before any setup.** The code that breaks is often in a file nobody touched, so it is not in the diff. In any git repository:

```
$ npx github:speedsharmaai/phaseproof affected
Files you did not change that use names from what changed since commit 8e5517e59967, the last one shared with the default branch:
- src/vendors/alpha.js:1  body, messages, saveMessage, store, text
- src/messages/mark-as-read.js:1  store, uuid, messageId
- src/admin/export.js:1  text, messageId
- src/messages/store.js:2  saveMessage, messageId
- package.json:7  uuid
- src/admin/audit.js:1  messageId
- src/messages/broken-links.js:1  messageId
These are leads, found by name: open each one and check that it still works. A file that depends on the change in another way is not here.
```

This is from a small example: a new vendor makes version 5 ids, and `mark-as-read.js`, which nobody touched, only accepts version 4. In eight public repositories, one changed file of a commit was hidden and looked for with the rest: it was among the first ten in 609 of 927 tries. [How it works, and what it misses](https://github.com/speedsharmaai/phaseproof/blob/main/docs/reference/commands.md#the-affected-command).

It is a guardrail against drift, not a security boundary. An agent set on getting around it can. [What the gate cannot stop](https://github.com/speedsharmaai/phaseproof/blob/main/docs/guide/what-the-gate-cannot-stop.md) is the full list.

[![ci](https://github.com/speedsharmaai/phaseproof/actions/workflows/ci.yml/badge.svg)](https://github.com/speedsharmaai/phaseproof/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-1F5A44)](LICENSE)
[![version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fspeedsharmaai%2Fphaseproof%2Fmain%2F.claude-plugin%2Fplugin.json&query=%24.version&label=version&color=1F5A44)](CHANGELOG.md)
![dependencies: 0](https://img.shields.io/badge/dependencies-0-1F5A44)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/speedsharmaai/phaseproof/badge)](https://scorecard.dev/viewer/?uri=github.com/speedsharmaai/phaseproof)

## Install

### Requirements

Node.js 20 or later.

**Claude Code**

```
/plugin marketplace add speedsharmaai/phaseproof
```

```
/plugin install phaseproof@phaseproof
```

Then, in your project:

```
/phaseproof:kickoff a habit tracker for runners    (or run it in an existing repo)
/phaseproof:phase 01                               its scope and tasks, checked by a reviewer
/phaseproof:design 01                              only if the phase has screens
/phaseproof:approve 01                             you sign off; Claude cannot
/phaseproof:build                                  build, code review, gate
```

A small change doesn't need all that: `/phaseproof:quick` keeps one review and the gate. If it looks wrong, run `/phaseproof:doctor`. On a plan without Opus, ask Claude after kickoff to run phaseproof's `roles preset lean`.

**Codex CLI**, from a clone. `~/.local/bin` has to be on your PATH. Use your own test command for `npm test`:

```
git clone https://github.com/speedsharmaai/phaseproof ~/phaseproof
mkdir -p ~/.local/bin
ln -s ~/phaseproof/bin/phaseproof.mjs ~/.local/bin/phaseproof
cd your-project && phaseproof init --check "npm test" && phaseproof install codex
phaseproof allow claude
```

Keep the clone: the hook points at it. Then open Codex in the project and trust it and its hooks with `/hooks`. Until you do, nothing is refused.

New here? Read [Start a project](https://github.com/speedsharmaai/phaseproof/blob/main/docs/guide/start-a-project.md) or [Adopt an existing one](https://github.com/speedsharmaai/phaseproof/blob/main/docs/guide/adopt-an-existing-project.md).

## Why

Coding agents fail in the same few ways. They start before anyone agreed what to build. They skip tests, or edit the test until it passes. They call work done because it compiles. They review their own work and like it. And nobody sees what a change did to the running system until it is live.

phaseproof is the process I ran by hand across a dozen shipped projects:

1. **Docs before code.** Each phase says what will be true when it is done, and how to check it.
2. **A different model reviews.** Sonnet builds and Opus reviews. The reviewer sees the plan and the diff, not the builder's reasoning, and answers PASS or FAIL with the file and line. You can add a second reviewer from another company.
3. **You approve.** "Just write the code" in chat does not count. The agent cannot approve for you.
4. **The script checks, the agent does not report.** The gate runs your tests itself, and refuses if the code changed after the review.
5. **Tests can be locked.** The builder has to make them pass, not edit them.
6. **The plan can say which files.** An edit outside them is refused, and the reviewer opens the files that depend on the change.
7. **Lessons come back.** Write down which files a lesson is about, and it is shown again when those files are edited.

## How a phase flows

![Nine steps: plan, doc review, design if there are screens, your approval, build, proof if asked for, code review, gate, ship.](.github/assets/flow-light.png#gh-light-mode-only)
![Nine steps: plan, doc review, design if there are screens, your approval, build, proof if asked for, code review, gate, ship.](.github/assets/flow-dark.png#gh-dark-mode-only)

## Commands

| In Claude Code | What it does |
|---|---|
| `/phaseproof:kickoff` | Starts a project, or adopts an existing one, and turns the gate on |
| `/phaseproof:phase` | Writes a phase's scope and tasks, and has them reviewed |
| `/phaseproof:quick` | A small change: one screen of scope, one review, the gate |
| `/phaseproof:design` | Designs the phase's screens and has them reviewed |
| `/phaseproof:approve` | You sign off. Only you can |
| `/phaseproof:build` | Builds, tests, reviews and closes the phase |
| `/phaseproof:stack` | Lists what an existing project talks to, with the line that proves each |
| `/phaseproof:simulate` | Sets up the sealed Docker run and its scenarios |
| `/phaseproof:proof` | Runs the old code and the new, and writes the report |
| `/phaseproof:ship` | Dry run, health check, deploy on your word, live check, rollback |
| `/phaseproof:status` | Where the phase stands and the one next step |
| `/phaseproof:doctor` | Checks the setup and says what to fix |
| `/phaseproof:report` | What the reviews and gates caught, phase by phase |
| `/phaseproof:allow` | You let a reviewer from another AI see the phase |
| `/phaseproof:install` and `/phaseproof:uninstall` | You put the gate into another tool, or take it out |

[Every command and option](https://github.com/speedsharmaai/phaseproof/blob/main/docs/reference/commands.md).

## The simulation

![A sealed box with the app, its database, its queue and a mocked payment API inside. The internet is outside, cut off.](.github/assets/simulation-light.png#gh-light-mode-only)
![A sealed box with the app, its database, its queue and a mocked payment API inside. The internet is outside, cut off.](.github/assets/simulation-dark.png#gh-dark-mode-only)

It needs Docker, and it is off until you ask for it. phaseproof starts your real services from your own compose file, replaces outside APIs with mocks, and can take a database down on purpose. [Simulate a system](https://github.com/speedsharmaai/phaseproof/blob/main/docs/guide/simulate-a-system.md).

### Scenarios, and the image from before against the image after

![The same scenarios on the old code and the new. One value is marked changed.](.github/assets/before-after-light.png#gh-light-mode-only)
![The same scenarios on the old code and the new. One value is marked changed.](.github/assets/before-after-dark.png#gh-dark-mode-only)

A scenario is a small JSON file. In a phase that asks for proof, a change you didn't plan for keeps the phase open. [The format](https://github.com/speedsharmaai/phaseproof/blob/main/docs/reference/scenarios.md).

### The proof report

Add `**Proof:** required` to a phase and it cannot close without a sealed run that passed on the code as it stands. [Read a proof report](https://github.com/speedsharmaai/phaseproof/blob/main/docs/guide/read-a-proof-report.md).

## Model routing

![Haiku reads, Sonnet builds, Opus reviews, and a second reviewer can come from another company.](.github/assets/roles-light.png#gh-light-mode-only)
![Haiku reads, Sonnet builds, Opus reviews, and a second reviewer can come from another company.](.github/assets/roles-dark.png#gh-dark-mode-only)

### Changing a model: the `roles` section

Each job has a model and an effort in `.phaseproof/config.json`, and you approve them with the phase. [Models and reviewers](https://github.com/speedsharmaai/phaseproof/blob/main/docs/guide/models-and-reviewers.md).

## Outside reviewers

Codex, a local model through Ollama, or any API in the OpenAI format can review too. Nothing is sent until you allow that reviewer; after that, it gets the phase's docs and the diff. [How to add one](https://github.com/speedsharmaai/phaseproof/blob/main/docs/guide/models-and-reviewers.md).

## Other tools

![The tools phaseproof runs in: tested live, built from the docs, and advisory.](.github/assets/hosts-light.png#gh-light-mode-only)
![The tools phaseproof runs in: tested live, built from the docs, and advisory.](.github/assets/hosts-dark.png#gh-dark-mode-only)

"Built from the docs" means nobody has run it in that tool yet. If you do, [tell us what happened](https://github.com/speedsharmaai/phaseproof/issues). [What works in each tool](https://github.com/speedsharmaai/phaseproof/blob/main/docs/guide/other-tools.md).

## What the gate does and does not stop

It stops file writes before they happen, and reports a shell write after it. [The full list of what it misses](https://github.com/speedsharmaai/phaseproof/blob/main/docs/guide/what-the-gate-cannot-stop.md).

### Facts bound to files

A lesson that names its files is shown when they are edited. [How to write one](https://github.com/speedsharmaai/phaseproof/blob/main/docs/reference/bound-facts.md).

## What it writes in your project

A `.phaseproof/` folder, your phase docs, and `sim/` if you simulate. [Every file](https://github.com/speedsharmaai/phaseproof/blob/main/docs/reference/files.md).

## What it runs and sends

Plain Node, no dependencies, no telemetry. It runs git and the checks you list, and runs `docker` when you simulate. It makes no network request of its own unless you allow an outside reviewer; Docker pulls the images your files name. [The details](https://github.com/speedsharmaai/phaseproof/blob/main/docs/reference/what-it-runs-and-sends.md).

## Privacy

No server, no account, no telemetry: [PRIVACY.md](PRIVACY.md).

## Examples

[A chat page and an orders service](https://github.com/speedsharmaai/phaseproof/tree/main/examples), each with its simulation.

## Status

What 1.x keeps stable, and what may still change, is [written down](https://github.com/speedsharmaai/phaseproof/blob/main/docs/decisions/0008-what-1-0-promises.md). Upgrading from 0.9? Start with the [changelog](CHANGELOG.md).

## Related projects

[superpowers](https://github.com/obra/superpowers), a broad skills library; [spec-kit](https://github.com/github/spec-kit), spec-driven development; [dev-workflow-kit](https://github.com/dsnger/dev-workflow-kit), cross-model review gates.

## License

MIT
