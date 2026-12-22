---
name: proof
description: Run the phase's simulation compare and write the proof report a manual tester can open, then tell the owner the verdict, the path and each failed case. Use when the user asks for proof of a phase, a test report, or something a tester can check.
---

1. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" proof`. It runs every scenario three times (the old code twice, the new code once), so it takes minutes: give the Bash call its longest timeout, or run it in the background and wait for it. Add `--zip` when the owner wants one file to send, and `--out <folder>` only for a folder the owner named.
2. If it refuses before running (the phase is not approved, Docker is not running, `sim/` changed since approval), say what it said and stop. Do not work around it: the owner decides.
3. Tell the owner, in this order: the verdict it printed (PASSED, FAILED or INCOMPLETE, and NOT SEALED when it says so), which scenarios did not run, anything it says was skipped when hiding secrets, the path to `index.html`, and one line for each case that did not pass, with the reason it printed. Nothing else unless they ask.

The report is in `.phaseproof/proof/`, which only the script writes. Never edit it, and never edit a scenario or a noise rule to turn a failed case into a passed one. It hides secrets it can recognise in text; it cannot see inside screenshots or videos, so say that the owner should look before sending it on.
