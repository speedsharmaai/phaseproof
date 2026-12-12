# 0003 - One judge, many host adapters

**Status:** Proposed · 2026-12-12

**Applies to:** scripts/hook.mjs, scripts/hosts/, scripts/lib/decide.mjs

## Context

phaseproof's gate is a hook that Claude Code runs before a file write. By late 2026 most coding agents have a hook at the same moment: the Codex CLI, GitHub Copilot CLI, Gemini CLI and its successor Antigravity, Devin CLI, Mistral's Vibe. Each sends a differently shaped message and expects a differently shaped answer.

The rules for what is allowed took nine releases and dozens of review rounds to get right: symlinks, letter case, hard links, locked tests, the records folder. Every earlier attempt to add a special case to them grew a bypass.

Some tools let a write through when a hook times out or when the project is not trusted. Several tools' documentation was moving or contradictory when this was written.

## Decision

The decision about a write is made in one place, for every tool.

An adapter does two small things: it reads that tool's message into "these paths are about to be written" or "this command is about to run", and it prints phaseproof's answer in that tool's format. It decides nothing.

The adapter is named on the command line when the hook is installed. Nothing is detected from the shape of the input.

Each tool is listed at one of three levels: tested on a live install, built from its published docs, or advisory (no blocking hook). The level, the date and the known ways it fails open are printed by `phaseproof hosts` and by `install`.

## Consequences

- A fix to the rules reaches every tool at once.
- Adding a tool is a file of about 40 lines and a handful of recorded messages.
- phaseproof will be honest about tools it cannot hold. A user on a tool with no hook gets reviews and the gate, and is told nothing blocks writes.
- Features built on Claude Code's other hooks are ported one by one. The shell guard goes to Codex in phase 03. The stop nudge and the session note stay Claude Code only for now.
- Adapters built from docs will be wrong sometimes. The level says so, and a user report with a recorded message is enough to fix one.

## Alternatives considered

- **A separate plugin per tool**: each could feel native, but the rules would be copied and would drift.
- **An MCP server instead of hooks**: every tool speaks MCP, but an MCP tool is something the agent chooses to call. It cannot stop a write the agent makes with its own file tool.
- **Detect the tool from the input**: saves one flag, and makes it possible for one tool's message to be judged as another's.
