---
name: build
description: Stand-in skill for the golden test. Run /phaseproof:build, or ask /phaseproof:approve.
---

!`echo never`
Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" status`.
Read ${CLAUDE_PLUGIN_ROOT}/templates/scope.md.
Save its reply verbatim to `.phaseproof/reviews/phase-NN-code.md`.
Send the `phaseproof:builder` agent.
