# Phase 18 - unnoticed changes

**Goal:** One command says which parts of a change no test would miss. It undoes each part in a temporary copy, runs the tests again, and lists the parts where they still pass, so a reviewer reads those first.

**Done when:** In a JavaScript or TypeScript repository that has never heard of phaseproof, `npx github:speedsharmaai/phaseproof unnoticed` lists each change the tests still pass without, by file and line, gives the number of those it leaves out because undoing them has no effect, and leaves the repository as it was, except for what a package writes into its own folder in `node_modules` where that is linked and not cloned; with Node's test runner, plain Node scripts, Vitest or Jest, a change whose undoing only breaks the syntax, or leaves an `import`, a `require` or an `export ... from` without the export it names, exported in one of the ways listed under "What is on the list", is reported as inconclusive, or counted among those left out, and never as noticed. What it cannot tell from a test that noticed is named under "What this cannot see".

## Who this is for

Someone whose coding agent just said "done, all tests pass", and who wants to know what that is worth before reading 400 lines.

Also someone who has not decided on phaseproof yet. The full flow starts with a plan, a review and an approval, and only then shows a result. `phaseproof affected` from phase 17 gives leads on their own code with no setup. This command gives something they can check at once: a changed line, and a test run that passes without it. Phase 19 then brings the same list to the gate and the code reviewer.

## Why

The gate asks whether the tests pass. Whether they would fail if the code were wrong is left to the code reviewer, as one line in its instructions. That breaks rule 3 of these phases: the script proves, the agent does not report. This phase makes the script, and phase 19 puts it in the flow.

It also happens here. A review in phase 15 planted 71 bugs in phaseproof's own source, and 21 that change what phaseproof does went unnoticed.

## The line

Section 1 tried the idea with a rough script before anything else was built. The plan was to go on only if three things held, and otherwise to let the owner decide. `progress.md` has both runs in full.

| | Limit | Ten agent commits in seven well-known projects | Ten commits in six of the owner's projects |
| --- | --- | --- | --- |
| Commits with an unnoticed change worth a question | at least 3 of 10 | 0 | 5 |
| Parts that are inconclusive | at most 30% | 26.9% | 26.5% |
| Median time of a commit | at most 5 minutes | 38 seconds | 5 minutes 30 seconds |

On 2027-01-02 the owner read the five, agreed that at least three are real, and decided to go on although the time is over the limit. Two changes came with that decision, because the lists were too long to read and a quick test command gave false alarms: changes without an effect are left out, and a second look runs a slower command on what is still unnoticed. Both are in the table below.

## In scope

