# Phase 18 tasks

Before the docs review of this phase, move `unnoticed.test.ts` from this folder to `tests/`. It waits here because `npm test` runs every test in `tests/`, and these fail until the phase is built.

## 1 · Is it worth building?

- [ ] A rough script outside the repository: split a commit into parts, undo each in a copy, run the tests, sort the results. It is thrown away afterwards
- [ ] Name at least 6 open-source projects in `progress.md` before the first run: TypeScript or JavaScript, one package, and a suite under 60 seconds, with at least one each on Vitest, Jest and `node --test`
- [ ] Pick 20 commits by rule, not by result: the most recent ones that touch both source and tests, without merges. 10 of them carry a coding agent's name in a commit trailer
- [ ] Each project goes into its own empty folder. Read its `package.json` scripts and test setup before running anything, and install with `--ignore-scripts`
- [ ] Record for every part: project, commit, `file:line`, result, seconds. For every unnoticed one: the wrong behaviour that would ship, or why no test is needed
- [ ] Read the failure output of every "noticed" part and count those that were really a load failure. They become test cases for section 3
- [ ] For every unnoticed part that looks worth a question, one sentence on the wrong behaviour that would ship, for the owner to judge
- [ ] Put the table and the three numbers of "The line" into `progress.md`

**Check:** `progress.md` holds 20 commits, every part with its result, and the three numbers beside their limits, with the owner's ruling on the first one. Show the owner and wait. If all three hold, go on. If not, stop here.

## 2 · Splitting and undoing

- [ ] A folder `src/unnoticed/` between `affected/` and `sim/`, since it uses the base from `affected/`, added to the order in `docs/code-rules.md` and the graph check
- [ ] Parts from a diff without context lines: where each starts and ends in the new file, and what stood there before. A block is split around each new function or method, as the scope says
- [ ] A new function or method is emptied, and an arrow function without braces returns `undefined`. If its end cannot be found, its lines are undone like any other part
- [ ] Skip comments and formatting by comparing tokens; skip types with Node's own type stripping where it exists
- [ ] Leave out test files, docs, lockfiles and generated files
- [ ] New and renamed files, and the count of deleted ones; Windows line ends; a file with no newline at the end

**Check:** The unit tests pass, and for every part found in the 20 commits of section 1, undoing it and putting it back gives the original file byte for byte.

## 3 · Running and judging

- [ ] The copy: the files git tracks and the untracked ones it does not ignore, as they are on disk, with a real `node_modules` folder that holds one link per package, and without the caches in it (`.vite`, `.cache` and the like). With `--setup`, nothing is linked and the command runs instead
- [ ] A runner of its own around `scripts/lib/run-check.mjs`, which already stops a whole process tree. Not `runChecks`: that one keeps the last 20 lines of output, blocks while it waits, and takes no environment. This one keeps the output up to 64 MB, waits without blocking so that Ctrl-C is handled, sets `CI=1` and removes `NODE_TEST_CONTEXT`
- [ ] In this order: two runs before anything is undone, each file broken on purpose, the loaded files all at once, then each part
- [ ] Judge a failure from the whole output: load failures of Node, Vitest and Jest, `error TS` from the compiler and a failed esbuild build are inconclusive, a run past its limit is inconclusive, everything else is noticed. One recorded output per runner and kind of failure as a fixture
- [ ] The two warnings on the command: a linter or type checker in the `npm test` script, and any step of the command whose load failures it cannot read, by name. `npm test` and `npm run` are followed into `package.json`
- [ ] The time limit, and removal of the copy after success, failure, Ctrl-C and a closed terminal
- [ ] One line when the tests report skipped tests, because a change only they cover looks unnoticed

**Check:** The unit tests of this section pass. One of them starts a run as its own process, sends it SIGINT while the tests are running, and finds the copy gone. Another reads the "noticed" outputs of section 1 that were really load failures, and each comes out as inconclusive.

