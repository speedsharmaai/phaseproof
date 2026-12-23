# Phase 15 - TypeScript, in small files

**Goal:** phaseproof's own code is TypeScript that a new contributor can read one small file at a time, under rules a machine checks. Nobody who uses phaseproof notices a difference.

**Done when:** On `main`, `src/` holds all of phaseproof's own code as `.ts` files with 0 `let`, 0 `var`, 0 `enum`, 0 `any`, 0 import cycles and 0 lint exceptions, checked in CI; the recorded outputs of 1.0.3 (every command and every hook answer in the golden test) are the same byte for byte, apart from the few values listed in section 1 of the tasks that differ on every run; a project approved with 1.0.3 passes its gate on the new version without approving again; line and branch coverage are no lower than at the start; the hook's median start-up is within 5 ms of the start on the same machine; and rebuilding the shipped files in CI changes nothing.

## Who this is for

The next person who opens the code, who may be the owner in six months. Today one function is 416 lines long and one file is imported by 38 others, so any change means reading a lot first.

It is not for users. If a user can tell this phase happened, something went wrong.

## Where the code stands

Measured on 2026-12-22, during phase 11. Phases 12 to 14 will move these numbers, so section 1 of the tasks measures them again.

| What | Today |
|---|---|
| Code | 71 files, 11,171 lines of plain JavaScript |
| Longest files | `stack.mjs` 748 lines, `phaseproof.mjs` 733, `stack-read.mjs` 529 |
| Longest functions | `scanStack` 416 lines, `runOnce` 139, `createFaults` 131 |
| `let` and `var` | about 300 lines |
| `catch` that drops the error | 131, of which 15 are empty |
| Import cycles | 2: project, providers and roles; decide, drift and first |
| Lines over 140 characters | 736 |
| Tests | 965 tests in 45 files, with 11 helper files; 50 of the 56 import from `scripts/` |
| Coverage | 97.7% of lines, 91.4% of branches, without the tests that need Docker |

## In scope

| Item | Notes |
|---|---|
| The rules | `docs/code-rules.md`: each rule, why it is there, and what enforces it. Written with this plan |
| Source in `src/` | One folder per feature, one public `index.ts` per folder, and a fixed order in which folders may import each other |
| Shipped files stay where they are | `scripts/hook.mjs`, `post.mjs`, `stop.mjs`, `session.mjs`, `phaseproof.mjs`, `scripts/lib/run-check.mjs` and `bin/phaseproof.mjs` keep their paths, and so does the data file `scripts/lib/empty.order`. They are built from `src/`, readable, not minified, and committed. See ADR 0010 |
| Tools in `tooling/` | TypeScript, the linter, the formatter and the bundler, with their own package file and lockfile. The root keeps no dependencies |
| A golden test | Runs the shipped files the way Claude Code and a terminal run them, and compares the answers with those recorded from 1.0.3 |
| All code converted | Folder by folder, with the strict rules on for a folder from its first commit |
| Tests in TypeScript | Last, after the code has stopped moving |
| CI | Type check, lint, import order and "the build matches the commit" on Linux; tests on all three systems, still including Node 20 |
| Docs | CONTRIBUTING.md, `phases/README.md`, the changelog, ADR 0010 |

## Out of scope

- New features, new commands, new messages, better wording. A bug found on the way goes into `WORKLIST.md` and is fixed in its own pull request, so a changed output always has one explanation.
- Raising the Node version users need. The shipped files keep running on Node 20 and up. Only people who change the code need Node 22.18 or newer, to run the build tools.
- `examples/` and `website/`. They are separate packages with their own reasons to look the way they do.
- Runtime libraries, including validation ones such as zod. phaseproof still ships with none.
- A public API. `src/` is internal and can change in any release.

**Removes tests:** none

**Proof:** none

**Changes behaviour:** none

**Locked tests:** tests/shipped.test.mjs

**Gate runs:** node --test tests/shipped.test.mjs

**Budget:** 80,000 lines, 500 files (as phaseproof counts them: added plus deleted lines outside the documents, so the old files going away, the new ones and the built files all count. Re-set after section 1: the golden test is about 9,700 lines, the old source 11,500 going and about the same again coming as source and twice as built files, and the rest is tests, the doorway and tooling)

## Decisions

- **Several pull requests, in order.** A diff of that size cannot be reviewed. Each pull request holds at most 1,000 new lines of source, not counting files that only moved or files the build wrote. Every one leaves `main` in a state that can be installed, because people install from `main`. `phases/README.md` says one pull request per phase; this phase is the named exception.
- **Two releases.** 1.0.4 goes out once the shipped files come from a build and no logic has changed. 1.0.5 goes out at the end. If building the files breaks someone's install, we want to hear it while there is only one possible cause.
- **Moving and changing are separate commits.** A pull request that moves code does not touch a test's expectations. A pull request that touches a test's expectations does not move code.
- **Tests get one doorway first.** The 56 files under `tests/` that import from `scripts/` are pointed at `tests/internals/` before anything moves. After that, moving a function means editing the doorway, and the test files stay as they were.
- **What may change in a test, and when.** Section 2: import lines, and the few places that name a source folder or start a helper program, which ask the doorway instead. A release: the pinned version and changelog lines, wherever a search for the old version finds them (today `sim-release` and `sim-drift`), in the release's own pull request. Section 10: file names, types, `let`, fixed waits, and how a fake Docker is handed over.
- **Five tests look at source text or file names, not behaviour:** one in `stack` that searches for a line of code, one each in `sim-faults`, `owner-only` and `docs` that read every source file, and one in `run` that expects names ending in `.test.mjs`. Each is replaced, in the pull request that converts what it looks at, by a check of the same thing in the new form, and the pull request says so. The reviewer breaks the rule it guards once to see it fail. No other expectation changes.
- **`let` is banned with no exceptions,** as the owner asked. We found no measurement showing that a total ban makes code better, and the common linters leave a gap for loops. The gain is that a value can be trusted from the line it appears on. The cost lands on the text scanners in the stack map and the shell reader, which are index loops today. They become a tokeniser plus small functions over tokens.
- **The ban covers its loophole.** `const state = { count: 0 }` followed by `state.count++` is a `let` in a costume. Assignment is off in `src/` altogether, outside the entry files that set the exit code.
- **Size limits are ours.** 200 lines a file, 40 a function, complexity 8. Respected authors disagree on such numbers and there is no hard evidence for any of them. They are here to start a conversation when a file grows, and the lint config is the one place to change them.
- **A dropped error stays dropped, but says so.** The hook deliberately lets a call through when phaseproof itself breaks. That is a promise, not carelessness. Each of the 131 places keeps its outcome and gets a name for it.
- **Reading a file gets stricter types, not stricter rules.** The new parsers accept everything the old code accepted, including unknown keys and records written by old versions. ADR 0008 promises that.
- **TypeScript 6.0, not 7.** The lint rules we need come from typescript-eslint, which on 2026-12-22 supports TypeScript below 6.1. Check again when the phase starts.
