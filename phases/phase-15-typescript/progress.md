# Phase 15 progress

## Section 2: one doorway for the tests

- `tests/internals/` mirrors `scripts/`: one file per module, with named re-exports of what the tests use. A test that needs one more name adds it there.
- `tests/internals/paths.mjs` answers where the source is and which file starts a helper program.
- `tests/doorway.test.mjs` fails when a test reaches into the source again. It reads quoted relative paths, so a path put together with `join`, or an import of `new URL(...)`, gets past it. When the source moves, `SOURCE_ROOT` in `paths.mjs` moves with it; if it is forgotten, the guard fails.
- 56 files imported from `scripts/`, not the 50 in the plan, which was counted before phases 12 to 14.
- A fourth test reads the source: the `sim.json` keys test in `tests/docs.test.mjs`. The plan does not list it; it asks the doorway for the folder too.

For section 3, from the review:

- `sim-faults` (the test near line 382) and `owner-only` (near line 89) pass on an existing folder with nothing to read. When the source moves, make sure they read it.
- `tests/run.mjs` and three programs in `tests/e2e/` are started with plain `node` and load source through the doorway. That stops working once the source is TypeScript.

## Section 3: the build

The source is in `src/` (`cli/`, `entries/`, `hosts/`, `lib/`, `kernel/io/`, `phase/io/`), still JavaScript apart from the new files. `node tooling/build.ts` writes `scripts/` and `bin/`. No logic changed.

Checked on GitHub and in a live Claude Code before the release: `npx github:speedsharmaai/phaseproof#<branch>` with an empty cache on Node 20 passes the gate and brings nothing else along; the plugin from a fresh clone refuses a write in a project that is not approved; CI fails when a built file is edited by hand; CodeQL reports a problem planted in `src/`.

Choices made, where the plan did not fit:

- **Coverage floor.** The floor in `tooling/coverage.json` is 97.52% lines and 90.65% branches, not 97.83 and 91.75. The line floor is the same code at the same commit (4e0560a), measured with c8, which counts differently from Node's own coverage. Node's can follow the maps of bundled files, but marks their import lines as not covered. Today's figures are 97.56 and 90.87, with a source file that no test loads counted as 0% (today `src/entries/stop.ts`, which costs 0.04 and 0.01). The branch floor started at 90.22 and was raised to just under today's figure; the margin was set from macOS, and the Linux check job at d794424 gave 97.62 and 90.88 by the old measure. A few lines of the difference from the old line figure are closing braces that the maps do not reach, so five tests were added for answers nothing had tested.
- **Coverage and the shipped files.** Many tests start `scripts/*.mjs`, so `coverage.ts` rebuilds them for the run with source maps and with unused code kept, then as committed again. Without the unused code, c8 counts the lines left out as covered. If it is killed in between, `node tooling/build.ts` puts them right. It skips the three tests that measure a time.
- **No start file for `prepare-example.mjs`.** The programs under `tests/` ask `tests/is-main.mjs` and load nothing from `src/`, so they start under plain Node as before, Node 20 included. `compare-timing.mjs` needs one function from the source and takes it from `.build/`, so build before running it.
- **The source still loads under plain Node 22.18 and later,** because the old files import the new `.ts` files with their extension. The website build depends on that through `src/lib/hosts.mjs`.
- **Owner actions are as before.** `scripts/phaseproof.mjs` still runs `approve` and `allow` without a terminal, as 1.0.3 does: the plugin's skills run it that way, and the hook is what stops the agent. The terminal rule is the short command's.
- **Sizes.** `scripts/` and `bin/` were 71 files, 593 KB, and are 8 files, 1.2 MB: each file carries what it needs, and `bin/` and `scripts/phaseproof.mjs` hold the whole command line each. The hook's median start went from 49 ms to 44 ms (60 alternating runs each, on a loaded machine).

Noticed and left alone:

- `tests/proof-hardening.test.mjs` line 295 writes the key `outcome` twice. The test build hides that one warning.
- On Node 20.9, 8 tests fail before and after this section (13 before; the other 5 used `import.meta.dirname`, which the test build now fills in). On 20.19 all pass.
- Node's own coverage, run on the bundles, marks whole import blocks as not covered.

## Section 4: `kernel/` and `phase/`

Four stacked branches, to merge in this order, because together they pass the 1,000 line limit: `refactor/kernel-and-phase` (kernel and the graph check), `refactor/phase`, `refactor/providers`, `refactor/roles`. No logic changed.

