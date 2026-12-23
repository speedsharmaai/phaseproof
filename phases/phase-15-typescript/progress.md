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