## 4 · The command

- [ ] `phaseproof unnoticed` with its options, in the usage text and in `docs/reference/commands.md`. Record the help text again, and add a working and a refused golden case for the command. Compare the recording before and after: nothing but these lines may differ
- [ ] Results in this order: unnoticed, not loaded, inconclusive, not tried, then one line of counts. Each entry has `file:line` and its first lines of code
- [ ] Exit code 0 when it ran, whatever it found; 1 when it refused
- [ ] Every refusal says what to do next

**Check:** `node --test --test-skip-pattern="^gate:" .build/tests/unnoticed.test.mjs` passes (Node 22 or newer). After the branch is pushed, in fresh clones of two projects from section 1, one on Vitest and one on Jest, with no `.phaseproof/`, `npx github:speedsharmaai/phaseproof#feat/unnoticed-changes unnoticed HEAD~1` prints the result, and so does the command without `HEAD~1` after that commit is moved to a branch of its own. `git status --porcelain` is empty before and after, and no file under `node_modules` is newer than the start of the run, in both.

## 5 · The gate, the skill, the reviewer

- [ ] `unnoticed.test` and `unnoticed.setup` in the config, signed only when they are there
- [ ] The record, written only by a run on the approval's base with the signed commands, and the gate's warnings from it
- [ ] `skills/build/SKILL.md` runs the command before the review when the key is there; `agents/code-reviewer.md` rules on each entry it was given. Outside reviewers are not sent the list, as in phase 17
- [ ] An approval made with 1.0.6 still passes its gate

**Check:** All of `tests/unnoticed.test.ts` passes, and so does `tests/old-records.test.ts` with no edit to it.

## 6 · Docs and release

- [ ] README: the command and a real result on the first screen, above the install steps, with a link to revertest
- [ ] A guide page, `docs/guide/find-unnoticed-changes.md`: what each result means, what to do with it, how to name a quick test command. Add it to the list of guides in `tests/docs.test.ts`, and change the number of pages in `website/tests/docs-pages.test.mjs` from 16 to 17
- [ ] `docs/reference/` (commands, config, files, what it runs and sends), `docs/guide/what-the-gate-cannot-stop.md`, PRIVACY.md
- [ ] Use it on this phase's own diff with a quick test command, and put the result in `progress.md`
- [ ] Changelog, version 1.2.0 and the release pins

**Check:** `npm test` passes. In `website/`, `pnpm install --frozen-lockfile --ignore-scripts` and `pnpm build` succeed with the new page in the sidebar, and then `node --test website/tests/built.test.mjs website/tests/landing.test.mjs website/tests/docs-pages.test.mjs` passes from the root, as `docs-check.yml` runs it. And `progress.md` shows the command's output on this phase.

## Traps in this phase

- `node --test` started from inside a node test run sees `NODE_TEST_CONTEXT` and skips everything with exit code 0. Every part would look unnoticed. Remove the variable for the command. The locked test that uses `node --test` covers this, because it is itself started by one.
- Without `CI=1`, Vitest and Jest write new snapshots, so a test can pass by recording the wrong answer.
- Test runners keep caches keyed by path and time. Undoing a part and putting it back within the same second can leave the old result in the cache. Write each version with a new modification time.
- In a workspace, `node_modules/<package>` links back to the original project. The copy's change is never read. Breaking the file on purpose catches it; the message should suggest `--setup`.
- A lint or type check in the test command fails on an unused name and turns an unnoticed part into a noticed one. Use the test command alone, never the gate's whole list of checks.
- Undoing a null guard ends in `Cannot read properties of undefined`. That is a test noticing, not a load failure. Only a name the undone part declares makes a TypeError inconclusive.
- The built files under `scripts/` and `bin/` are in the diff of this repository. `.gitattributes` marks them as `linguist-generated`, and `git check-attr` reads that. Without it every part would be tried three times.