- `src/kernel/` holds what takes values (hashing, JSON, paths, markdown, redaction); `src/kernel/io/` holds files, links, git, stdin and finding a program. `src/phase/` holds the records, scope, hashes, hosts, providers and roles, with reading and writing under `io/`.
- The first Check box is still open. `tokens` is not there, because nothing needs it before section 5. There is no wrapper for the clock or the environment: the `io/` files read `process.env` and `new Date()` themselves.
- `node tooling/check-graph.ts` runs in CI. A folder's public files are `index.ts` and `io/index.ts`, and only a file in `io/` or an entry may import from `io/`. `lib/` counts as above every converted folder.
- `src/lib/hosts.mjs` now imports nothing, because the website build loads it with plain Node. The rest of `src/` no longer loads without a build: the new files import each other without extensions.
- `lib/project.mjs`, `roles.mjs` and `providers.mjs` are now lists of re-exports. The list of JavaScript folders in the lint config is as long as before, since `lib/` empties over sections 4 to 9.
- 0.4 and 0.9 had no roles or providers, so their records only show that such a project still has neither.
- `scripts/hook.mjs` grew from 69,843 to 81,092 bytes (minified: 42,916 to 46,474), so most of it is layout and longer names. The other 3.5 KB was not broken down. Its median start on a write was 55 and 61 ms before, 56 and 57 ms after (two rounds of 30 alternating runs on a loaded machine, taken before the review fixes). That does not settle section 5's 5 ms limit against section 1's quiet-machine 50 to 53 ms.

Found by the review, and fixed:

- The first conversion walked a path with recursion. A path of some thousands of parts, written in `scope.md`, ran the hook out of stack and the write went through. `foldersAbove` now lists the folders, and `tests/deep-paths.test.ts` runs the built hook on it.
- `.js` and `.mts` files in `src/` were neither linted nor checked for imports. The graph check now refuses them.
- A running total has no other shape under the rules than a list: the redactor keeps one entry for each stretch it hid.

Noticed and left alone:

- A provider in the config whose `kind` is the name of a built in object property (`"toString"`, `"constructor"`) crashes the check with a TypeError instead of being reported as a problem (`src/phase/providers/validate.ts`, `fieldFindings`).
- `canonicalJson` recurses on JSON it did not write, as 1.0.3 did. It overflows past about 2,500 levels.

## Section 5: `gate/` and `hosts/`

Five stacked branches, to merge in this order: `refactor/gate`, `refactor/gate-drift`, `refactor/shell-reader`, `refactor/shell-report`, `refactor/hosts`. No logic changed.

- `src/gate/` decides and returns data (`refusal.ts`). The words are in `src/hosts/wording.ts`, `closed-words.ts` and `report-words.ts`. Reading files and git is under `gate/io/`.
- Some sentences for people are still in `gate/`: the warnings of a review's drift (`review-drift.ts`, `io/review-drift.ts`), why the tests could not be checked (`io/tampering.ts`), why a test cannot be locked (`io/locks.ts`), why a review was not recorded (`io/review-records.ts`), and the two "git took longer" lines (`io/fingerprint.ts`). Each is handed to a command or a check that is still JavaScript, so it moves when that code is converted.
- The shell reader is `src/gate/shell/`: one regular expression cuts a command into lexemes, and small functions walk them. `tests/fixtures/gate/commands.json` holds 276 commands with the verdict 1.0.3 gave each on all five tools.
- The hook's promise is `allowWhenBroken` and `silentWhenBroken` in `src/hosts/promise.ts`.
- `cli/hook.mjs`, `post.mjs`, `stop.mjs` and `session.mjs` stay JavaScript until section 9.
- `initSim` answers the gate's reason as data. `simInit` beside it words it, until section 7 moves that to the command.
- Old and new were compared on 31,662 commands, 20,910 writes, 158,310 verdicts, 83,000 hook messages and 96 shell commands run for real in a project. The one difference was a file path inside a stack trace. The review then found one the comparisons had missed, because none of them damaged a stored record: a snapshot with a bad entry silenced the after-command report. It is fixed, and 150 damaged records now give the answers 1.0.3 gave.
- `scripts/hook.mjs` grew from 81,129 to 92,805 bytes. Its median start was 66 and 62 ms on a write and 146 and 169 ms on a shell command, against 83 and 74 ms and 152 and 186 ms for 1.0.3 run turn by turn (two rounds of 30, load average above 20). No quiet machine was to be had.

