# Phase 18 - unnoticed changes

**Goal:** One command says which parts of a change no test would miss. It undoes each part in a temporary copy, runs the tests again, and lists the parts where they still pass, so a reviewer reads those first.

**Done when:** In a JavaScript or TypeScript repository that has never heard of phaseproof, `npx github:speedsharmaai/phaseproof unnoticed` lists each change the tests still pass without, by file and line, and leaves the repository as it was; with Node's test runner, plain Node scripts, Vitest or Jest, a change whose undoing only breaks the syntax, or leaves an `import`, a `require` or an `export ... from` without the export it names, exported in one of the ways listed under "What is on the list", is reported as inconclusive and never as noticed. What it cannot tell from a test that noticed is named under "What this cannot see".

## Who this is for

Someone whose coding agent just said "done, all tests pass", and who wants to know what that is worth before reading 400 lines.

Also someone who has not decided on phaseproof yet. The full flow starts with a plan, a review and an approval, and only then shows a result. `phaseproof affected` from phase 17 gives leads on their own code with no setup. This command gives something they can check at once: a changed line, and a test run that passes without it. Phase 19 then brings the same list to the gate and the code reviewer.

## Why

The gate asks whether the tests pass. Whether they would fail if the code were wrong is left to the code reviewer, as one line in its instructions. That breaks rule 3 of these phases: the script proves, the agent does not report. This phase makes the script, and phase 19 puts it in the flow.

It also happens here. A review in phase 15 planted 71 bugs in phaseproof's own source, and 21 that change what phaseproof does went unnoticed.

## The line

Section 1 tries the idea with a rough script on 20 real commits before anything else is built. It goes on only if all three hold:

1. At least 3 of the 10 commits that carry a coding agent's name have an unnoticed change worth a reviewer's question. For each one the builder writes down the wrong behaviour that would ship if the change were lost. The owner reads that list and decides which count, not the builder.
2. At most 30% of the parts tried are inconclusive. A part that came out as noticed but only failed to load counts here as well. Each one is written down with its reason, so that a failure here says what to change: see "Linked parts are not undone together".
3. The median commit takes at most 5 minutes.

The work waits for the owner's answer either way. If one fails, it stops, the numbers go into `progress.md`, and the owner decides. With the owner's next approval the locked tests come off the list, and `tests/unnoticed.test.ts` is then deleted, because `npm test` runs every file in `tests/`.

## In scope

