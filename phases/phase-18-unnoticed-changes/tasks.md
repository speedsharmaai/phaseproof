# Phase 18 tasks

`tests/unnoticed.test.ts` is on this phase's branch only. `npm test` runs every test in `tests/`, and these fail until the phase is built, so the branch is merged when it is.

## 1 · Is it worth building?

Done on 2027-01-02, before the approval, as the owner asked. The script is not part of the repository.

- [x] A rough script outside the repository, with the steps of the command in the same order
- [x] 20 commits of seven open-source projects, picked by rule, and after that ten commits of six of the owner's projects
- [x] Every part with its result, the three numbers beside their limits, and for every unnoticed one that matters the wrong behaviour that would ship
- [x] The two rules for changes without an effect, and the second look, tried on the recorded parts

**Check:** `progress.md` holds both runs and the owner's ruling. It was met on 2027-01-02: the owner agreed that at least three finds are real, and decided to go on although the median time is over its limit.

## 2 · Splitting and undoing

- [x] A folder `src/unnoticed/` between `affected/` and `sim/`, since it uses the base from `affected/`, added to the order in `docs/code-rules.md` and the graph check
- [x] Parts from a diff without context lines: where each starts and ends in the new file, and what stood there before. A block that took lines out is one part; one that only added lines is split around each new function or method, as the scope says
- [x] A new function or method is emptied, and an arrow function without braces returns `undefined`, and a constructor in a class with `extends` keeps `super(...arguments)`. Which functions are split off is in the scope. If the end of one cannot be found, its lines are undone like any other part
- [x] Skip comments and formatting by comparing tokens
- [x] Skip types by comparing the JavaScript the file gives with the part undone and as it is: from the project's TypeScript when it has `transpileModule`, else from Node's own type stripping where it exists. That one refuses a file with an enum or a parameter property, which most classes of a NestJS project have
- [x] Leave out the two kinds of change without an effect, as the scope says, and count them
- [x] Leave out test files, docs, lockfiles and generated files, with the rules `affected` has in `src/affected/left-out.ts`, so that the two commands agree
- [x] New and renamed files, and the count of deleted ones; Windows line ends; a file with no newline at the end

**Check:** `node tooling/build.ts --tests && node --test .build/tests/unnoticed-parts.test.mjs`, the file for this phase's unit tests, passes, with a test for each kind of function above, for each kind of change that is left out and the nearest one that is not (an `import` that now names another file, one that now takes another export of the same file under the same name, a default import that became a named one, an `import` without names, a removed method without `private`, a removed private member with a decorator, a removed private member and a removed constant whose value calls something, a removed constant that was exported), and one that undoes and puts back every part of a file with each of the traits in this section, and gets the original bytes. A throwaway script then does the same over the 20 open-source commits of section 1 with the built code. Its command, the number of parts and the number that differ, which has to be 0, go into `progress.md`.

## 3 · Running and judging

