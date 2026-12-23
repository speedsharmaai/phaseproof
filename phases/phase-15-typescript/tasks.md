# Phase 15 tasks

The sections are done in order. Sections 1 to 3 are one pull request each, and each release is one of its own. Sections 4 to 9 are as many pull requests as it takes to keep each under 1,000 new lines of source. Before every merge: `npm test`, the lint and build checks, and a code review that passes.

"The golden test" is `tests/shipped.test.mjs`. From section 1 on, neither it nor its recordings in `tests/fixtures/shipped/` are edited in this phase. phaseproof is not run on its own repository, so no gate enforces that. The code reviewer of every pull request checks that both are unchanged.

## 1 · Write down how it behaves today

- [x] Branch from the released 1.0.3 and measure again: files, lines, longest functions, `let` count, dropped errors, coverage of lines and branches, and the hook's median start-up over 25 runs. Save the numbers in `docs/learnings.md` under this phase, and set the budget in scope.md from them
- [x] `tests/shipped.test.mjs`: start the shipped files as separate processes, the way Claude Code and a terminal do, and compare exit code, output, error output, files written, and the arguments and input given to the fake `docker` and reviewer programs, with recordings in `tests/fixtures/shipped/`. It imports nothing from phaseproof and stays plain JavaScript, so it runs on Node 20 with no build
- [x] Commands covered: every command in the help text, each with a normal case and a refused one. `sim` and `proof` run against a fake `docker` program placed first in `PATH`, on Linux and macOS only, because phaseproof refuses a `.cmd` there and Windows cannot start a script. `--online` needs a real terminal, so its recorded case is the refusal
- [x] Hooks covered: all four hook files with allowed, refused, broken and empty input, for each of the five tools phaseproof supports
- [x] An approved project, made with 1.0.3 and stored as files: one phase closed, one approved and open, roles set, one outside reviewer allowed. The test sets it up as a git repository with fixed dates, names and line endings, so its commit ids are the same on every machine
- [x] Masked: times, durations, temporary paths, the plugin's own folder, the Node version that `doctor` prints, and the random ids of simulation runs, in text and in file names; and hashes made from any of those. Known today: the simulation's project name, the report id, the approval's hash in the proof record, the chain of outside reviews in `providers.json`, and what `install` records about the config it wrote. A hidden hash is named after the form and file it was made from. Also masked: the port of the server the test itself opens, for the door or a reviewer, and no other port; and the folder a reviewer's reply is written to. A random id that two cases share fails the test. The line `doctor` prints on a full disk is taken out, only when the test finds less than 6 GB free; it is the one mask that may match nothing. This section may add to the list; after it is merged, the list is closed. A value that appears twice gets the same mask twice, so a mix-up still shows. A list in the test says which recordings use which mask, and a mask that matches nothing there fails
- [x] The test sets the whole environment of each process itself: `PATH` with only git, Node and the fakes, a home folder of its own, and no provider keys. Otherwise `providers` and `doctor` describe the machine

**Check:** `node --test tests/shipped.test.mjs` passes on Linux, macOS and Windows with Node 20 and 22. Changing one word of one refusal message in `scripts/lib/decide.mjs` makes it fail, and undoing that makes it pass.

## 2 · One doorway for the tests

- [x] `tests/internals/`: one small file per module the tests use today, each passing on what that module exports. When a later section changes how a function is called, the doorway keeps the old call working, so the tests do not notice
- [x] Point the 56 files under `tests/` that import from `scripts/` at the doorway
- [x] Two things the doorway also answers: where the source folder is, for the four tests that read source files (`sim-faults`, `stack`, `owner-only`, `docs`); and which file to start for a helper program such as `tests/fixtures/cli-child.mjs` or `tests/e2e/prepare-example.mjs`

**Check:** `git diff --stat` for this pull request shows changes only under `tests/`. Outside `tests/internals/`, the only changed lines are imports, the source folder in those four tests, and the places that start a helper program. Searching `tests/` for imports from `scripts/` finds them only in `tests/internals/`. The number of passing tests is the same as before.

## 3 · The build, with no change in logic

