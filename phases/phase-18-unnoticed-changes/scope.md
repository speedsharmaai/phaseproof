# Phase 18 - unnoticed changes

**Goal:** One command says which parts of a change no test would miss. It undoes each part in a temporary copy, runs the tests again, and lists the parts where they still pass, so a reviewer reads those first.

**Done when:** In a JavaScript or TypeScript repository that has never heard of phaseproof, `npx github:speedsharmaai/phaseproof unnoticed` lists each change the tests still pass without, by file and line, and leaves the repository as it was; with Node's test runner, plain Node scripts, Vitest or Jest, a change whose undoing only breaks the syntax, or an import of something exported in one of the ways listed under "What counts as an export", is reported as inconclusive and never as noticed; and in a project whose config names a test command for it, the gate warns about each unnoticed change, or that the check was not run on this code, and still closes the phase.

## Who this is for

Someone whose coding agent just said "done, all tests pass", and who wants to know what that is worth before reading 400 lines.

Also someone who has not decided on phaseproof yet. The full flow starts with a plan, a review and an approval, and only then shows a result. `phaseproof affected` from phase 17 gives leads on their own code with no setup. This command gives something they can check at once: a changed line, and a test run that passes without it.

## Why

The gate asks whether the tests pass. Whether they would fail if the code were wrong is left to the code reviewer, as one line in its instructions. That breaks rule 3 of these phases: the script proves, the agent does not report.

It also happens here. A review in phase 15 planted 71 bugs in phaseproof's own source, and 21 that change what phaseproof does went unnoticed.

## The line

Section 1 tries the idea with a rough script on 20 real commits before anything else is built. It goes on only if all three hold:

1. At least 3 of the 10 commits that carry a coding agent's name have an unnoticed change worth a reviewer's question. For each one the builder writes down the wrong behaviour that would ship if the change were lost. The owner reads that list and decides which count, not the builder.
2. At most 30% of the parts tried are inconclusive. A part that came out as noticed but only failed to load counts here as well.
3. The median commit takes at most 5 minutes.

The work waits for the owner's answer either way. If one fails, it stops, the numbers go into `progress.md`, and the owner decides. With the owner's next approval the locked tests come off the list, and `tests/unnoticed.test.ts` is then deleted, because `npm test` runs every file in `tests/`.

## In scope