| Item | Notes |
| --- | --- |
| `phaseproof unnoticed [base]` | Works with or without `.phaseproof/`. Covers commits since the base and uncommitted and untracked files |
| The base | Chosen as `phaseproof affected` does it in phase 17: the one given; else the approval's base in an approved phase; else the commit where the branch left the default branch; else `HEAD`. It refuses in a repository without commits, and when the approval's base is gone. With nothing changed since, it exits 0 and says so in the words `affected` uses, which suggest `HEAD~1` only where that commit exists |
| `--test "<cmd>"` | The command to run. Without it: `npm test` when `package.json` has a test script, else it refuses and asks for one. When the `npm test` script names a linter, a formatter or a type checker, one line says that those can make a change look noticed, and suggests `--test`. The same goes for the command given with `--then` |
| `--then "<cmd>"` | A slower command for a second look, such as `npm test` after a quick `--test`. It runs only on the parts that are still unnoticed, and its answer replaces the first one. In this order: twice before anything is undone, those parts all at once, then each of them. When the tests pass with all of them undone, they stay unnoticed and none is tried alone. If it fails or passes only once before anything is undone, the first answers stand and one line says that the second look failed and why. What the time limit cuts off stays unnoticed, and is marked as seen by the quick tests only. It is skipped when nothing is unnoticed, and when the time is already over, which one line says, and it does not try files again that the quick command never read. When `--test` is given without it and something is unnoticed, one line suggests it |
| `--setup "<cmd>"` | Run once in the copy, for projects that need an install or a build there, workspaces among them. Nothing is linked into `node_modules` then, so the command has to install as well; the usage text and the refusal say so |
| `--minutes <n>` | Time limit, 10 by default, counted from the start. It does not cut off the two first runs of either command, which have a limit of their own. After them, whatever it cuts off is listed as not tried, and the exit code is still 0. When it is over before any part was tried, the first line says so and suggests a quicker `--test` or more `--minutes` |
| Progress | On standard error: what it is doing now, such as `undoing part 4 of 12`. Standard output holds the result alone |
| Where it works | At the top of the project phaseproof tracks, or of the repository without one, as `affected` does. The copy holds the whole repository, and the commands run in the same folder of the copy |
| A copy, never the project | Parts are undone in a temporary folder that is removed afterwards, also after Ctrl-C. Each `node_modules` from the top of the repository down to the folder the commands run in is cloned on macOS with `cp -Rc`, which takes seconds and no space. Elsewhere, and where that fails, it is a real folder with a link for each package and for `.bin`. Either way a cache a runner keeps there lands in the copy. With links, a package that writes into its own folder still writes into the project's: Vitest does, when its type check is on. Every command gets `TMPDIR`, `TMP` and `TEMP` set to an empty folder next to the copy, which is removed with it: npm and Jest keep a cache in the system's temporary folder, and would leave it there. Other files git ignores, such as `.env` or generated code, are not copied, and the copy is not a git repository |
| Before anything is undone | The tests run twice on the unchanged copy. If they fail, or pass only once, it refuses, shows the last 20 lines of the run that failed, says that the tests ran in a copy without git and without the files it ignores, and suggests `--setup`, or a `--test` that leaves out the tests that need git. Each of these two runs, and `--setup`, may take 10 minutes, as a check at the gate may. One that takes longer is stopped with everything it started, and the refusal says to name a quicker command with `--test`, or one that does not keep watching |
| Each changed file, broken on purpose | If the tests still pass, they never read that file. It is not loaded, and its parts are not tried |
| All at once | All parts of the files that are loaded are undone together, each the way it is undone alone, with the changed tests kept. A new file stays, with its functions emptied. If the tests still pass, their parts are unnoticed without being tried one by one, and the first line says so. It says "No test notices any of this change" only when every changed file is loaded and none was deleted or is "not looked at". Otherwise it says "No test notices the changes in the files the tests read", and gives the number of those that are not loaded, when there are any. When no changed file is loaded, this is not run and neither line is printed. With `--then`, a line is printed only when the second look notices nothing either. The changes that are left out are undone here as well, in both looks: a renamed export needs its old import back to load |
| A part | A block of changed lines. One that took lines out is one part and is put back whole. One that only added lines is split where a new function or method starts and ends. Each new function is then a part of its own, and so is each run of lines between them: imports, constants, the head of a class. A new function is emptied instead of removed, because removing it only breaks whatever imports it. Emptied means a body with nothing in it; an arrow function without braces returns `undefined`, and the constructor of a class that extends another holds `super(...arguments)` alone, which is what it does without one. A renamed file is tried at its new path |
| Which functions are split off | Those with a name that are not inside another function: declarations, methods, accessors, constructors, and functions given to a constant or a property. What is inside one goes with it. A callback, as in `app.get('/x', (req, res) => { ... })`, stays with the lines around it |
| A part that does not parse | Each file is parsed with the part undone before the tests run. If it does not parse, the part is inconclusive and the tests do not run for it. Node parses `.js`, `.mjs` and `.cjs`, and `.ts`, `.mts` and `.cts` from 22.13 on. The project's own TypeScript parses the rest, where it can be called from JavaScript, which is up to version 6. A file that does not parse as it is now is left to the output of the tests |
| A hang | Each run gets three times as long as the slower of the two first runs, and at least 5 seconds. A part that does not finish is inconclusive, and says so |
| Files | `.js`, `.mjs`, `.cjs`, `.jsx`, `.ts`, `.mts`, `.cts` and `.tsx` |
| Skipped parts | Comments and formatting. Types, where the file gives the same JavaScript with the part undone: that is asked of the project's own TypeScript up to version 6, and else of Node from 22.13 on, which does it for `.ts`, `.mts` and `.cts` without enums or parameter properties. Where neither can answer, a change of types is listed as unnoticed, and one line says why. Test files, docs, lockfiles and files git marks as `linguist-generated` are not parts. Deleted files are not tried either: one line gives their number |
| Left out, because undoing them has no effect | One line gives their number, such as "3 changes left out: they only change imports, or bring back code that nothing uses". There are two kinds. **Imports:** the file differs only in its `import` statements, and every name that is there both with and without the part is the same export of the same file. So `import { low as fee }` that became `import { high as fee }` is tried, and so is a default import that became a named one. An `import` without names is tried, because it runs a file, and so is every `require`. **Code that nothing uses:** a part that only took lines out, where those lines are whole functions or constants that were not exported, or members marked `private` or `#` that have no decorator, and the file as it is now has none of their names. The value of a constant or a member must call nothing, and `new` is a call: `private timer = setInterval(...)` is tried. An `import` with names can also run code in the file it reads, and is left out all the same: the guide says so |
| Nothing to try | When files changed and none of them has a part, because it is all comments, types, tests, docs, generated files, deleted files, other languages or changes that are left out, the first line says "Nothing to try", and the lines with the numbers of deleted files, of files not looked at and of changes left out follow. The tests do not run, and the exit code is 0 |
| Five results | See the next table |
| In a project that uses phaseproof | The same command with the same output. It writes nothing there either |
| Docs | The README's first screen, a guide page, the command reference, the limits, PRIVACY.md, the changelog |
| Release 1.2.0 | A new command, which is an addition under ADR 0008 |