- [x] `tooling/`: `package.json` with exact versions, `pnpm-lock.yaml`, install scripts off, and Dependabot turned on for the folder. TypeScript 6.0, typescript-eslint, ESLint, Prettier and esbuild. Read each new package's install script before the first install
- [x] `tooling/build.ts`: one readable bundle per entry point, at today's paths, with line endings fixed to LF and an opening comment naming the source and the build command, below the `#!` line in `bin/`
- [x] Move `scripts/lib/`, `scripts/hosts/` and the entry files to `src/`, still as JavaScript, in a commit that only moves. Two files keep their shipped place: `scripts/lib/empty.order`, which git reads, and `scripts/lib/run-check.mjs`, which is started as a program and is built like the entry files. The two JSON tables are imported, so they end up inside the bundle
- [x] `main` moves out of `phaseproof.mjs` into a file that starts nothing. `scripts/phaseproof.mjs` and `bin/phaseproof.mjs` each become an entry file that calls it, the second with `shortName`. The logic of `hook`, `post`, `stop` and `session` moves out the same way, because tests import functions from them. Only then does the "was I started directly" check go: inside a bundle it is true for every file. Helper programs that tests both import and start, such as `prepare-example.mjs`, get a small start file of their own
- [x] `src/phase/io/plugin-files.ts`: the one place that knows where the plugin's own folder is. `agents/`, `templates/`, `empty.order` and `run-check.mjs` are found through it. It walks up until it finds the folder with `.claude-plugin/`, because the same code runs from `scripts/`, from `bin/` and from `.build/tests/`. Several files count folder levels for themselves today
- [x] Tests are bundled too, one file each, into `.build/tests/`, which git ignores, and so are the helper programs they start. The doorway now names the built copy of those. `npm test` builds them, runs them with `node --test`, and says how to install `tooling/` when it is missing. `npm run test:built` only runs what is already built, so it works on Node 20. A test's own location still points at its source file, because about 30 test files find their fixtures that way
- [x] `npm run coverage`: coverage of the bundled tests, mapped back to `src/` through source maps, with the numbers from section 1 in `tooling/coverage.json` as the floor. If Node's own coverage cannot follow the maps, use c8, in `tooling/`
- [x] `tooling/tsconfig.json` with the strict options from `docs/code-rules.md`, and `allowJs` on until section 9
- [x] CI: one Linux job for types, lint, coverage and "build again and compare". Import order joins it in section 4. The Docker job builds first and runs the two built test files. The test matrix keeps Node 20 and 22 and gains 24. Each leg builds the tests with Node 24, switches to the version under test, and runs `npm run test:built`. `ci-ok` waits for all of it
- [x] `.gitattributes`: built files are `text eol=lf` and marked as generated
- [x] CodeQL keeps reading the source and leaves out the built files, so nothing is reported twice. Confirm that it still reports a problem planted in `src/`
- [x] The lines in `docs/learnings.md` and the ADRs that are bound to files under `scripts/` are bound to the new paths. Later sections do the same for what they move
- [x] `phases/README.md` rule 1, CONTRIBUTING.md and the changelog say how to build
- [x] The test in `owner-only` that reads every source file looks in `src/`, and still finds the names it looks for
- [x] Release 1.0.4, as a pull request of its own

**Check:** The golden test passes unchanged. With an empty npm cache on Node 20, `npx --yes github:speedsharmaai/phaseproof gate` passes in a copy of the approved project from section 1 and does not say that tests "were not compared", and the cache holds none of the packages in `tooling/`. `bin/phaseproof.mjs approve` and `allow`, started without a terminal, are refused, print their answer once and write nothing. A fresh install of the plugin in Claude Code refuses a write in a project whose phase is not approved. The hook's median start-up is within 5 ms of the number from section 1. Editing a built file by hand makes CI fail.

## 4 · The bottom: `kernel/` and `phase/`