Noticed and left alone, all as in 1.0.3:

- A lone backslash at the end of an unfinished double quote adds the word `undefined` to the command.
- A `<<<` with nothing after it marks the next word, even one in a later command.
- An approval whose `base` is not text or a list makes recording a review throw. The post hook then says nothing and skips the history and last-edit records that follow.

## Section 6: `stack/` and `reviews/`

Two pull requests: `stack/`, then `reviews/`. On 2026-12-24 the owner lifted the limit of 1,000 new lines for each pull request in `scope.md`, from this section to the end of the phase, because the queue for macOS machines made each one take up to an hour. The commits stay small, and every section is still reviewed whole. The second pull request also carries two small speed fixes, to the pom and pyproject readers. No logic changed.

- `src/stack/` has the readers under `readers/`, what each file holds under `sources/`, the joined map under `join/` and the walk under `io/`. The YAML reader works on rows and flow pieces.
- `src/reviews/` has verdicts, rulings, facts, history, the report, the brief and the outside reviewers. Asking over HTTP and running a program are under `reviews/io/`.
- Old and new were compared: the stack map on the fixture projects, the examples, this repository and 3,000 made-up projects; verdicts, facts and records on generated input; and the command line on 37 scripted review runs, down to the requests sent and what a reviewer's program was given. No difference.
- The scan never reads a file over 1 MB, so a 2 MB file costs what it did. Just under 1 MB, the one still over twice as slow in a scan is `pom.xml`: about 15 ms before and 45 ms now. Given to a reader directly, a single line of 2 MB of YAML or Gradle brackets is 4 to 5 times slower; the scan blanks lines that long.
- YAML nested thousands of levels deep used to run the reader out of stack. It is now read.

Noticed and left alone, as in 1.0.3:

- A manifest in a folder whose name is one character is never counted as the owner of the files under it, because its name is no longer than `.`.
- A `facts.json` that holds a single value instead of an object makes confirming a fact crash with a TypeError.

## Section 7: `sim/`

Stacked branches, to merge in this order: `refactor/sim`, `refactor/sim-manifest`, `refactor/sim-seal`, `refactor/sim-run`, `refactor/sim-mocks`, `refactor/sim-init`, `refactor/sim-scenarios`, `refactor/sim-faults`, `refactor/sim-compare`. A few fixes to lower parts are commits on top of them, so rebuild `scripts/` and `bin/` rather than merging those files.

- `src/sim/` has `environment/`, `scenarios/`, `compare/` and `browser/`; what touches Docker or the disk is under `sim/io/`. Finding a project's secrets is there now, and `proof/redact.mjs` passes it on.
- The code in `sim/` is handed its Docker client and its stopper. The last holder of one shared stopper and client, `lib/sim/bound.mjs`, went in section 9.
- Old and new were compared on generated and damaged input, on the exact docker arguments, and on the order of calls when a run is interrupted, fails or throws. The conversion had made a docker call that could not run look like an unreadable journal; fixed.
- The recorder that compares interrupted runs has to run one case per process: a replaced `process.exit` leaves the old module's handlers behind for the next case.
- A nesting limit of 1,000 takes the place of running out of stack, and `[}` in the YAML of a mock's spec, which never ended, is now refused.
- A long line of quotes in an env file is read in about 4 times the time it took, still in proportion to its length.
- When Docker's answer to an inspect is damaged, the run stops with "docker did not answer with a list" instead of a TypeError or going on with it. Where the damage is inside a container's details, the seal check says "not sealed" instead of crashing.
- `sim init` with a damaged stack scan no longer leaves an empty mappings folder behind when it stops.
- A crash on a damaged file or record can carry another TypeError message.
- Review fixes: a `sort` noise rule, a capture given as `null`, a request without a method and a build context that is not text act as in 1.0.4 again.
- The lint rules now refuse `Object.assign` on anything but a new object. The one setter left, `setField`, is for state that clean-up has to see and totals carried between calls.
- The command code is still much longer than 1.0.4's: formatting, types, imports and the split into small files. The `run-*` files were not merged back, and the `TypeError` checks stay because they narrow types or keep 1.0.4's failures.

## Section 8: `proof/` and `closing/`

One pull request, `refactor/closing`: first `proof/`, then `closing/`.

