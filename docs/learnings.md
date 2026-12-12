# Learnings

What earlier phases taught. Read before planning or reviewing a phase.

## Phase 01 - roles and models

Probed on Claude Code 2.1.333 with a throwaway plugin and headless `claude -p` (12 runs on haiku).

- A subagent start reaches `PreToolUse` as tool name `Agent`, with `tool_input.subagent_type` (a plugin agent arrives as `<plugin>:<agent>`, for example `phaseproof:code-reviewer`), `description`, `prompt` and `run_in_background`. The input carries no `model` or `effort` unless the caller set one, and the hook's own top-level `effort.level` is the session's, not the subagent's. -> the role hook matches on `Agent` and reads `subagent_type`. (applies to: hooks/hooks.json, scripts/hook.mjs, scripts/lib/roles.mjs)
- Returning `hookSpecificOutput.updatedInput` with `model` set to an alias is honoured: the subagent ran on haiku although its file says sonnet (the run's model usage listed haiku only). -> the hook changes the call instead of refusing it, so the refuse-a-mismatch fallback is not built. (applies to: scripts/hook.mjs, scripts/lib/roles.mjs)
- `effort` in `updatedInput` is honoured too: the subagent's own tool calls arrive at the hook with `effort.level` `max` and `agent_type` `rprobe:pa`, where the agent file says `low`. -> effort is applied, not advice. (applies to: scripts/lib/roles.mjs, scripts/phaseproof.mjs)
- The hook's input has no `model` field on 2.1.333 (it arrives from 2.1.345), so the model that was asked for is the only record phaseproof can make. -> `roles-applied.jsonl` stores what the hook asked for, and the README says so. (applies to: scripts/lib/roles.mjs, scripts/lib/history.mjs, README.md)
- A hook that returns `updatedInput` does not override the user's permission rules: with `permissions.deny` on `Agent(rprobe:pa)` passed by `--settings`, the agent start was refused with and without the hook changing the call (the rule was proven to bite in the run without the hook). An `ask` rule written the same way did not match in either run, so a prompt that would have appeared is untested. A `touch` that headless default mode denies stayed denied with the hook on, but that was the sensitive-file guard and shows little. The hook sets no `permissionDecision` for agent starts. -> never add `permissionDecision: allow` to the role answer. (applies to: scripts/hook.mjs, scripts/lib/roles.mjs)
- The role hook writes its record line when it answers, before Claude Code applies permission rules, so an agent start that a deny rule then refuses still leaves a line in `roles-applied.jsonl`. -> read the record as starts asked for, not starts that ran. (applies to: scripts/lib/roles.mjs, scripts/lib/history.mjs)