- [ ] `kernel/`: results, text, tokens, paths, hashing, redaction of a text given a list of secrets; and under `kernel/io/` files, git, processes, the clock and the environment
- [x] `tooling/check-graph.ts`: reads the bundler's list of imports and runs in CI, and fails on a cycle, an import that goes up, an import that skips a folder's `index.ts`, or a forbidden folder name. The bundler does not list type-only imports, so those are read from the source
- [x] Strict lint for every converted folder from its first commit. Folders that are still JavaScript are listed in one array in the lint config, and the list only gets shorter
- [x] `project.mjs` is split into scope, approval, config, state and locks. The old file stays as a list of re-exports while its 38 users move over, and goes away with the last one
- [x] Roles and providers move in. The first import cycle ends here: both take the values they need instead of importing the project
- [x] The list of supported tools and where each keeps its config moves here from `install.mjs`, because the gate, the drift check and the installer all need it
- [x] Parsers for config, state, approval, roles and providers. Each has a test with a record from 0.4, 0.9 and 1.0.2, taken from the fixtures and the git history

**Check:** The golden test passes. `node tooling/check-graph.ts` reports 0 problems for the converted folders, and reports one when a file in `kernel/` is made to import from `phase/`.

## 5 · The gate and the hooks: `gate/` and `hosts/`

- [ ] `gate/`: may this write happen, what drifted since approval, locks, edits, the shell reader, the test guard, checks, the budget
- [ ] The second import cycle ends: "is this file a document" moves to `phase/`, so the drift check no longer needs the gate
- [ ] The gate returns a reason as data. How a tool words it is the job of `hosts/`; today the gate imports Codex's wording
- [ ] The shell reader becomes a tokeniser and functions over tokens. Before changing it, collect every command in the tests and in the golden recordings into one table of command and verdict, and run old and new against it
- [ ] The hook's promise gets a name and a test each: a broken config, a missing folder, unreadable input and an exception inside the gate all give the same answer they give today
- [ ] `sim init` prints the gate's reason, and `sim/` sits below `hosts/`. It returns the reason, and the command prints it with the wording from `hosts/`. Until section 7 the old call is kept working by a small function next to `sim init`

**Check:** The golden test passes. Old and new shell readers agree on every row of the table and on 10,000 generated commands. The hook's median start-up is still within 5 ms of section 1.

## 6 · `stack/` and `reviews/`

- [ ] `scanStack`, 416 lines, becomes one function per source: compose files, package manifests, env key names, API descriptions, code. Each returns findings; one function joins them
- [ ] The YAML reader and the source reader work on tokens and lines, not on an index. Both are timed on the largest fixture and on a 2 MB file, before and after
- [ ] The test in `stack` that searches for a line of source is replaced by one that checks the same thing: `related` has one caller
- [ ] `reviews/`: briefs, verdicts, outside reviewers, facts, history

**Check:** The golden test passes. The stack map for each project in `tests/fixtures/stacks`, for both examples and for this repository is the same as the one 1.0.4 writes. The 2 MB file takes no more than twice as long as before, and does not run out of stack.

## 7 · `sim/`

- [ ] Four folders inside it: environment, scenarios, compare, browser
- [ ] Finding the project's secrets (`collectSecrets`) moves here from `proof/`, because a run needs it before there is a report
- [ ] `runOnce`, `createFaults` and `simUp` are split so that each step of a run is a function with a name
- [ ] The Docker client is handed to the functions that use it. Today 12 files under `tests/` swap it by setting a variable inside the module (`useDocker`). The doorway keeps `useDocker` for them and passes the client on
- [ ] The test in `sim-faults` that reads every `.mjs` file under `sim/` reads `.ts` files instead. Left alone it would find none and pass
- [ ] Stopping: one function creates what is needed to stop a run, and hands it on. The variables at the top of `signals.mjs` go

**Check:** The golden test and the two Docker test files pass. In a prepared copy of `examples/orders`, `sim compare` gives the same verdict for every scenario as 1.0.4. Pressing Ctrl-C in the middle of a run leaves 0 containers and 0 networks behind, three times out of three.

## 8 · `proof/` and `closing/`

