# phaseproof

![phaseproof: make the AI build in phases. Code stays locked until you approve the phase.](.github/assets/header-light.png#gh-light-mode-only)
![phaseproof: make the AI build in phases. Code stays locked until you approve the phase.](.github/assets/header-dark.png#gh-dark-mode-only)

**Claude Code can't write your code until you approve the plan.** Not a prompt asking it nicely: a hook refuses the write.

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

Only you can approve. "Just write the code" in chat does not count: the approve skill is owner-only, and the hook refuses it from Bash. After approval, Sonnet builds, Opus reviews the diff against the plan, and the gate re-runs your tests itself before the phase can close.

```
/plugin marketplace add speedsharmaai/phaseproof
/plugin install phaseproof@phaseproof
```

Then, in your project:

```
/phaseproof:kickoff a habit tracker for runners    (or run it in an existing repo to adopt it)
/phaseproof:phase 01 sign-in                       scope and tasks, checked by a reviewer
/phaseproof:approve 01                             you sign off; Claude cannot
/phaseproof:build                                  build, code review, gate
```

Small change? `/phaseproof:quick` skips the planning ceremony and keeps one review and the gate. Something odd? `/phaseproof:doctor`.

[![ci](https://github.com/speedsharmaai/phaseproof/actions/workflows/ci.yml/badge.svg)](https://github.com/speedsharmaai/phaseproof/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-1F5A44)](LICENSE)
[![version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fspeedsharmaai%2Fphaseproof%2Fmain%2F.claude-plugin%2Fplugin.json&query=%24.version&label=version&color=1F5A44)](CHANGELOG.md)
![dependencies: 0](https://img.shields.io/badge/dependencies-0-1F5A44)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/speedsharmaai/phaseproof/badge)](https://scorecard.dev/viewer/?uri=github.com/speedsharmaai/phaseproof)

Plain Node, no dependencies, and the plugin's own code makes no network request unless you allow an outside reviewer yourself, and then only to that reviewer ([privacy](PRIVACY.md)). It installs nothing and bundles no Docker client and no browser. The one thing that runs other programs is `phaseproof sim`: when you or the agent run it, it runs `docker` commands on your machine, which pull images, build images and start containers, and `sim run --ref base` creates and removes a temporary `git worktree`. The hooks never modify or delete your files; when something looks wrong they stop and tell you. See the [changelog](CHANGELOG.md) for what's new.

## Why

Coding agents fail in the same few ways: they start writing code before anyone agreed what to build, they skip tests, they mark work done because it compiles, and they review their own work and like it.

phaseproof is the process I ran by hand across a dozen shipped projects, packed into one plugin:

1. **Docs before code.** Each phase gets a `scope.md` with a measurable "Done when" and a `tasks.md` where every section ends in a **Check:** you can run.
2. **A different model reviews.** Sonnet builds, Opus reviews. The reviewer sees the spec and the diff, not the builder's reasoning, and must answer `VERDICT: PASS | FAIL` with `file:line` evidence.
3. **You approve.** Code stays closed until the docs pass review and you run `/phaseproof:approve`.
4. **Checks are re-run, not trusted.** The gate script runs your test and typecheck commands itself before it closes a phase, refuses if the commands you approved were changed, and refuses if code changed after the code review was saved.
5. **Tests can be locked.** Acceptance tests written with the plan and listed under **Locked tests:** are approved with it. After that the builder has to make them pass instead of editing them.
6. **Ship with proof.** New build on a spare port, health check, swap, keyword check on the live URL, rollback written down.
7. **Lessons come back when they matter.** A lesson that says which files it is about is put in front of Claude when it edits those files. The code reviewer is asked to rule on each one: a fact it calls broken refuses the gate, and one it skips is a gate warning. While a phase is being built, every new session and every `/compact` brings back the open blockers, the failing check and the next open task.

## How a phase flows

![Eight steps per phase: plan, doc review, design, owner approval, build, code review, gate, ship. Reviews run on Opus and loop back on FAIL, at most twice.](.github/assets/flow-light.png#gh-light-mode-only)
![Eight steps per phase: plan, doc review, design, owner approval, build, code review, gate, ship. Reviews run on Opus and loop back on FAIL, at most twice.](.github/assets/flow-dark.png#gh-dark-mode-only)

## What you see

![Claude Code output: a Write to src/auth/otp.ts is refused because phase 01 is not approved; after /phaseproof:approve 01 code is open.](.github/assets/terminal-light.png#gh-light-mode-only)
![Claude Code output: a Write to src/auth/otp.ts is refused because phase 01 is not approved; after /phaseproof:approve 01 code is open.](.github/assets/terminal-dark.png#gh-dark-mode-only)

## Commands

| Command | What it does |
|---|---|
| `/phaseproof:kickoff [idea]` | README with the one number and rules, phase list, first ADR, gate turned on |
| `/phaseproof:phase NN name` | Writes the phase's scope and tasks, doc-reviewer checks them |
| `/phaseproof:quick what` | Small change, light process: one-screen scope, you approve with `--quick`, one code review, gate |
| `/phaseproof:design NN` | Designs and exports the phase's screens, design-reviewer checks the exports |
| `/phaseproof:approve NN [--quick]` | Owner sign-off. `--quick` skips the docs review for a small change. Claude cannot run it for you |
| `/phaseproof:allow <provider>` | Owner decision to let a reviewer from another AI see the phase (see Outside reviewers). Claude cannot run it for you |
| `/phaseproof:build` | Builder, checks, proof report when the phase requires it, code-reviewer, gate, progress notes |
| `/phaseproof:proof` | Runs the phase's scenarios before and after, and writes the report a manual tester opens (see The proof report) |
| `/phaseproof:ship [env]` | Dry run, spare-port boot, deploy on your go, live check, rollback |
| `phaseproof hosts` | Every tool phaseproof knows, how far each is supported and what to watch for |
| `/phaseproof:stack` | Maps what an existing project talks to (databases, caches, queues, realtime, outside APIs, its own services), each with the `file:line` that proves it, and writes `docs/stack.md` |
| `/phaseproof:status` | Where the phase stands and the one next step |
| `/phaseproof:doctor` | Checks Node, git, config, checks, phase folder, locked tests and approval, and says what to fix |
| `/phaseproof:report` | What the reviews and gates caught, phase by phase: review rounds, failed reviews, blockers, gate warnings |

What the other script commands do, and what the stack scanner reads, is in [Commands](https://github.com/speedsharmaai/phaseproof/blob/main/docs/reference/commands.md).

## The simulation

This section moved to [Simulate a system](https://github.com/speedsharmaai/phaseproof/blob/main/docs/guide/simulate-a-system.md).

### Scenarios, and the image from before against the image after

This section moved to [Simulate a system](https://github.com/speedsharmaai/phaseproof/blob/main/docs/guide/simulate-a-system.md).

### The proof report

This section moved to [Read a proof report](https://github.com/speedsharmaai/phaseproof/blob/main/docs/guide/read-a-proof-report.md).

## Model routing

This section moved to [Models and reviewers](https://github.com/speedsharmaai/phaseproof/blob/main/docs/guide/models-and-reviewers.md).

### Changing a model: the `roles` section

This section moved to [Models and reviewers](https://github.com/speedsharmaai/phaseproof/blob/main/docs/guide/models-and-reviewers.md).

## Outside reviewers

This section moved to [Models and reviewers](https://github.com/speedsharmaai/phaseproof/blob/main/docs/guide/models-and-reviewers.md).

## Other tools

This section moved to [Other tools](https://github.com/speedsharmaai/phaseproof/blob/main/docs/guide/other-tools.md).

## What the gate does and does not stop

This section moved to [What the gate cannot stop](https://github.com/speedsharmaai/phaseproof/blob/main/docs/guide/what-the-gate-cannot-stop.md). It is a guardrail against drift, not a security boundary.

### Facts bound to files

This section moved to [Facts bound to files](https://github.com/speedsharmaai/phaseproof/blob/main/docs/reference/bound-facts.md).

## What it writes in your project

This section moved to [Files](https://github.com/speedsharmaai/phaseproof/blob/main/docs/reference/files.md).

## What it runs and sends

This section moved to [What it runs and sends](https://github.com/speedsharmaai/phaseproof/blob/main/docs/reference/what-it-runs-and-sends.md).

## Examples

`examples/` holds two small demo systems, an orders service and a chat page, for trying phaseproof on something real. They are demos, not part of the plugin, and `examples/README.md` says how to start them. `examples/orders/sim/` is the simulation for the orders service, built with `phaseproof sim init` and committed so you can read it and run `phaseproof sim up` on a copy. `examples/chat/sim/` is the chat page's: a realtime scenario and a browser scenario that leaves a video and four named screenshots (`planted/moved-button.patch` moves the send button, and `sim compare` flags `composer` and nothing else).

## Requirements

- Claude Code with plugin support, and Node.js 20 or later on `PATH` (the hook and the gate script are plain Node, no dependencies)
- Access to the models the agents use. On a plan without Opus, run `phaseproof roles preset lean`.

## Privacy

No server, no telemetry, nothing collected; with an outside reviewer you allowed, the phase docs and diff go to it. See [PRIVACY.md](PRIVACY.md).

## Status

v0.19.0. The gate script, the hooks and their tests are done. The skills and agents are new and will change as they get used on real projects. Issues and PRs are welcome.

## Related projects

- [obra/superpowers](https://github.com/obra/superpowers): a broad skills library for Claude Code
- [github/spec-kit](https://github.com/github/spec-kit): spec-driven development toolkit
- [dsnger/dev-workflow-kit](https://github.com/dsnger/dev-workflow-kit): spec-driven workflow with cross-model review gates

## License

MIT
