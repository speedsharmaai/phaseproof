# Phase 12 - docs, images and the 1.0 release

**Goal:** Someone who lands on the repo understands in one screen what phaseproof now is (a gate for any coding agent, with proof you can watch), can set it up for their tool from the README alone, and 1.0.0 is released.

**Done when:** A script follows the README's own commands in a clean folder and reaches a refused write, an approval and an allowed write in under 10 minutes, once in Claude Code and once in the Codex CLI, the two tools the hosts table marks "tested live" (the owner-only steps are run by the script's path, because a script is not a person at a terminal); a fresh install from GitHub reports version 1.0.0; every command and skill the README names exists, checked by a test; and the sample proof report linked from the first screen can be downloaded, unzipped and opened offline.

## Who this is for

The reader who decides in 30 seconds whether to install. And the existing user who needs to know what changed and whether upgrading breaks an approved phase.

## In scope

| Item | Notes |
|---|---|
| README rewrite | First screen keeps the refused write and the approval, and adds the proof report. The long "what the gate does and does not stop" section moves to `docs/` so the README can be read in one sitting |
| Guide pages | `docs/guide/`, one page per job: start a project, adopt an existing one, choose models and reviewers, use another tool, simulate a system, read a proof report, what the gate cannot stop. File names: `start-a-project`, `adopt-an-existing-project`, `models-and-reviewers`, `other-tools`, `simulate-a-system`, `read-a-proof-report`, `what-the-gate-cannot-stop`. Each opens with the reader's goal and shows real output |
| Reference pages | `docs/reference/`, eight pages: `commands`; `config` (every key in `config.json`); `scope-lines` (every line phaseproof reads from scope.md and tasks.md); `scenarios` (scenario files and `sim.json`); `files` (what it writes in a project: the committed records, and the proof report's folder); `hosts`; `bound-facts`; `what-it-runs-and-sends`. Each format carries the stability mark that decision 0008 gives it |
| Images, in Pencil | New header, the phase flow with the proof step, a roles picture that shows other AIs as reviewers, a simulation picture (sealed network, mocks, the door), and a screenshot of a real proof report. Light and dark. Listed in `screens.md` |
| Sample proof reports | Two real reports: `docs/sample-proof/orders/` (13 cases, no screens, because that system has none) and `docs/sample-proof/chat/` (2 cases, with screenshots and video). GitHub shows a committed HTML file as source, so each also has a zip next to it, and the README links to the zips with "download, unzip, open". Phase 13 serves the folders as pages |
| Upgrade notes | What an 0.9 user sees, at the top of the changelog: approvals stay valid and a phase runs the same way; roles, other AIs, other tools and proof stay off until they turn them on. Then what does change in every tracked project: the shell commands refused since 0.10 and 0.12 (any that name `.phaseproof/state.json` or `roles-applied.jsonl`, and owner-only actions typed by the short name or through a package runner), each taken from the changelog and tried before it is written |
| Tests that read the README | Six test files check that a fact is written in `README.md`: `roles`, `stack`, `sim-browser`, `sim-drift`, `sim-release` and `hosts-more`. When the paragraph with that fact moves to a page under `docs/`, the test reads that page instead. The pattern it looks for stays as it is. Checks that a doc does *not* say something, or that every skill named in the docs exists (`sim-drift`, `owner-only`), read the new pages as well as the README, or they would pass by looking at nothing |
| Version and release | 1.0.0 in `plugin.json` and `package.json`, CHANGELOG, tag, GitHub release. The tests that pin 0.19.0 or count changelog entries from the top (`sim-release`, `sim-drift`) move with it |
| Package details | `package.json` gets a `repository` field. A link from a file that ships in the package (a script, a skill, a template, the README) to a page under `docs/` is a full GitHub address, because `docs/` is not in the package |
| Install without npm | `install <host>` runs from a clone, because it writes the path it ran from into the tool's hook, and a package runner's folder can be cleared at any time, which would turn the gate off. The package runner pointed at the GitHub repo is for one-off commands such as `hosts`. Neither depends on an npm publish |
| npm, prepared | A dry run of the package saved for the owner, and the one command to publish. Not published in this phase |
| Launch kit | Drafts for X, LinkedIn, Show HN and Reddit, the listing updates, and the swimlane image redrawn with the proof step. In `_launch/`. The owner posts them after phase 14, when the link in them opens the finished site |
| Directory listing | The new description and the changed data answers, ready for the owner to paste |

## Out of scope

- A docs website. Phases 13 and 14 build it from the Markdown this phase writes.
- A video walkthrough. The sample report has video in it; a promo is separate work.
- New commands or behaviour. Anything found while writing docs goes into the phase's `progress.md`. The code in this phase is tests, the walkthrough script, and one kind of change in `scripts/`: a list the reference pages are checked against may be exported, or given a name and used from there, with nothing it does changed.

**Removes tests:** none

**Locked tests:** tests/readme.test.mjs, tests/docs.test.mjs

**Gate runs:** node --test tests/readme.test.mjs tests/docs.test.mjs

**Budget:** 1,400 lines of code, 60 files

## Decisions

- The README leads with what a person sees, in this order: a refused write, the approval, the proof report. Internals come after, and the full list of limits lives on its own page, linked from the first screen. The README at 0.19 is accurate but 84 KB long, and most of it is limits and formats.
- Docs follow the owner's rule for every project: a senior developer explaining to a colleague. Short paragraphs, a few code names per paragraph at most, commands in blocks, real trimmed output after each one, tables for flags and keys.
- The honest sentence stays on the first screen: it is a guardrail against drift, not a security boundary.
- What 1.0 promises to keep stable, and what it marks as still able to change, is decided in `docs/decisions/0008-what-1-0-promises.md`, which becomes Accepted in this release.
- The budget went from 400 lines to 1,400 at the start of the phase. Two test files, a walkthrough that drives two real tools, and the moved assertions do not fit in 400. Images count as files, and there are at least 14.
- The long README sections move word for word in a commit of their own, with every test green, before anything is reworded. A lost limit is the likeliest mistake in this phase, and this makes it visible in the diff.
- An empty Claude Code config folder is not signed in, so one session cannot be both a clean install and a working one. The walkthrough installs into an empty folder to prove the install commands, then runs the session with the owner's sign-in, project settings only, and the plugin loaded from that install.
- GitHub serves the old version until the release. The walkthrough therefore runs twice: before the merge with the install source replaced by the branch, and after the release with the README's commands untouched.
- Publishing to npm, posting, and submitting to directories are the owner's actions. This phase prepares each one and stops.
