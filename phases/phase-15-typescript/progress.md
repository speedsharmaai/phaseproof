# Phase 15 progress

## Section 2: one doorway for the tests

- `tests/internals/` mirrors `scripts/`: one file per module, with named re-exports of what the tests use. A test that needs one more name adds it there.
- `tests/internals/paths.mjs` answers where the source is and which file starts a helper program.
- `tests/doorway.test.mjs` fails when a test reaches into `scripts/` again. It reads quoted relative paths, so a path put together with `join` gets past it.
- 56 files imported from `scripts/`, not the 50 in the plan, which was counted before phases 12 to 14.
- For section 3: the `sim.json` keys test in `tests/docs.test.mjs` also reads every source file under `scripts/lib`. The plan does not list it, so it is unchanged here.