| Item | Notes |
|---|---|
| `phaseproof unnoticed [base]` | Works with or without `.phaseproof/`. Covers commits since the base and uncommitted and untracked files |
| The base | Chosen as `phaseproof affected` does it in phase 17: the one given; else the approval's base in an approved phase; else the commit where the branch left the default branch; else `HEAD`. It refuses in a repository without commits, and when the approval's base is gone. With nothing changed since, it says so, suggests `HEAD~1` and exits 0 |
| `--test "<cmd>"` | The command to run. Without it: the one in the config, else `npm test` when `package.json` has a test script, else it refuses and asks for one. When the `npm test` script names a linter, a formatter or a type checker, one line says that those can make a change look noticed, and suggests `--test` |
| `--setup "<cmd>"` | Run once in the copy, for projects that need an install or a build there, workspaces among them. Nothing is linked into `node_modules` then, so the command has to install as well; the usage text and the refusal say so |
| `--minutes <n>` | Time limit, 10 by default, counted from the start. It does not cut off the two first runs, which have a limit of their own. After them, whatever it cuts off is listed as not tried, and the exit code is still 0. When it is over before any part was tried, the first line says so and suggests a quicker `--test` or more `--minutes` |
| Progress | On standard error: what it is doing now, such as `undoing part 4 of 12`. Standard output holds the result alone |
| Where it works | At the top of the project phaseproof tracks, or of the repository without one, as `affected` does. The copy holds the whole repository, and the commands run in the same folder of the copy |
| A copy, never the project | Parts are undone in a temporary folder that is removed afterwards, also after Ctrl-C. Each `node_modules` from the top of the repository down to the folder the commands run in is a real folder with a link for each package and for `.bin`, so that a runner's cache lands in the copy. Other files git ignores, such as `.env` or generated code, are not copied, and the copy is not a git repository |
| Before anything is undone | The tests run twice on the unchanged copy. If they fail, or pass only once, it refuses, says that they ran in a copy without git and without the files it ignores, and suggests `--setup`, or a `--test` that leaves out the tests that need git. Each of these two runs, and `--setup`, may take 10 minutes, as a check at the gate may. One that takes longer is stopped with everything it started, and the refusal says to name a quicker command with `--test`, or one that does not keep watching |
| Each changed file, broken on purpose | If the tests still pass, they never read that file. It is not loaded, and its parts are not tried |
| All at once | All parts of the files that are loaded are undone together, each the way it is undone alone, with the changed tests kept. A new file stays, with its functions emptied. If the tests still pass, their parts are unnoticed without being tried one by one, and the first line says so. It says "No test notices any of this change" only when every changed file is loaded. When some are not, it says "No test notices the changes in the files the tests read" and gives their number. When no changed file is loaded, this is not run and neither line is printed |
| A part | A block of changed lines. One that took lines out is one part and is put back whole. One that only added lines is split where a new function or method starts and ends. Each new function is then a part of its own, and so is each run of lines between them: imports, constants, the head of a class. A new function is emptied instead of removed, because removing it only breaks whatever imports it. Emptied means a body with nothing in it; an arrow function without braces returns `undefined`, and the constructor of a class that extends another holds `super(...arguments)` alone, which is what it does without one. A renamed file is tried at its new path |
| A hang | Each run gets three times as long as the slower of the two first runs, and at least 5 seconds. A part that does not finish is inconclusive, and says so |
| Files | `.js`, `.mjs`, `.cjs`, `.jsx`, `.ts`, `.mts`, `.cts` and `.tsx` |
| Skipped parts | Comments and formatting, and types in `.ts`, `.mts` and `.cts` where Node can strip them (22.13 and newer). In `.tsx`, and on an older Node, a change of types is listed as unnoticed, and one line says why. Test files, docs, lockfiles and files git marks as `linguist-generated` are not parts. Deleted files are not tried either: one line gives their number |
| Five results | See the next table |
| The config keys `unnoticed.test` and `unnoticed.setup` | `test` turns the check on for a project's phases. Both are signed with the approval. A config without them keeps the hash it has, so old approvals stay valid. `approve` prints both, as it prints the checks, so the owner sees what they sign. Each is one command as text: anything else is refused by `approve` and by the command, and `doctor` warns about it. When one changed after the approval, the message that closes code names them next to the checks, doc paths and roles |
| The record | In a tracked project: `.phaseproof/runs/phase-NN-unnoticed.json`, with the base, the commands, every part with its result, and the fingerprint of the code it saw. Only a run on the approval's base with the signed commands writes it; any other run prints its result and leaves the record alone. Listed in `docs/reference/files.md` under the records that may still change in 1.x. Outside a tracked project nothing is written |
| The gate | Warns about each unnoticed or not loaded change, gives the number that were inconclusive and not tried, and says when the check was not run or saw older code. It never blocks on them, and says nothing in a project without the key |
| The skills and the code reviewer | The build skill and the quick skill run the command before each review, also the one after a fix, when the config has the key. In the build skill the builder gets the list once before the first review, adds the tests that are plainly missing, and the command runs again. The reviewer gets the list and writes a section `## Unnoticed`, one line for each entry: `needs a test` or `fine`, and why. One that needs a test is a major and never a blocker, so the list cannot stop the gate through the review either. The script does not read this section |
| Docs | The README's first screen, a guide page, the command and config references, the limits, PRIVACY.md, the changelog |
| Release 1.2.0 | A new command and a new optional key, both additions under ADR 0008 |

| Result | What happened with the part undone |
|---|---|
| noticed | A test failed |
| unnoticed | The tests still pass |
| not loaded | The tests pass even with the whole file broken on purpose, so they never read it |
| inconclusive | The code could not load, start or compile: a syntax error, a missing import or export, or a compiler or bundler error. Or a name or an export is missing because only one part was undone: see "Names that go missing" and "Exports that go missing" below. Or the tests did not finish |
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
- src/phase/parsers.ts
- src/phase/io/config-hash.ts
- src/phase/io/records.ts
- src/gate/io/closed.ts
- src/gate/io/write.ts
- src/hosts/closed-words.ts
- src/reviews/io/run.ts
- src/closing/io/approve.ts
- src/closing/io/checks.ts
- src/closing/io/gate.ts
- src/closing/io/warnings.ts
- src/closing/gate-words.ts
- src/closing/approval-notes.ts
- src/closing/io/require.ts
- src/install/io/doctor-config.ts
- src/install/io/doctor-phase.ts
- src/cli/io/commands/init.ts (keeps keys it does not know when it writes the config)
- src/cli/io/commands/roles.ts (keeps keys it does not know when it writes the config)
- src/cli/io/commands/status.ts
- tests/config-binding.test.ts (signs configs without the new keys, whose hash stays the same)
- tests/docs.test.ts (wants every config key and command documented, which this phase does)
- tests/old-records.test.ts (reads configs and approvals of older versions, which have neither new key)

**Removes tests:** none

**Proof:** none

**Changes behaviour:** none

**Locked tests:** tests/unnoticed.test.ts

