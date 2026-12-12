---
name: uninstall
description: Owner decision to take the phaseproof write gate out of another tool's project files (Codex CLI, GitHub Copilot CLI, Gemini CLI or Antigravity CLI). Only the owner runs this.
argument-hint: "codex | copilot | gemini | antigravity"
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" uninstall:*)
---

!`node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" uninstall $ARGUMENTS`

Report the lines above to the owner as they are, including anything left in place because it was edited. Do not remove a host another way.
