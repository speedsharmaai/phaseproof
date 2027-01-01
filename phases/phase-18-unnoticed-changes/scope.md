# Phase 18 - unnoticed changes

**Goal:** One command says which parts of a change no test would miss. It undoes each part in a temporary copy, runs the tests again, and lists the parts where they still pass, so a reviewer reads those first.

**Done when:** In a JavaScript or TypeScript repository that has never heard of phaseproof, `npx github:speedsharmaai/phaseproof unnoticed` lists each change the tests still pass without, by file and line, and leaves the repository as it was; with Node's test runner, plain Node scripts, Vitest or Jest, a change whose undoing only breaks an import or the syntax is reported as inconclusive and never as noticed; and in a project whose config names a test command for it, the gate warns about each unnoticed change, or that the check was not run on this code, and still closes the phase.

## Who this is for

Someone whose coding agent just said "done, all tests pass", and who wants to know what that is worth before reading 400 lines.

Also someone who has not decided on phaseproof yet. Today they meet a plan, a review and an approval before they see any result. This is the first command that gives one on their own code with no setup.

## Why

The gate asks whether the tests pass. Whether they would fail if the code were wrong is left to the code reviewer, as one line in its instructions. That breaks rule 3 of these phases: the script proves, the agent does not report.

It also happens here. A review in phase 15 planted 71 bugs in phaseproof's own source, and 21 that change what phaseproof does went unnoticed.

## The line

Section 1 tries the idea with a rough script on 20 real commits before anything else is built. It goes on only if all three hold:

1. At least 3 of the 10 commits that carry a coding agent's name have an unnoticed change worth a reviewer's question. For each one the builder writes down the wrong behaviour that would ship if the change were lost. The owner reads that list and decides which count, not the builder.
2. At most 30% of the parts tried are inconclusive.
3. The median commit takes at most 5 minutes.

The work waits for the owner's answer either way. If one fails, it stops, the numbers go into `progress.md`, and the owner decides. With the owner's next approval the locked tests come off the list, and `tests/unnoticed.test.ts` is then deleted, because `npm test` runs every file in `tests/`.

## In scope

| Item | Notes |
|---|---|
| `phaseproof unnoticed [base]` | Works with or without `.phaseproof/`. Covers commits since the base and uncommitted and untracked files |
| The base | Chosen as `phaseproof affected` does it in phase 17: the one given; else the approval's base in an approved phase; else the commit where the branch left the default branch; else `HEAD`; and a refusal in a repository without commits. With nothing changed since, it says so, suggests `HEAD~1` and exits 0 |
| `--test "<cmd>"` | The command to run. Without it: the one in the config, else `npm test` when `package.json` has a test script, else it refuses and asks for one. When the `npm test` script names a linter, a formatter or a type checker, one line says that those can make a change look noticed, and suggests `--test` |
| `--setup "<cmd>"` | Run once in the copy, for projects that need an install or a build there, workspaces among them |
| `--minutes <n>` | Time limit, 10 by default, counted from the start. The two first runs always finish; after that, whatever the limit cuts off is listed as not tried, and the exit code is still 0 |
| A copy, never the project | Parts are undone in a temporary folder that is removed afterwards, also after Ctrl-C. Its `node_modules` is a real folder with a link for each package, so that a runner's cache lands in the copy |
| Before anything is undone | The tests run twice on the unchanged copy. If they fail, or pass only once, it refuses |
| Each changed file, broken on purpose | If the tests still pass, they never read that file. It is not loaded, and its parts are not tried |
| All at once | The files that are loaded are put back together, with the changed tests kept. If the tests still pass, their parts are unnoticed without being tried one by one, and the first line says so. It says "No test notices any of this change" only when every changed file is loaded. When some are not, it says "No test notices the changes in the files the tests read" and gives their number. When no changed file is loaded, this is not run and neither line is printed |
| A part | A block of changed lines, split where a new function or method starts and ends. Each new function is a part of its own, and so is each run of lines between them: imports, constants, the head of a class. A new function is emptied instead of removed, because removing it only breaks whatever imports it. Emptied means a body with nothing in it; an arrow function without braces returns `undefined`. A renamed file is tried at its new path |
| A hang | Each run gets three times as long as the slower of the two first runs, and at least 5 seconds. A part that does not finish is inconclusive, and says so |
| Files | `.js`, `.mjs`, `.cjs`, `.jsx`, `.ts`, `.mts`, `.cts` and `.tsx` |
| Skipped parts | Comments and formatting, and types in `.ts`, `.mts` and `.cts` where Node can strip them (22.13 and newer). In `.tsx`, and on an older Node, a change of types is listed as unnoticed, and one line says why. Test files, docs, lockfiles and files git marks as `linguist-generated` are not parts. Deleted files are not tried either: one line gives their number |
| Five results | See the next table |
| The config keys `unnoticed.test` and `unnoticed.setup` | `test` turns the check on for a project's phases. Both are signed with the approval. A config without them keeps the hash it has, so old approvals stay valid |
| The record | In a tracked project: `.phaseproof/runs/phase-NN-unnoticed.json`, with the base, the commands, every part with its result, and the fingerprint of the code it saw. Only a run on the approval's base with the signed commands writes it; any other run prints its result and leaves the record alone. Listed in `docs/reference/files.md` under the records that may still change in 1.x. Outside a tracked project nothing is written |
| The gate | Warns about each unnoticed or not loaded change, gives the number that were inconclusive and not tried, and says when the check was not run or saw older code. It never blocks on them, and says nothing in a project without the key |
| The build skill and the code reviewer | The skill runs the command before the review. The reviewer gets the list and says for each entry: needs a test, or why not |
| Docs | The README's first screen, a guide page, the command and config references, the limits, PRIVACY.md, the changelog |
| Release 1.2.0 | A new command and a new optional key, both additions under ADR 0008 |