| Item | Notes |
| --- | --- |
| `phaseproof unnoticed [base]` | Works with or without `.phaseproof/`. Covers commits since the base and uncommitted and untracked files |
| The base | Chosen as `phaseproof affected` does it in phase 17: the one given; else the approval's base in an approved phase; else the commit where the branch left the default branch; else `HEAD`. It refuses in a repository without commits, and when the approval's base is gone. With nothing changed since, it exits 0 and says so in the words `affected` uses, which suggest `HEAD~1` only where that commit exists |
| `--test "<cmd>"` | The command to run. Without it: `npm test` when `package.json` has a test script, else it refuses and asks for one. When the `npm test` script names a linter, a formatter or a type checker, one line says that those can make a change look noticed, and suggests `--test` |
| `--setup "<cmd>"` | Run once in the copy, for projects that need an install or a build there, workspaces among them. Nothing is linked into `node_modules` then, so the command has to install as well; the usage text and the refusal say so |
| `--minutes <n>` | Time limit, 10 by default, counted from the start. It does not cut off the two first runs, which have a limit of their own. After them, whatever it cuts off is listed as not tried, and the exit code is still 0. When it is over before any part was tried, the first line says so and suggests a quicker `--test` or more `--minutes` |
| Progress | On standard error: what it is doing now, such as `undoing part 4 of 12`. Standard output holds the result alone |
| Where it works | At the top of the project phaseproof tracks, or of the repository without one, as `affected` does. The copy holds the whole repository, and the commands run in the same folder of the copy |
| A copy, never the project | Parts are undone in a temporary folder that is removed afterwards, also after Ctrl-C. Each `node_modules` from the top of the repository down to the folder the commands run in is a real folder with a link for each package and for `.bin`, so that a cache a runner keeps there lands in the copy. Every command gets `TMPDIR`, `TMP` and `TEMP` set to an empty folder next to the copy, which is removed with it: npm and Jest keep a cache in the system's temporary folder, and would leave it there. Other files git ignores, such as `.env` or generated code, are not copied, and the copy is not a git repository |
| Before anything is undone | The tests run twice on the unchanged copy. If they fail, or pass only once, it refuses, says that they ran in a copy without git and without the files it ignores, and suggests `--setup`, or a `--test` that leaves out the tests that need git. Each of these two runs, and `--setup`, may take 10 minutes, as a check at the gate may. One that takes longer is stopped with everything it started, and the refusal says to name a quicker command with `--test`, or one that does not keep watching |
| Each changed file, broken on purpose | If the tests still pass, they never read that file. It is not loaded, and its parts are not tried |
| All at once | All parts of the files that are loaded are undone together, each the way it is undone alone, with the changed tests kept. A new file stays, with its functions emptied. If the tests still pass, their parts are unnoticed without being tried one by one, and the first line says so. It says "No test notices any of this change" only when every changed file is loaded and none was deleted or is "not looked at". Otherwise it says "No test notices the changes in the files the tests read", and gives the number of those that are not loaded, when there are any. When no changed file is loaded, this is not run and neither line is printed |
| A part | A block of changed lines. One that took lines out is one part and is put back whole. One that only added lines is split where a new function or method starts and ends. Each new function is then a part of its own, and so is each run of lines between them: imports, constants, the head of a class. A new function is emptied instead of removed, because removing it only breaks whatever imports it. Emptied means a body with nothing in it; an arrow function without braces returns `undefined`, and the constructor of a class that extends another holds `super(...arguments)` alone, which is what it does without one. A renamed file is tried at its new path |
| A hang | Each run gets three times as long as the slower of the two first runs, and at least 5 seconds. A part that does not finish is inconclusive, and says so |
| Files | `.js`, `.mjs`, `.cjs`, `.jsx`, `.ts`, `.mts`, `.cts` and `.tsx` |
| Skipped parts | Comments and formatting, and types in `.ts`, `.mts` and `.cts` where Node can strip them (22.13 and newer). In `.tsx`, and on an older Node, a change of types is listed as unnoticed, and one line says why. Test files, docs, lockfiles and files git marks as `linguist-generated` are not parts. Deleted files are not tried either: one line gives their number |
| Nothing to try | When files changed and none of them has a part, because it is all comments, tests, docs, deleted files or other languages, the first line says "Nothing to try", and the lines with the numbers of deleted files and of files not looked at follow. The tests do not run, and the exit code is 0 |
| Five results | See the next table |
| In a project that uses phaseproof | The same command with the same output. It writes nothing there either |
| Docs | The README's first screen, a guide page, the command reference, the limits, PRIVACY.md, the changelog |
| Release 1.2.0 | A new command, which is an addition under ADR 0008 |

| Result | What happened with the part undone |
| --- | --- |
| noticed | A test failed |
| unnoticed | The tests still pass |
| not loaded | The tests pass even with the whole file broken on purpose, so they never read it |
| inconclusive | The code could not load, start or compile: a syntax error, a missing import or export, or a compiler or bundler error. Or a name or an export is missing because only one part was undone: see "Names that go missing" and "Exports that go missing" below. Or the tests did not finish |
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

**Budget:** 7,500 lines, 70 files (as phaseproof counts them: about 1,850 of source, 1,950 of tests and recordings, and the source again in each of the two built files that hold every command. Phase 17 guessed 600 for its source and needed 2,100, so this one is raised before the approval and not explained after it)

## Decisions