- [x] The copy: the files git tracks and the untracked ones it does not ignore, as they are on disk. Each `node_modules` from the top of the repository down to where the commands run is cloned with `cp -Rc` on macOS. Elsewhere, and where that fails, it is a real folder that holds one link per package and one for `.bin`, where `npm test` finds the runner, and none of the caches in it (`.vite`, `.cache` and the like). With `--setup`, nothing is cloned or linked and the command runs instead
- [x] A runner of its own around `scripts/lib/run-check.mjs` (built from `src/entries/run-check.ts`), which already stops a whole process tree, and finds it through `pluginFile` as `src/gate/io/checks.ts` does. Not `runChecks`: that one keeps the last 20 lines of output, blocks while it waits, and takes no environment. This one keeps the output up to 64 MB, waits without blocking so that Ctrl-C is handled, sets `CI=1`, points `TMPDIR`, `TMP` and `TEMP` at an empty folder next to the copy, and removes `NODE_TEST_CONTEXT`. Keep the path of that folder short: a runner can open a socket in it, and macOS allows about 100 characters for one
- [x] In this order: two runs before anything is undone, each file broken on purpose, the loaded files all at once, then each part
- [x] The second look with `--then`, after all of that and only on the unnoticed parts, in the order the scope gives. What is left out is undone in both of the runs that undo everything at once. Both commands share the steps above, and the time limit covers both
- [x] Parse each file with the part undone before its run, with `node --check`, Node's type stripping or the project's TypeScript, and only when the file parses as it is
- [x] Judge a failure from the whole output: load failures of Node, Vitest and Jest, `error TS` from the compiler, `TypeCheckError` from Vitest and a failed esbuild build are inconclusive, the two kinds of missing name in the scope are inconclusive, and so are its two cases of a missing export, which are read from the source; a run past its limit is inconclusive. A run that names no failed test and says that coverage is below a limit has passed. Everything else is noticed. One recorded output per runner and kind of failure as a fixture
- [x] The two warnings, each for `--test` and for `--then`: a linter or type checker in the script, and any step whose load failures it cannot read, by name. A unit test has a linter in the script of the second command alone. `npm test` and `npm run` are followed into `package.json`, with their `pre` and `post` scripts
- [x] The 10 minutes for `--setup` and for each of the two first runs, and the refusal when one is over. A unit test passes a shorter limit and a command that never ends
- [x] What a file exports, as the scope says under "What is on the list", and the two cases of "Exports that go missing"
- [x] A unit test that is a table, not a list of cases: every way of exporting against every other, with every usual way of importing each, `await import()` among them, in CommonJS and in ES modules turned into CommonJS by esbuild, with the same behaviour before and after. esbuild is installed in `tooling/` only, so the test loads it from there. It undoes each part and runs the result in the same process. No part that fails may come out as noticed, except where the export keeps its name and becomes another kind of thing, which the test names. The same table with a changed value and one way of exporting has to come out as noticed. Once more with a file in between, which passes the value on in every usual way, among them `export ... from` and `module.exports = require(...)`, and changes as well. One row has those statements over several lines, where only the line in the middle changes. Many parts lead to the same three files, so each such state runs once. Under 20 seconds in all. It is a file of its own, `tests/unnoticed-table.test.ts`, so that the other unit tests stay quick
- [x] Unit tests for what the table does not hold: a ReferenceError about a name that another function of the same file declares; a renamed method; a deleted file and a new one; an exported type; an object given to `module.exports` by name, also when it is filled line by line; and edits that take nothing off the list, such as another word inside a function in `module.exports = { ... }`
- [x] Progress on standard error
- [x] The time limit, and removal of the copy after success, failure, Ctrl-C and a closed terminal
- [x] One line when the tests report skipped tests, because a change only they cover looks unnoticed

**Check:** `node tooling/build.ts --tests && node --test .build/tests/unnoticed-parts.test.mjs .build/tests/unnoticed-table.test.mjs` passes. One of its tests starts a run as its own process, sends it SIGINT while the tests are running, and finds the copy gone. It is skipped on Windows, where Node cannot send that signal, as `tests/proof-gate.test.ts` does. Another gives the judge the output of Jest, Vitest and Node for a coverage limit, once alone and once with a failed test. Another gives it the output of Vitest's type check, recorded from a small project made for this: section 1 took that failure for "noticed" 25 times, in cheerio. It comes out as inconclusive. No fixture holds output from the owner's projects, because most of them are private.

## 4 · The command

- [x] `phaseproof unnoticed` with its options, in the usage text and in `docs/reference/commands.md`. Record the help text again, and add a working and a refused golden case for the command. Compare the recording before and after: nothing but these lines may differ
- [x] Results in this order: unnoticed, not loaded, inconclusive, not tried, then one line of counts and one with the number left out. Each entry has `file:line` and its first lines of code
- [x] Exit code 0 when it ran, whatever it found; 1 when it refused
- [x] Every refusal says what to do next

**Check:** `node tooling/build.ts && node tooling/build.ts --tests && node --test .build/tests/unnoticed.test.mjs` passes. After the branch is pushed, in fresh clones of two projects from section 1, one on Vitest and one on Jest, with no `.phaseproof/`, `npx github:speedsharmaai/phaseproof#feat/unnoticed-changes unnoticed HEAD~1` prints the result, and so does the command without `HEAD~1` after that commit is moved to a branch of its own. `git status --porcelain` is empty before and after, and no file under `node_modules` is newer than the start of the run, in both. Then, in each clone, add an exported constant to one file, use it in another that a test reads, change that test so that it needs it, and run `unnoticed HEAD`: the constant comes out as inconclusive, not as noticed. Commit that, rename the constant in both files, change its value and the test, and run `unnoticed HEAD` again: the line that exports it and the line that uses it are both inconclusive. Then once more with `export default`, which the last step turns into a named export of the same name. And once more with a third file in between that holds `export { FEE as fee } from`, where the rename changes that line and not the file that reads `fee`: the line is inconclusive. Last, in the Vitest clone, run `unnoticed HEAD~1` with one test file as `--test` and the whole suite as `--then`: no part that the second command notices is listed as unnoticed.