| Result | What happened with the part undone |
|---|---|
| noticed | A test failed |
| unnoticed | The tests still pass |
| not loaded | The tests pass even with the whole file broken on purpose, so they never read it |
| inconclusive | The code could not load, start or compile: a syntax error, a missing import or export, a compiler or bundler error, or a name the undone part declares. Or the tests did not finish |
| not tried | The time limit came first |

## Out of scope

- Blocking the gate. A clean refactor is unnoticed too, and rightly so. Blocking would teach people to write tests that only restate the code. Look at it again when there are records from real phases.
- Writing the missing tests. The builder can, from the list.
- Languages other than JavaScript and TypeScript. Changed files in others are counted in one line, "not looked at".
- Inventing bugs (mutation testing). Stryker does that, finds more, and takes longer.
- Publishing to npm. `npx` with the GitHub address works today: 21 seconds the first time and 6 after that, measured on 2027-01-01. An npm release needs an account and a release process, which is the owner's decision.
- Running parts side by side, a JSON output, and a GitHub Action.

**Touches:** src/, tooling/, scripts/, bin/, agents/, skills/, tests/, website/, README.md, PRIVACY.md, CHANGELOG.md, package.json, .claude-plugin/

**Used by:**
- src/phase/io/config-hash.ts
- src/phase/io/records.ts
- src/closing/io/approve.ts
- src/closing/io/checks.ts
- src/closing/io/gate.ts
- src/closing/io/warnings.ts
- src/closing/gate-words.ts
- src/install/io/doctor-phase.ts
- src/affected/io/base.ts
- tests/docs.test.ts (wants every config key and command documented, which this phase does)
- tests/old-records.test.ts (reads configs and approvals of older versions, which have neither new key)

**Removes tests:** none

**Proof:** none

**Changes behaviour:** none

**Locked tests:** tests/unnoticed.test.ts

**Gate runs:**
- node tooling/build.ts --tests
- node --test .build/tests/unnoticed.test.mjs

**Budget:** 5,200 lines, 65 files (as phaseproof counts them: about 1,150 of source, 1,700 of tests and recordings, and the source again in each of the two built files that hold every command)

## Decisions

- **Build it, although it exists.** [revertest](https://github.com/duke-labs4343/revertest) does this well for Python and reads JavaScript, TypeScript, Go and Rust by layout. It needs Python, its test writing is tied to Grok, and by its own README a broken import counts as noticed with runners other than pytest, unittest, `go test` and `cargo test`. phaseproof ships without dependencies, and the gate needs a record tied to the code. The idea is theirs as much as ours, so the README links to it.
- **A wrong "noticed" is the worst answer.** It says a test guards something when none does. In revertest's first run on one Go project, 15 of 18 "noticed" parts had only broken the build. So when the output shows that the code could not load, the part is inconclusive. That reading is tested for Node, Vitest and Jest, for the TypeScript compiler, and for esbuild, which builds phaseproof's own tests. When any step of the test command is none of these, one line names that step and says that a broken import may count as noticed. For `npm test` the steps are those of the script in `package.json`. A `node` step is one it can read when it has `--test` or runs a test file; any other script, such as `node tools/build.js`, is named.
- **"Not loaded" also covers our own blind spot.** If the tests read a built file, or a workspace link leads back to the original project, undoing a part in the copy has no effect. Breaking the file on purpose shows that, and it must never come out as "unnoticed". That is why it runs before everything else.
- **The gate reads a record and does not run the check.** A full run takes minutes. phaseproof's own suite takes 154 seconds, so 20 parts would take 50 minutes. The docs tell people to name a quick test command.
- **A limit, not a promise.** "Noticed" means some test failed. It does not mean the test is good or the change is right. The output says so in one line, and says that a refactor shows up as unnoticed.
- **Earlier tests change in four named places.** A new command and a new guide page cannot pass tests that list every command and every page. So the recorded help text and the golden cases of `tests/shipped.test.mjs` get the new command, the list of guides in `tests/docs.test.ts` gets the new page, and the number of pages in `website/tests/docs-pages.test.mjs` goes from 16 to 17. Adding an empty guide page to a copy of the repository on 2027-01-01 broke those last two tests and no other test of the docs or the website. Nothing else they expect changes. Rule 2 in `phases/README.md` gets this exception with this plan, so approving the phase approves it.
- **Reach before features.** `phases/README.md` says phaseproof's problem is that too few people try it. That is why the command has to work without setup, and why it goes on the README's first screen. If it only worked inside a phase, this would be one more feature.
