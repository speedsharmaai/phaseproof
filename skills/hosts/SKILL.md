---
name: hosts
description: Owner decision to record the messages another tool's hooks receive, for an issue (hosts --record). Only the owner runs this.
argument-hint: "--record <tool> [--stop]"
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" hosts:*)
---

!`node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" hosts $ARGUMENTS`

Report the lines above to the owner as they are. Do not record a tool another way, and do not read or paste `.phaseproof/cache/host-messages.jsonl` anywhere; the owner reads it first.