**Gate runs:**
- node tooling/build.ts --tests
- node --test .build/tests/unnoticed.test.mjs

**Budget:** 9,000 lines, 85 files (as phaseproof counts them: about 2,200 of source, 2,400 of tests and recordings, and the source again in each of the two built files that hold every command. The first guess for the source was 1,150. Phase 17 guessed 600 and needed 2,100, so this one is raised before the approval and not explained after it)

## Decisions

- **Build it, although it exists.** [revertest](https://github.com/duke-labs4343/revertest) does this well for Python and reads JavaScript, TypeScript, Go and Rust by layout. It needs Python, its test writing is tied to Grok, and by its own README a broken import counts as noticed with runners other than pytest, unittest, `go test` and `cargo test`. phaseproof ships without dependencies, and the gate needs a record tied to the code. The idea is theirs as much as ours, so the README links to it.
- **A wrong "noticed" is the worst answer.** It says a test guards something when none does. In revertest's first run on one Go project, 15 of 18 "noticed" parts had only broken the build. So when the output shows that the code could not load, the part is inconclusive. That reading is tested for Node, Vitest and Jest, for the TypeScript compiler, and for esbuild, which builds phaseproof's own tests. When any step of the test command is none of these, one line names that step and says that a broken import may count as noticed. For `npm test` the steps are those of the script in `package.json`. A `node` step is one it can read when it has `--test` or runs a test file; any other script, such as `node tools/build.js`, is named.
- **Names that go missing.** Parts are undone one at a time, so a caller can come back without the function it calls, or a function can go while its callers stay. Two failures are therefore inconclusive: every ReferenceError, whatever the name; and a TypeError that says a name "is not a function" or "is not a constructor", when any part of the change adds or removes a declaration of that name. Every other TypeError is a test that noticed, unless the next rule applies. A line that the two first runs printed as well does not count, because a passing test can print an error too.
- **Exports that go missing.** In CommonJS a name that is no longer exported gives no error, only `undefined`, and runners that turn modules into CommonJS can do the same. The test then fails on a wrong value, and the output looks like a test that noticed. So this is read from the source and not from the output. For each changed file the command lists what it exports at the base, now, and with the part undone. A failed part is inconclusive, whatever the tests printed, in these cases:
  - Undoing it takes an exported name away, and another file of the project holds that name as a word.
  - Undoing it brings back a word that another changed file exported at the base and does not export now.
  - Undoing it takes away the default export of its file. No other file has to name it.
  - It touches an `import` or a `require`, and another changed file had a default export at the base and has none now.
  - It adds or removes an `export * from`.
- **What counts as an export.** An export is read as a whole statement, over as many lines as it has: everything that starts with `export`, and everything that writes to `exports` or `module.exports`. The names are those of the declaration, of the list in braces, or after `exports.`. Where a statement gives no plain names, such as `module.exports = Object.freeze({ ... })` or `{ ...base, FEE }`, every word in it counts as a name, except inside function bodies. The default export is `export default`, or `module.exports =` with anything but an object in braces. Searching by word covers `import * as`, `require` without braces and re-exports alike. A common word can make a part inconclusive that a test did notice. That is the safe side.
- **What this cannot see.** An export written through another name (`const out = module.exports; out.FEE = 5`) or by a tool that generates it, and a key added to an object whose own name was exported before. Such a part can still come out as noticed. The limits page says so.
- **"Not loaded" also covers our own blind spot.** If the tests read a built file, or a workspace link leads back to the original project, undoing a part in the copy has no effect. Breaking the file on purpose shows that, and it must never come out as "unnoticed". That is why it runs before everything else.
- **The gate reads a record and does not run the check.** A full run takes minutes. phaseproof's own suite takes 154 seconds, so 20 parts would take 50 minutes. The docs tell people to name a quick test command.
- **A limit, not a promise.** "Noticed" means some test failed. It does not mean the test is good or the change is right. The output says so in one line, and says that a refactor shows up as unnoticed.
- **Earlier tests change in four named places.** A new command and a new guide page cannot pass tests that list every command and every page. So the recorded help text and the golden cases of `tests/shipped.test.mjs` get the new command, the list of guides in `tests/docs.test.ts` gets the new page and the name of the test that counts them says eight, and the number of pages in `website/tests/docs-pages.test.mjs` goes from 16 to 17. Adding an empty guide page to a copy of the repository on 2027-01-01 broke those last two tests and no other test of the docs or the website. Nothing else they expect changes. Rule 2 in `phases/README.md` gets this exception with this plan, so approving the phase approves it.
- **Reach before features.** `phases/README.md` says phaseproof's problem is that too few people try it. That is why the command has to work without setup, and why it goes on the README's first screen, next to `affected`. If it only worked inside a phase, this would be one more feature.