- **Build it, although it exists.** [revertest](https://github.com/duke-labs4343/revertest) does this well for Python and reads JavaScript, TypeScript, Go and Rust by layout. It needs Python, its test writing is tied to Grok, and by its own README a broken import counts as noticed with runners other than pytest, unittest, `go test` and `cargo test`. phaseproof ships without dependencies, and the gate in phase 19 needs a record tied to the code. The idea is theirs as much as ours, so the README links to it.
- **A wrong "noticed" is the worst answer.** It says a test guards something when none does. In revertest's first run on one Go project, 15 of 18 "noticed" parts had only broken the build. So when the output shows that the code could not load, the part is inconclusive. That reading is tested for Node, Vitest and Jest, for the TypeScript compiler, and for esbuild, which builds phaseproof's own tests. When any step of the test command is none of these, one line names that step and says that a broken import may count as noticed. For `npm test` the steps are those of the script in `package.json`. A `node` step is one it can read when it has `--test` or runs a test file; any other script, such as `node tools/build.js`, is named.
- **Names that go missing.** Parts are undone one at a time, so a caller can come back without the function it calls, or a function can go while its callers stay. Two failures are therefore inconclusive: every ReferenceError, whatever the name; and a TypeError that says a name "is not a function" or "is not a constructor", when any part of the change adds or removes a declaration of that name. A method of a class and a function held by a property are declarations too. Every other TypeError is a test that noticed, unless the next rule applies. A line that the two first runs printed as well does not count, because a passing test can print an error too.
- **Exports that go missing.** In CommonJS a name that is no longer exported gives no error, only `undefined`, and runners that turn modules into CommonJS can do the same. The test then fails on a wrong value, and the output looks like a test that noticed. So this is read from the source and not from the output. For each changed file the command lists what it exports at the base, now, and with the part undone. A failed part is inconclusive, whatever the tests printed, in two cases:
  - Undoing it takes an entry off the list of its own file.
  - It brings back an `import`, a `require` or an `export ... from`, or a use of a name that one of them binds, and the list of another changed file has lost an entry since the base. A deleted file has lost all of its entries, and a new one none.
- **What is on the list.** Each exported name, the default export, each `export * from`, and for CommonJS the form of what is exported: an object, one value, everything of another file, or something else. An export is read as a whole statement, over as many lines as it has: everything that starts with `export`, and everything that writes to `exports` or `module.exports`. Exported types are not on it.
  - Names are those of the declaration, of the list in braces (after `as`, where there is one), after `exports.`, or the keys of the object given to `module.exports`. `export default` is the default and gives no name, also when it declares one.
  - The form is an object for `exports.FEE = ...` and `module.exports = { ... }`. It is one value for a literal, a function, a class, or one property of something, such as `rates.FEE` or `require('./rate.js').FEE`. It is everything of another file for `require('./rate.js')` as it is, which goes on the list with its path, as `export * from` does. The rest is something else, such as `Object.freeze({ ... })`. Where the names cannot be told, as there or after a spread, every word counts as a name.
  - A name given to `module.exports` counts as what the same file declares it as. So `const api = { FEE }; module.exports = api` is an object with the name `FEE`. TypeScript's `export =` is read as `module.exports =` is.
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

- **Linked parts are not undone together.** It is the other answer to the same problem. [Zeller's paper on delta debugging](https://www.st.cs.uni-saarland.de/publications/files/zeller-esec-1999.pdf) groups changes that refer to the same names, and revertest undoes a new name together with the lines of the same file that use it. That gives an answer where this phase says inconclusive. It also needs to know which parts belong together across files, and a wrong guess there is a wrong "noticed" again. revertest stops at the file, and lists two files that changed together as a limit. So this phase says inconclusive, and undoing everything at once already covers the case where no test notices any of it. If the second number of "The line" fails and its reasons are mostly linked parts, grouping is what to propose to the owner.
- **What this cannot see.** The command follows the names and the forms of exports, and the names that the output says are missing. Two parts can agree on anything else, and undoing one side of such a pair can come out as noticed. The limits page says this first, and then gives the usual cases:
  - An export keeps its name and its place but becomes another kind of thing, such as a function where there was a number, a function that is now `async`, or a price in cents that was in euros.
  - They share a property that is not an export: a function that returned `{ total }` and now returns `{ sum }`, or an object given to `export default`.
  - The parameters of a function change together with its caller, as from `total(price, count)` to `total({ price, count })`.
  - An export is read or written through another name: a module is passed to a function that reads `r.FEE`, or `const out = module.exports; out.FEE = 5`. Or a tool generates it.
  - The name comes from a file that is not looked at, such as a key in a JSON file.
- **"Not loaded" also covers our own blind spot.** If the tests read a built file, or a workspace link leads back to the original project, undoing a part in the copy has no effect. Breaking the file on purpose shows that, and it must never come out as "unnoticed". That is why it runs before everything else.
- **A quick test command.** A full run takes minutes. phaseproof's own suite takes 154 seconds, so 20 parts would take 50 minutes. The docs tell people to name a quick one.
- **A limit, not a promise.** "Noticed" means some test failed. It does not mean the test is good or the change is right. The output says so in one line, and says that a refactor shows up as unnoticed.
- **Earlier tests change in four named places.** A new command and a new guide page cannot pass tests that list every command and every page. So the recorded help text and the golden cases of `tests/shipped.test.mjs` get the new command, the list of guides in `tests/docs.test.ts` gets the new page and the name of the test that counts them says eight, and the number of pages in `website/tests/docs-pages.test.mjs` goes from 16 to 17, in the test, its name and the comment above it. Adding an empty guide page to a copy of the repository on 2027-01-01 broke those last two tests and no other test of the docs or the website. Nothing else they expect changes. Rule 2 in `phases/README.md` gets this exception with this plan, so approving the phase approves it.
- **The command first, the gate after it.** Until 2027-01-02 this phase also held the gate's warnings, two config keys and the reviewer's rulings. They are phase 19 now. The command is useful alone, its first section decides whether any of it is built, and a smaller change is reviewed better.
- **Reach before features.** `phases/README.md` says phaseproof's problem is that too few people try it. That is why the command has to work without setup, and why it goes on the README's first screen, next to `affected`. If it only worked inside a phase, this would be one more feature.