## 5 · Docs and release

- [ ] README: the command and a real result on the first screen, above the install steps, with a link to revertest
- [ ] A guide page, `docs/guide/find-unnoticed-changes.md`: what each result means, what to do with it, how to name a quick test command, and when to add `--then`. Add it to the list of guides in `tests/docs.test.ts`, whose test then says eight guides, and change the number of pages in `website/tests/docs-pages.test.mjs` from 16 to 17, with the name of that test and the comment on its first line. Add the page to `website/public/llms.txt`, where no test asks for it
- [ ] `docs/reference/` (commands, what it runs and sends), `docs/guide/what-the-gate-cannot-stop.md` with what the scope says under "What this cannot see", PRIVACY.md. Two limits need their own line in what it runs: the tests run many times with parts of the code taken out, and only the copy is protected, not a database or a folder elsewhere that they reach; and where `node_modules` is linked, a package can still write into its own folder in the project
- [ ] Use it on this phase's own diff, and put the result in `progress.md`: `node bin/phaseproof.mjs unnoticed --setup "cd tooling && corepack pnpm install --frozen-lockfile --ignore-scripts" --test "node tooling/build.ts --tests && node --test .build/tests/unnoticed-parts.test.mjs" --then "node tooling/build.ts --tests && node --test .build/tests/unnoticed-table.test.mjs .build/tests/unnoticed.test.mjs" --minutes 30`. At least 10 parts have to be tried. When the time is over before that, give a later base The build tools have a `node_modules` of their own in `tooling/`, so it needs the install
- [ ] Changelog, version 1.2.0 and the release pins

**Check:** `npm test` passes. In `website/`, `pnpm install --frozen-lockfile --ignore-scripts` and `pnpm build` succeed with the new page in the sidebar, and then `node --test website/tests/built.test.mjs website/tests/landing.test.mjs website/tests/docs-pages.test.mjs` passes from the root, as `docs-check.yml` runs it. And `progress.md` shows the command's output on this phase, with at least 10 parts tried.

## Traps in this phase

- `node --test` started from inside a node test run sees `NODE_TEST_CONTEXT` and skips everything with exit code 0. Every part would look unnoticed. Remove the variable for the command. The locked test that uses `node --test` covers this, because it is itself started by one.
- Without `CI=1`, Vitest and Jest write new snapshots, so a test can pass by recording the wrong answer.
- Test runners keep caches keyed by path and time. Undoing a part and putting it back within the same second can leave the old result in the cache. Write each version with a new modification time.
- Jest asks `watchman` for its list of files where that is installed. When that failed in the trial, Jest 22 ran no test and exited with 0. Breaking each file on purpose catches it, as not loaded. When no file is loaded and the output names `watchman`, the message suggests `--no-watchman`.
- In a workspace, `node_modules/<package>` can link back to the original project. The copy's change is never read. Breaking the file on purpose catches it; the message should suggest `--setup`.
- A lint or type check in the test command fails on an unused name and turns an unnoticed part into a noticed one. Use the test command alone, never the gate's whole list of checks.
- Undoing a null guard ends in `Cannot read properties of undefined`. That is a test noticing, not a load failure. Only "is not a function" and "is not a constructor", about a name whose declaration the change adds or removes, are inconclusive, and the two cases the scope gives under "Exports that go missing".
- In a project below the top of its repository, git prints some paths from the top and takes others from the project folder. Phase 17 met this twice. One test has such a project.
- A link that git tracks is copied as a link, and is never a part: writing through it would change the file it leads to, which can be the project's own.
- The built files under `scripts/` and `bin/` are in the diff of this repository. `.gitattributes` marks them as `linguist-generated`, and `git check-attr` reads that. Without it every part would be tried three times.
