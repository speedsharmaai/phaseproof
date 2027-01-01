---
name: quick
description: Small change, light process - one-screen scope, owner approval, build, one code review, gate. Use for fixes and small edits that touch a few files and no data model, auth, money or migrations. Bigger work goes through /phaseproof:phase.
argument-hint: "<what to change>"
---

Small change requested: $ARGUMENTS

Each agent runs on the model and effort set under `roles` in `.phaseproof/config.json`; `node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" roles` prints them, and the owner changes them there, never in a prompt. If an agent fails because its model is not available on the plan, do not retry it: tell the owner to run `node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" roles preset lean` and approve the phase again.

1. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" status`. Use the current phase number only if that phase has no folder yet. If it already has one (planned, approved or building), never create a second folder with the same number: the fix either waits until that phase passes its gate, or goes into that phase's scope and the owner re-approves.
2. Decide if this is really small: a few files, no new data model, auth, payments, deletes or migrations, nothing a user would need to relearn. If not, say so and use `/phaseproof:phase` instead.
3. Write `phases/phase-NN-<short-name>/scope.md` with exactly these lines and nothing more than the change needs. In scope.md each goes at the start of its own line, without a bullet:
   - `**Goal:** ...`
   - `**Done when:** ...` something you can observe
   - `**Check:** ...` the command or action that proves it
   - `**Gate runs:** ...` the same command, if it is one the gate can run itself
   - `**Touches:** ...` the files and folders this may change, a folder with its slash, or `any`
   - `**Used by:** ...` the files that depend on what changes, or `none`. For every id, format, field, table, event or route that changes, search for who reads it. A file that **Touches:** does not cover needs the reason it can stay, in brackets; with more than one file, give each its own bullet
4. Show the owner the scope in three lines and ask them to run `/phaseproof:approve NN --quick`. Only the owner decides a phase is quick; you cannot approve it.
5. After approval: make the change with tests, run the scope's **Check:** yourself and `node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" check`, then run `node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" facts --since` and `node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" affected`, and send `phaseproof:code-reviewer` the scope path, the Check output, that facts output if it lists any, the affected output if its entries have ids (if `affected` refuses, pass on what it said to the owner and review without a list), and the approval's `base` commit from `.phaseproof/approvals/phase-NN.json`. Save its reply verbatim to `.phaseproof/reviews/phase-NN-code.md` with the Write tool, and change no code after a passing review. One fix round at most, and run `affected` again before the new review, because a fix can change the list; if it still fails, run the `block` command and stop.
6. `node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" gate NN`, then `next`. Add a line to `docs/learnings.md` only if the review caught something worth remembering, ending with `(applies to: <files or folders>)`.
