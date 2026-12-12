# Phase 04 - more hosts, from their docs

**Goal:** Users of four more coding agents can install phaseproof's write gate, and are told honestly that it was built from each tool's published hook format and has not yet been run on a live install.

**Done when:** For GitHub Copilot CLI, Gemini CLI and Antigravity CLI, the adapter refuses a code write before approval, allows it after, and allows a docs write, when fed the example hook messages from each tool's own reference, routed through the matcher its installed config declares (9 cases, all passing); `install <host>` and `uninstall <host>` for each leave `git status` clean; `phaseproof hosts` shows the three as "built from the docs" with the date read, and Devin CLI as "not supported yet" with the reason.

## Who this is for

Someone on a team that uses one of these four tools, who would otherwise read "Claude Code and Codex only" and leave. They get a working starting point and a clear way to report what differs on a real install.

## In scope

| Item | Notes |
|---|---|
| Four adapters | Copilot CLI, Gemini CLI, Antigravity CLI, Devin CLI. Each about 40 lines: read that tool's message, print phaseproof's answer in its format |
| Fixtures from the docs | The example messages from each tool's hook reference, saved with the page address and the date |
| `install` and `uninstall` for each | Writes that tool's project hook config only. Uses the protection and the record built in phase 03 |
| What each tool cannot do | Printed by `install` and shown in `hosts`: Copilot CLI lets a write through when a hook times out; Antigravity's headless mode exits 0 after a refusal; Gemini CLI is being replaced by Antigravity |
| Not supported, with reasons | Cursor, Windsurf, Cline, Roo Code, opencode and Mistral Vibe stay in the table as "not supported yet", each with the reason found in December 2026 |
| Advisory tools | Aider has no hook that can refuse a write. It is listed as advisory: reviews and the gate work, nothing blocks |

## Out of scope

- Skills and instruction files for these four tools. Hook only. The owner drives phaseproof's commands from a terminal.
- The shell report on these tools.
- Claiming any of the four works. The level says "built from the docs" until someone runs it live.
- Recording a live session's hook messages (`hosts --record`). It was built during this phase and removed after three code reviews: each round found it leaking short secrets, leaving or deleting config files, or trusting a record an agent could rewrite from the shell. A user of one of these tools who wants to help can paste one hook message by hand into the issue template; recording comes back only if someone asks for it.

**Removes tests:** none

**Locked tests:** tests/hosts-docs.test.mjs

**Gate runs:** node --test tests/hosts-docs.test.mjs

**Budget:** 1,400 lines, 24 files (code and tests together, as phaseproof counts them, fixtures included; re-set after phases 01 to 03)

## Decisions

- Support is stated in three honest levels: tested on a live install, built from the docs, and advisory. Nothing is called supported because it ought to work.
- These four were chosen because each has a published hook that runs before a write and can refuse it, and each reference could be read directly in December 2026. The six left out failed that test: redirects to another product's docs, two formats that disagree, or an open bug about calls made by subagents.
- Two of the four also read Claude Code's own hook settings from a repo. phaseproof does not rely on that. It writes each tool's own config with its own adapter named, so one tool's message is never judged as another's.
- This phase is small on purpose and can be dropped without touching anything else. If phase 03 slips, 0.13 ships without it.
- Devin CLI was planned as a fourth tool and left out during the build: its hook reference names no fields for the messages its write tools send and prints no example of one. An adapter built on guessed field names would be invented, not built from the docs. It is listed as "not supported yet"; a Devin user can paste one real hook message into the issue template so it can be added.
