---
name: allow
description: Owner decision to let phaseproof send a phase to an outside reviewer (a command-line AI or an HTTP model). Only the owner runs this.
argument-hint: "<provider> | --remove <provider>"
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" allow:*)
---

!`node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" allow $ARGUMENTS`

Report the lines above to the owner as they are, including where the provider points and what it will be able to see. If it was refused, say what is missing. Do not try to allow a provider another way, and do not edit the config to make one work.
