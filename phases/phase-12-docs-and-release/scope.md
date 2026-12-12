# Phase 12 - docs, images and the 1.0 release

**Goal:** Someone who lands on the repo understands in one screen what phaseproof now is (a gate for any coding agent, with proof you can watch), can set it up for their tool from the README alone, and 1.0.0 is released.

**Done when:** A script follows the README's own commands in a clean folder and reaches a refused write, an approval and an allowed write in under 10 minutes, once for each tool the hosts table marks "tested live" (Claude Code, and the Codex CLI if phase 03 shipped at that level); a fresh install from GitHub reports version 1.0.0; every command and skill the README names exists, checked by a test; and the sample proof report linked from the first screen opens offline.

## Who this is for

The reader who decides in 30 seconds whether to install. And the existing user who needs to know what changed and whether upgrading breaks an approved phase.

## In scope

| Item | Notes |
|---|---|
| README rewrite | First screen keeps the refused write and the approval, and adds the proof report. The long "what the gate does and does not stop" section moves to `docs/` so the README can be read in one sitting |
| Guide pages | `docs/guide/`, one page per job: start a project, adopt an existing one, choose models and reviewers, use another tool, simulate a system, read a proof report, what the gate cannot stop. Each opens with the reader's goal and shows real output |
| Reference pages | `docs/reference/`: every command, every key in `config.json`, every line phaseproof reads from scope.md, the scenario format, the hosts table. Each format carries a stability mark |
| Images, in Pencil | New header, the phase flow with the proof step, a roles picture that shows other AIs as reviewers, a simulation picture (sealed network, mocks, the door), and a screenshot of a real proof report. Light and dark. Listed in `screens.md` |
| Sample proof report | One real report from `examples/orders`, committed under `docs/sample-proof/`, linked from the README so a reader can open it |
| Upgrade notes | What an 0.9 user sees: nothing changes until they add roles, allow a provider, or write `**Proof:**`. Stated at the top of the changelog |
| Version and release | 1.0.0 in `plugin.json` and `package.json`, CHANGELOG, tag, GitHub release |
| Install without npm | The README's install for other tools uses the package runner pointed at the GitHub repo, or a clone. It does not depend on an npm publish |
| npm, prepared | A dry run of the package saved for the owner, and the one command to publish. Not published in this phase |
| Launch kit | Drafts for X, LinkedIn, Show HN and Reddit, the listing updates, and the swimlane image redrawn with the proof step. In `_launch/`. The owner posts them after phase 14, when the link in them opens the finished site |
| Directory listing | The new description and the changed data answers, ready for the owner to paste |

## Out of scope

- A docs website. Phases 13 and 14 build it from the Markdown this phase writes.
- A video walkthrough. The sample report has video in it; a promo is separate work.
- New commands or behaviour. Anything found while writing docs goes into `WORKLIST.md`. The only code in this phase is tests and the walkthrough script.

## If an earlier phase stopped at its line

`phases/README.md` names two points where the plan may shrink. This phase's "Done when" is written to hold either way.

- If Codex shipped at "built from the docs", the walkthrough runs on Claude Code only, and the README says Codex is untested.
- If the line in phase 08 fired, phases 09 and 10 did not run and phase 11 delivered a report built from runs a person started by hand. The sample report is that report, and the README's proof section describes that and nothing more.

**Removes tests:** none

**Locked tests:** tests/readme.test.mjs, tests/docs.test.mjs

**Gate runs:** node --test tests/readme.test.mjs tests/docs.test.mjs

**Budget:** 400 lines of code, 45 files

## Decisions

- The README leads with what a person sees, in this order: a refused write, the approval, the proof report. Internals come after, and the full list of limits lives on its own page, linked from the first screen. The current README is accurate but 28 KB long, and most of it is that list.
- Docs follow the owner's rule for every project: a senior developer explaining to a colleague. Short paragraphs, a few code names per paragraph at most, commands in blocks, real trimmed output after each one, tables for flags and keys.
- The honest sentence stays on the first screen: it is a guardrail against drift, not a security boundary.
- What 1.0 promises to keep stable, and what it marks as still able to change, is decided in `docs/decisions/0008-what-1-0-promises.md`.
- Publishing to npm, posting, and submitting to directories are the owner's actions. This phase prepares each one and stops.
