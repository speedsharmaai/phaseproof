---
title: Hosts
description: "The coding tools phaseproof works in, and which of them have been tested live."
order: 6
---

# Hosts

A host is the coding tool the agent runs in. `phaseproof hosts` prints this list with what to watch for on each.

There are three levels, and nothing is called supported because it ought to work. "Tested live" means it was run on a real install. "Built from the docs" means the adapter was written from the tool's published hook reference and has not been run on the tool.

## Hosts tested live

| Tool | Level | What `install` writes |
|---|---|---|
| Claude Code | tested live | the plugin's own hooks |
| Codex CLI | tested live (0.160) | `.codex/hooks.json` |

## Hosts not tested live

Stability: may still change in 1.x.

| Tool | Level | What `install` writes, or why there is none |
|---|---|---|
| GitHub Copilot CLI | built from the docs (read 2026-12-13) | `.github/hooks/phaseproof.json` |
| Gemini CLI | built from the docs (read 2026-12-13) | `.gemini/settings.json` |
| Antigravity CLI | built from the docs (read 2026-12-13) | `.agents/hooks.json` |
| Devin CLI | not supported yet | its hook reference prints no file-write message and does not name the keys of its write, edit and apply_patch tools |
| Mistral Vibe | not supported yet | its docs call the hook `pre_tool`, a release note calls an experimental one `before_tool` |
| Cursor | not supported yet | its hook docs redirect to other products |
| Windsurf | not supported yet | its hook docs redirect to other products |
| Cline | not supported yet | two config formats disagree |
| Roo Code | not supported yet | two config formats disagree |
| opencode | not supported yet | an open bug in how its hooks see subagent calls |
| Aider | advisory | it has no hook that can refuse a write, so reviews and the gate work and nothing blocks |

See [other tools](../guide/other-tools.md) for installing one.
