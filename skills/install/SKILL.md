---
name: install
description: Owner decision to put the phaseproof write gate into another tool's project files (Codex CLI, GitHub Copilot CLI, Gemini CLI or Antigravity CLI). Only the owner runs this.
argument-hint: "codex | copilot | gemini | antigravity"
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" install:*)
---

!`node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" install $ARGUMENTS`

Report the lines above to the owner as they are, including the files it wrote and what that host cannot do. If it was refused, say what is missing. Do not install a host another way.
