# Learnings

What earlier phases taught. Read before planning or reviewing a phase.

## Phase 01 - roles and models

Probed on Claude Code 2.1.333 with a throwaway plugin and headless `claude -p` (6 runs on haiku).

- A subagent start reaches `PreToolUse` as tool name `Agent`, with `tool_input.subagent_type` (a plugin agent arrives as `<plugin>:<agent>`, for example `phaseproof:code-reviewer`), `description`, `prompt` and `run_in_background`. The input carries no `model` or `effort` unless the caller set one, and the hook's own top-level `effort.level` is the session's, not the subagent's. -> the role hook matches on `Agent` and reads `subagent_type`. (applies to: hooks/hooks.json, scripts/hook.mjs, scripts/lib/roles.mjs)
- Returning `hookSpecificOutput.updatedInput` with `model` set to an alias is honoured: the subagent ran on haiku although its file says sonnet (the run's model usage listed haiku only). -> the hook changes the call instead of refusing it, so the refuse-a-mismatch fallback is not built. (applies to: scripts/hook.mjs, scripts/lib/roles.mjs)
- `effort` in `updatedInput` is honoured too: the subagent's own tool calls arrive at the hook with `effort.level` `max` and `agent_type` `rprobe:pa`, where the agent file says `low`. -> effort is applied, not advice. (applies to: scripts/lib/roles.mjs, scripts/phaseproof.mjs)
- The hook's input has no `model` field on 2.1.333 (it arrives from 2.1.345), so the model that was asked for is the only record phaseproof can make. -> `roles-applied.jsonl` stores what the hook asked for, and the README says so. (applies to: scripts/lib/roles.mjs, scripts/lib/history.mjs, README.md)
- Returning `updatedInput` without a `permissionDecision` did not turn a call that would be refused into an allowed one: a `touch` that headless default mode denies was still denied with the hook on. The hook sets no `permissionDecision` for agent starts. Only one kind of prompt was tested; a prompt-free call cannot show it. -> never add `permissionDecision: allow` to the role answer. (applies to: scripts/hook.mjs, scripts/lib/roles.mjs)