- [ ] Reading the run record, choosing what to show, redacting, drawing the page and writing it are five steps, each a folder or file of its own. Only the first and the last touch the disk
- [ ] The page is drawn through one function that escapes everything. Page text has its own type, and only that function can make it
- [ ] `closing/`: the rules for approving a phase and for closing it, which are inside `phaseproof.mjs` today. They need the reviews and the proof record, so they sit above both

**Check:** The golden test passes. For a recorded run of each example, the report folder is the same byte for byte as the one 1.0.4 writes, with the masks from section 1. The planted secret appears 0 times.

## 9 · `install/`, `cli/` and the entry files

- [ ] One file per command in `cli/`. A command returns what to print and an exit code; only the entry file prints. Long runs report progress through a function they are given
- [ ] `phaseproof.mjs`, 733 lines, ends as a table from command name to function
- [ ] `doctor` becomes a list of checks with one shape
- [ ] The list of unconverted folders in the lint config is empty and is removed, together with `allowJs`

**Check:** The golden test passes. Searching `src/` for `.mjs` and `.js` files finds none. Type check, lint and graph check pass on all of `src/`.

## 10 · The tests

- [ ] Rename each test file to `.ts` in a pull request that changes nothing else, so git still sees a move after the squash merge. Types come in the next ones. `tests/shipped.test.mjs` stays as it is
- [ ] The doorway goes. Tests import a folder's `index.ts`, or the file they test, and hand a fake Docker over as a value
- [ ] `let` and fixed waits go from the tests. No expected value changes, apart from the file ending that `run.test` looks for
- [ ] Files named after a version (`v04` to `v09`) are renamed after what they test
- [ ] `tooling/planted-bugs.ts`: twelve deliberate bugs, one at a time: six in the gate, three in the shell reader, three in redaction. Each must make at least one test fail. It runs in CI once a week and by hand, not on every pull request
- [ ] Try Stryker with Node's test runner for two hours at most. If it works, note how; if not, note that. The planted bugs do the job either way

**Check:** The number of tests is at least the number from section 1. `node tooling/planted-bugs.ts` prints 12 of 12 noticed. Coverage of lines and branches is at or above section 1.

## 11 · Finish

- [ ] CONTRIBUTING.md: set up, change, build, test, in under a page, tried in a fresh clone
- [ ] A test reads `docs/code-rules.md` and the lint config, and fails when a rule marked "Lint" in one is missing in the other
- [ ] `phases/README.md`, ADR 0010 and `docs/learnings.md` are up to date
- [ ] Changelog: "No change for users. The source is now TypeScript." Release 1.0.5

**Check:** The commands behind scope.md's "Done when" are run on `main` after the last merge, and their output is in the release notes' pull request. A project approved with 1.0.3 is upgraded through Claude Code's own plugin update and passes `gate` without a new approval.

## Traps in this phase

- **A bundled entry file runs its neighbours.** `isMain(import.meta.url)` is true for everything inside one bundle. If `bin/` carried `phaseproof.mjs` inside it, every command would run twice, and the second time without the rule that `approve` needs a terminal. An agent could then approve a phase. That is why no entry file imports another.
- **`import.meta.url` moves.** After bundling it points at the shipped file, not the source. Everything that finds a file next to itself goes through one function.
- **Root script names.** npm downloads dev dependencies for a git install when the root has a script named `build` or `prepare`, among others. The root has neither, and no dev dependencies.
- **Line endings.** The build check compares bytes. A Windows checkout with CRLF fails it for no reason, so it runs on Linux only.
- **`let` hides in other shapes.** A list with one item used as a variable, a `Map` with one key, a generator that counts. The linter does not see these; the reviewer is told to look.
- **`reduce` that copies.** `[...list, item]` on every step is slow on a long list. Fill a local list instead.
- **Fixing things on the way.** The temptation is strongest where the code is worst. A fix inside a move cannot be reviewed. Write it in `WORKLIST.md`.
- **A stricter parser is a breaking change.** An old approval with an unexpected key would close someone's code after an upgrade.
- **Running out of steam halfway.** After any section, `main` works and is better than before. If the phase has to stop, it stops at a section's end, and scope.md says which folders are left.