- `src/proof/` reads the run in `io/`, chooses what to show, redacts, draws the page under `page/` and writes it in `io/` again. The page is written through one tagged template that escapes everything put into it, and only that template can make its text type.
- Old and new were compared on the reports of a recorded run of each example, byte for byte, and on damaged run records. No difference in what is written or refused. The message of a crash on a damaged record can be worded differently.
- `src/closing/` has the rules of `approve`, `gate` and `check`. The command line hands it the host check, the signing of a proof and the output, which live above it.
- `approve` and `gate` were compared on 1,500 made-up projects, one in five with a write made to fail: exit, words, files left and the order of writes. The only difference is the wording of a crash on a damaged approval.
- The review planted 41 bugs. Four at the gate went unnoticed: three second looks at something that changed after the approval or during the checks, and a reviewer whose provider is not text; `tests/gate-again.test.ts` covers them now.
- A step description or a seen value nested more than 1,000 deep is now refused with the message running out of stack gave, as in section 7.

## Section 9: `install/`, `cli/` and the entry files

One branch, `refactor/cli`, on top of section 8. No `.mjs` or `.js` file is left in `src/`.

- `src/install/` has the installer and `doctor`, which is now two lists of checks with one shape. The table of tools is `install/hosts.ts`, and the website reads it from there.
- `src/cli/` has one file per command under `io/commands/`, and `main` is a table from name to command. A command returns what to print and an exit code; a long run is given a function for its progress. Only the entry files print. The one exception is the line the stopper writes when a run is interrupted.
- The Docker client and the stopper are made by the entry file and handed on. `src/lib/` is gone, with every doorway. The tests keep their old calls through `tests/internals/`.
- `src/package.json` says the source has no side effects, so the bundler leaves out of a hook what it does not use. Against section 8 the hooks are 600 to 3,900 bytes smaller and `scripts/phaseproof.mjs` is 13 KB larger.
- `tooling/check-graph.ts` still lists `cli` and `lib` as JavaScript folders, because its tests build such a graph.
- Old and new were compared on 4,410 command lines, 2,077 installs, uninstalls and doctor runs over good and damaged settings files, 1,218 hook sessions on the five tools and 450 runs of the short command without a terminal, with the order of every write. The differences are the wording of a few crashes: two on damaged records, and `sim drift` without a manifest, which sections 7 and 8 already print with its cause. One more is worded differently: `uninstall` with a damaged `before` in `hosts.json` says "not a text".
- Start-up of the four hooks, 101 runs each turn by turn with 1.0.4: medians within 1 ms.
- Three interrupted runs of `examples/orders` left no container, network or volume, and `sim compare` found all 13 scenarios unchanged, as 1.0.4 did.
- `sim up --online` and `sim run --online` without a readable manifest print the cause of the crash too, as `sim drift` does.
- The review sent it back for two calls that hid a value of unknown type from the compiler, one of them on the line that puts a person's settings file back. Both are checked now.
- The review planted 71 bugs, and 21 that change what phaseproof does went unnoticed, most of them in `uninstall` and `doctor`. `tests/uninstall.test.ts`, `tests/doctor.test.ts` and `tests/entries.test.ts` cover them now, with one more test on the owner's terminal and one on interrupting the short command. All 21 were planted again and noticed.

## Section 10: the tests

- The first pull request only renames: 118 files under `tests/` end in `.ts`, with their import lines and the few places that name a test file. The number of tests is the same.
- Four files keep `.mjs`: the locked golden test, and `run.mjs`, `is-main.mjs` and `e2e/prepare-example.mjs`, which are started from their source on Node 20 too, where Node cannot read TypeScript.
- `tooling/planted-bugs.ts` breaks a copy of the source in twelve places and runs the tests nearest to each. The first run noticed 11: no test hid a field named as secret in `sim.json` when its case differs. `tests/sim-mocks.test.ts` has that test now, and all 12 are noticed. CI runs it on Mondays and by hand.
- `tests/internals/` and the test that guarded it are gone. A test imports the file it tests or a folder's `index.ts`, and a fake Docker is handed over as a value (`tests/bench.ts`). Three tests went with the guard; no other test was dropped.
- The three end-to-end scripts (`e2e/codex.ts`, `e2e/readme-walkthrough.ts`, `e2e/compare-timing.ts`) are started from their source, so they need a Node that reads TypeScript.
- Files named after a version are named after what they test.
- There is no `let` left in the tests. Most waits now look for the thing they wait for, with an upper limit (`waitFor` in `tests/helpers.ts`). Still fixed: the waits before and between signals in `sim-faults.test.ts`, where nothing tells the test that a signal was handled; the waits that show something did not happen; and the simulated slow replies.
- Types are done: the 143 TypeScript files under `tests/` pass the strict compiler and the linter, with no type assertion. Parsed JSON is read through a guard (`tests/guards.ts`) or a reader from `src/kernel/`. Lint reads the file list from `tooling/tsconfig.json`.
- Stryker was not tried: nothing was downloaded and no time was spent on it, so that box stays open. The planted bugs do the job either way.
- After these steps: 1,878 tests, 1,873 pass and 5 are skipped; the golden test passes; 12 of 12 planted bugs noticed; coverage 98.82% of lines and 94.2% of branches.

