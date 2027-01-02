# Phase 19 tasks

A draft, like the scope. The parts are kept from phase 18 so that nothing is lost.

## 1 · The gate, the skills, the reviewer

- [ ] `unnoticed.test` and `unnoticed.setup` in the config, signed only when they are there, printed by `approve` through `planNotes`, refused by it when they are not one command as text, and named by `configWhat` when they changed
- [ ] The record, written only by a run on the approval's base with the signed commands, and the gate's warnings from it
- [ ] `skills/build/SKILL.md` and `skills/quick/SKILL.md` run the command before the review when the key is there, and again after a fix. The build skill first hands the list to the builder once, as the scope says. Both run it with the longest timeout or in the background, as the build skill says of `proof`. `agents/code-reviewer.md` gets the section `## Unnoticed` in its reply, for the entries it was given, with the two rulings and the severity the scope gives. Outside reviewers are not sent the list, as in phase 17
- [ ] An approval made before 1.3.0 still passes its gate. The golden case "gate passes the stored project without approving again" shows it for an old one, and its recording does not change. A new test in `tests/unnoticed-gate-parts.test.ts` does it with an approval written by 1.1.0, kept as a fixture

**Check:** `node tooling/build.ts && node tooling/build.ts --tests && node --test .build/tests/unnoticed-gate.test.mjs .build/tests/unnoticed-gate-parts.test.mjs .build/tests/old-records.test.mjs` passes, with no edit to `tests/old-records.test.ts`. One test in `unnoticed-gate-parts` reads both skills and finds the command before the review and after a fix. `node --test --test-name-pattern="gate passes the stored project" tests/shipped.test.mjs` passes 1 test. And three live reviews: a small example under `/tmp` with a scope, a diff and a list of two unnoticed changes, one a clean refactor and one a wrong price, goes to the code reviewer of this branch as the build skill sends it. Each reply has `## Unnoticed`, rules on both entries, asks for a test for the price, and has no blocker that rests on the list alone. The three replies go into `progress.md`. If one misses it, say so to the owner before going on.

## 2 · Docs and release

- [ ] `docs/reference/` (config, files), the guide page of phase 18, PRIVACY.md, changelog, version 1.3.0 and the release pins

**Check:** `npm test` passes, and `progress.md` shows the gate's warnings on this phase.