| Result | What happened with the part undone |
| --- | --- |
| noticed | A test failed. A run that fails only because coverage fell below a limit counts as passed: all tests did pass |
| unnoticed | The tests still pass |
| not loaded | The tests pass even with the whole file broken on purpose, so they never read it. With `--test`, the output says that these are the files this command does not read, because the full tests may |
| inconclusive | The code could not load, start or compile: a syntax error, a missing import or export, or an error of a compiler, a bundler or a type check. Or a name or an export is missing because only one part was undone: see "Names that go missing" and "Exports that go missing" below. Or the tests did not finish |
| not tried | The time limit came first |

## Out of scope

- The gate, the config keys, the record, the skills and the code reviewer. That is phase 19.
- Writing the missing tests. The builder can, from the list.
- Languages other than JavaScript and TypeScript. Changed files in others, JSON among them, are counted in one line, "not looked at". Tests, docs, lockfiles and generated files are not counted there.
- Inventing bugs (mutation testing). Stryker does that, finds more, and takes longer.
- Publishing to npm. `npx` with the GitHub address works today: 21 seconds the first time and 6 after that, measured on 2027-01-01. An npm release needs an account and a release process, which is the owner's decision.
- Running parts side by side, a JSON output, and a GitHub Action.

**Touches:** src/, tooling/, scripts/, bin/, tests/, website/, README.md, PRIVACY.md, CHANGELOG.md, package.json, .claude-plugin/

**Used by:**

- src/cli/usage.ts
- src/cli/io/main.ts
- src/cli/affected-words.ts (its words for a base without changes are used as they are)
- src/cli/io/commands/affected.ts (uses the same base, which does not change)
- src/closing/io/dependents.ts (uses the same base, which does not change)
- src/gate/io/checks.ts (starts `run-check` the same way, which does not change)
- tests/docs.test.ts (wants every command documented, which this phase does)
- tests/shipped.test.mjs
- tests/plugin-files.test.ts

**Removes tests:** none

**Proof:** none

**Changes behaviour:** none

**Locked tests:** tests/unnoticed.test.ts

**Gate runs:**

- node tooling/build.ts --tests
- node --test .build/tests/unnoticed.test.mjs

**Budget:** 8,800 lines, 75 files (as phaseproof counts them: about 2,200 of source, 2,200 of tests and recordings, and the source again in each of the two built files that hold every command. Phase 17 guessed 600 for its source and needed 2,100, so this one is raised before the approval and not explained after it)

## Decisions