The review compared every assertion before and after, 5,887 and 5,943 of them, and planted 20 bugs in both. 17 were noticed by the same tests on both sides. The other three went unnoticed before as well, and need a test one day:

- a fault aimed at the first of two containers of one service (`src/sim/io/scenarios/fault-docker.ts`)
- a simulation that is no longer sealed after a reconnect (the same file)
- a report that calls a run sealed although a browser step ran on the host (`src/proof/choose.ts`)

## Section 11: finish

- `tests/code-rules.test.ts` reads `docs/code-rules.md`. For each rule marked "Lint" it hands the linter code that breaks the rule, and the linter has to refuse it by the rule meant for it. It does not look the other way: a lint rule that the document leaves out is not noticed.
- The steps in CONTRIBUTING.md were followed in a fresh clone.
- A project approved with 1.0.3 was taken to 1.0.5 by Claude Code's own plugin update. The approval was not touched, the locked test stayed closed, and `gate` passed.
- The numbers from the start of the phase are measured again in `docs/learnings.md`.
- Left for later, because they are not new: `approve` accepts a config that cannot be read, so the gate then runs without the checks in it (`doctor` says FAIL). `status` says approved for an approval whose list of outside reviewers is damaged, which `gate` refuses.
- Three alerts about `glob` and `minimatch` in `tooling/` stay open. They come in through the coverage tool and the linter, are never shipped, and only read patterns we write.

## Old bugs, fixed before the release

A pull request of its own, `fix/damaged-input`, because the sections above change no behaviour. Everything in it was in 1.0.4 too. The list is in the pull request, and `tests/damaged-input.test.ts` has a test for each.

Fixed from the notes above: the word `undefined` after a lone backslash, a folder with a one-letter name, and a `facts.json` that holds a single value.

Found by the reviews of that pull request and fixed there too:

- Patterns that start over from every space, bracket or `@` of a long line. Every pattern in `src/` was timed on 40,000 repeated characters, and those the hook can reach take one pass now.
- There will always be some input that takes too long, so judging a call has a limit of seven seconds, and a call that reaches it is refused. `node:vm` ends the work; it adds less than a millisecond to a hook.
- Only a plain file is opened. A pipe put where `config.json` was made every later hook wait for ever.
- An approval that is there and cannot be read closes the code, stops `gate`, and is named by `status` and `doctor`. A merge conflict in it was enough to pass the gate. The tests named in the scope stay locked meanwhile, and approving again says what is no longer compared.
- A `scope.md` of 250 MB ran the hook out of memory, which no time limit catches. A planning document over 10 MB and a locked test over 16 MB are not read: code closes, and `approve` refuses them.
- Telling whether code is open has a limit of three seconds where a command is only recorded. A command that ran while that took too long is recorded too.

Left as they are:

- A locked test over 16 MB that was approved with 1.0.4 closes the code, and the message says that it changed. `approve` and `doctor` give the real reason.
- Where telling whether code is open takes more than three seconds, the report of a shell command says that code was closed, also when it was open. A write is refused there anyway.
- The same kind of pattern in `src/stack/readers/` and `src/sim/scenarios/spec.ts`, which cut a comment off a line. Only commands read those files, and a command has no time limit.
- A `<<<` with nothing after it still marks a later word. The effect is that the command is read more strictly, so it does no harm.
- An uninstall stopped half way by a full disk leaves what it had not reached. Running it again finishes the job.
- A Codex patch that names thousands of files takes about 40% longer than in 1.0.3. At that size both are far from an ordinary patch.
- `sim drift` reads the files named in its run records without checking the names. It prints nothing of a file whose hash does not match.