- **Build it, although it exists.** [revertest](https://github.com/duke-labs4343/revertest) does this well for Python and reads JavaScript, TypeScript, Go and Rust by layout. It needs Python, its test writing is tied to Grok, and by its own README a broken import counts as noticed with runners other than pytest, unittest, `go test` and `cargo test`. phaseproof ships without dependencies, and the gate in phase 19 needs a record tied to the code. The idea is theirs as much as ours, so the README links to it.
- **A wrong "noticed" is the worst answer.** It says a test guards something when none does. In revertest's first run on one Go project, 15 of 18 "noticed" parts had only broken the build. So when the output shows that the code could not load, the part is inconclusive. That reading is tested for Node, Vitest and Jest, for the type check inside Vitest, for the TypeScript compiler, and for esbuild, which builds phaseproof's own tests. A syntax error does not wait for the output: a test that starts the code as a process of its own often prints only a wrong exit code, so the file is parsed first. When any step of the test command, or of the one for the second look, is none of these, one line names that step and says that a broken import may count as noticed. For `npm test` the steps are those of the script in `package.json`, and of `pretest` and `posttest`. A `node` step is one it can read when it has `--test` or runs a test file; any other script, such as `node tools/build.js`, is named.
- **Names that go missing.** Parts are undone one at a time, so a caller can come back without the function it calls, or a function can go while its callers stay. Two failures are therefore inconclusive: every ReferenceError, whatever the name; and a TypeError that says a name "is not a function" or "is not a constructor", when any part of the change adds or removes a declaration of that name. A method of a class and a function held by a property are declarations too. Every other TypeError is a test that noticed, unless the next rule applies. A line that the two first runs printed as well does not count, because a passing test can print an error too.
- **Exports that go missing.** In CommonJS a name that is no longer exported gives no error, only `undefined`, and runners that turn modules into CommonJS can do the same. The test then fails on a wrong value, and the output looks like a test that noticed. So this is read from the source and not from the output. For each changed file the command lists what it exports at the base, now, and with the part undone. A failed part is inconclusive, whatever the tests printed, in two cases:
  - Undoing it takes an entry off the list of its own file.
  - It brings back an `import`, a `require` or an `export ... from`, or changes any line of one, or brings back a use of a name that one of them binds, and the list of another changed file has lost an entry since the base. A deleted file has lost all of its entries, and a new one none. A renamed file is compared with its old path, and its old path counts as a deleted file. An `import()` inside code is an `import` here.
- **What is on the list.** Each exported name, the default export, each `export * from`, and for CommonJS the form of what is exported: an object, one value, everything of another file, or something else. An export is read as a whole statement, over as many lines as it has: everything that starts with `export`, and everything that writes to `exports` or `module.exports`. Exported types are not on it.
  - Names are those of the declaration, of the list in braces (after `as`, where there is one), after `exports.`, or the keys of the object given to `module.exports`. `export default` is the default and gives no name, also when it declares one.
  - The form is an object for `exports.FEE = ...` and `module.exports = { ... }`. It is one value for a literal, a function, a class, or one property of something, such as `rates.FEE` or `require('./rate.js').FEE`. It is everything of another file for `require('./rate.js')` as it is, which goes on the list with its path, as `export * from` does. The rest is something else, such as `Object.freeze({ ... })`. Where the names cannot be told, as there or after a spread, every word counts as a name.
  - A name given to `module.exports` counts as what the same file declares it as. So `const api = { FEE }; module.exports = api` is an object with the name `FEE`, and `api.FEE = 5` counts as `exports.FEE = 5`. TypeScript's `export =` is read as `module.exports =` is.
  - A test that did notice can come out as inconclusive this way. That is the safe side.
- **Two cases, and not a list of examples.** Four reviews of this plan each found one more way of exporting that its text had missed. So on 2027-01-02 two throwaway scripts took a small module and rewrote it from each way of exporting a value to every other of its kind, with the same behaviour before and after. With two files it was 12 ways in CommonJS and 9 in ES modules, which esbuild turned into CommonJS, each with the usual ways of importing it. With three files it was 10 and 6 ways in the first file, and 11 and 9 ways of passing the value on in the second. A test that fails after undoing one part has then noticed nothing.

 | | Two files, in one process | Three files, ES modules, in Vitest 5.1 and in Jest 30 | Three files, CommonJS, in Jest 30 |
 | --- | --- | --- | --- |
 | Parts undone | 6,562 | 8,184 | 34,146 |
 | The test failed | 5,108 | 7,588 | 29,276 |
 | The output shows why | 2,840 | 2,608 | 8,496 |
 | One of the two cases | 1,881 | 4,592 | 19,532 |
 | A number became a function, or the reverse: the first limit below | 387 | 388 | 1,248 |
 | Would count as noticed | 0 | 0 | 0 |

  With three files, the one in between changes as well. Vitest and Jest gave the same numbers. They are why `export ... from` is in the second case, and why `require('./rate.js')` and names given to `module.exports` are read as described above: without the first, 184 parts came out as noticed, and without the others 1,536. Of 68 real changes of a value, none was called inconclusive. The scripts read the code more roughly than the command will. The unit tests do the same with the real code.

- **Linked parts are not undone together.** It is the other answer to the same problem. [Zeller's paper on delta debugging](https://www.st.cs.uni-saarland.de/publications/files/zeller-esec-1999.pdf) groups changes that refer to the same names, and revertest undoes a new name together with the lines of the same file that use it. That gives an answer where this phase says inconclusive. It also needs to know which parts belong together across files, and a wrong guess there is a wrong "noticed" again. revertest stops at the file, and lists two files that changed together as a limit. So this phase says inconclusive, and undoing everything at once already covers the case where no test notices any of it. In the trial 26.5% of the parts were inconclusive, which is under the limit, so grouping stays out.
- **What this cannot see.** The command follows the names and the forms of exports, and the names that the output says are missing. Two parts can agree on anything else, and undoing one side of such a pair can come out as noticed. So can a failure that is not about the change. The limits page says this first, and then gives the usual cases:
  - An export keeps its name and its place but becomes another kind of thing, such as a function where there was a number, a function that is now `async`, or a price in cents that was in euros.
  - They share a property that is not an export: a function that returned `{ total }` and now returns `{ sum }`, or an object given to `export default`.
  - The parameters of a function change together with its caller, as from `total(price, count)` to `total({ price, count })`.
  - An export is read or written through another name: a module is passed to a function that reads `r.FEE`, or `const out = module.exports; out.FEE = 5`. Or a tool generates it.
  - The name comes from a file that is not looked at, such as a key in a JSON file.
  - The code under test, or a process it starts, hides an error about a missing name or module, and the test prints only a wrong result. The same goes for a syntax error in a file that nothing here can parse: `.jsx` and `.tsx` where the project has no TypeScript up to version 6, and `.ts` without one on a Node before 22.13, or on any Node when the file has an enum or a parameter property.
  - A test fails now and then by itself. Two passes at the start make that less likely and do not rule it out.
- **"Not loaded" also covers our own blind spot.** If the tests read a built file, or a workspace link leads back to the original project, undoing a part in the copy has no effect. Breaking the file on purpose shows that, and it must never come out as "unnoticed". That is why it runs before everything else.
- **A quick test command, and then a second look.** A full run takes minutes. phaseproof's own suite takes 154 seconds, so 20 parts would take 50 minutes. The docs tell people to name a quick one. But a quick command leaves tests out, and the list then names changes that one of those tests does check. In the trial two projects ran with quick tests. Of the 57 unnoticed parts that were tried again with more tests, 15 were still unnoticed, and the one that mattered was among them.
- **A list short enough to read.** In one commit of the trial the change that mattered was one of 39 lines. The two rules under "Left out" and the second look were tried on the recorded parts of that trial: the lists of all ten commits together went from 95 entries to 39, and all five finds stayed. What a rule hides wrongly is never seen again, so the check that counts is the other one: of the 163 recorded parts that a test did notice, the rules would have left out none. Code that moved and still does something, such as a block that became a call to a shared function, stays on the list. No rule can tell that from a change.
- **A limit, not a promise.** "Noticed" means some test failed. It does not mean the test is good or the change is right. The output says so in one line, and says that a refactor shows up as unnoticed.
- **Earlier tests change in four named places.** A new command and a new guide page cannot pass tests that list every command and every page. So the recorded help text and the golden cases of `tests/shipped.test.mjs` get the new command, the list of guides in `tests/docs.test.ts` gets the new page and the name of the test that counts them says eight, and the number of pages in `website/tests/docs-pages.test.mjs` goes from 16 to 17, in the test, its name and the comment above it. Adding an empty guide page to a copy of the repository on 2027-01-01 broke those last two tests and no other test of the docs or the website. Nothing else they expect changes. Rule 2 in `phases/README.md` gets this exception with this plan, so approving the phase approves it.
- **The command first, the gate after it.** Until 2027-01-02 this phase also held the gate's warnings, two config keys and the reviewer's rulings. They are phase 19 now. The command is useful alone, its first section decides whether any of it is built, and a smaller change is reviewed better.
- **Reach before features.** `phases/README.md` says phaseproof's problem is that too few people try it. That is why the command has to work without setup, and why it goes on the README's first screen, next to `affected`. If it only worked inside a phase, this would be one more feature.
