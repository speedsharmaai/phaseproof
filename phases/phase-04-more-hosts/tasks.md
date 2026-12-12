# Phase 04 tasks

## 1 · Read each reference again, and save its examples

- [x] For each of the four tools, open its hook reference, confirm the event name, the config file and its place in a project, the fields of the message, and how a hook refuses
- [x] Save each example message under `tests/fixtures/hosts/<tool>/` with a small note file: page address, date read, anything the page leaves unclear
- [x] If a reference has changed since `_launch/research-1.0.md` was written, the page wins

**Check:** `tests/fixtures/hosts/` has a folder for each of the four tools, each with at least one write message, one shell message and a note file with an address and a date.

## 2 · The three adapters

- [x] `scripts/hosts/copilot.mjs`, `gemini.mjs`, `antigravity.mjs`, each exporting the same two functions as the Codex adapter
- [x] On each, every file under `.phaseproof/reviews/` is closed to the agent, and the first review is fetched by the script, as on Codex
- [x] Each maps that tool's file-write tools to paths and its shell tool to a command. A message it cannot read is allowed, as on Claude Code, except a file write whose path cannot be read, which is refused with a reason naming the tool, open or closed (a write to a guarded file could hide behind a key the adapter does not know)
- [x] Each answers in the form that tool documents as the strongest refusal (for Copilot CLI, exit code 2, because its docs say that wins over the printed answer)

**Check:** `node --test tests/hosts-docs.test.mjs` passes 3 cases per adapter (a code write refused before approval, the same write allowed after, a docs write allowed), 9 in total, from the saved example messages.

## 3 · Install and uninstall

- [x] `phaseproof install <host>` for each: write that tool's project hook config, add to an existing one without overwriting, record it in `approvals/hosts.json`
- [x] Print that tool's cautions at the end, and the line "built from the docs on <date>, not yet run on a live install"
- [x] `uninstall <host>` removes what is unchanged

**Check:** In a temp git repo, calling the script by its path, for each of the three: `install <host>`, then `uninstall <host>`, then `git status --porcelain` prints nothing.

## 4 · Recording a live session

- [x] `phaseproof hosts --record <host>`: owner-only, added to the list in `scripts/lib/owner.mjs`; installs a hook that appends each message it receives to `.phaseproof/cache/host-messages.jsonl` and allows everything; `--stop` removes it
- [x] Before saving, replace every string value longer than 40 characters, at any depth, with its length, and keep tool names, key names, numbers and shorter values, so a recording is smaller and still has to be read before it is pasted
- [x] An issue template, "My tool's hook messages", that asks for the tool's version and the recording

**Check:** With the Codex CLI (the one live tool on this machine besides Claude Code), `phaseproof hosts --record codex`, one headless run that writes a file, then `--stop`: the recording in `.phaseproof/cache/` has at least one message and no line longer than 2,000 characters, and `git status` shows nothing new, because `cache/` is kept out of git.

## 5 · The table and the docs

- [x] `hosts` table: the three at "built from the docs" with dates; Devin CLI and the six others at "not supported yet" with one-line reasons; Aider at "advisory"
- [x] README "Other tools": one row per tool with its level; three lines on how to help move a tool up a level
- [x] README "What it writes" and PRIVACY.md: the hook config file `install` writes for each of the three tools, and the recording `hosts --record` keeps in `cache/`, with what is trimmed from it
- [x] CHANGELOG 0.13.0

**Check:** `phaseproof hosts` prints 13 rows, each with a level, and the new ones (Devin too) show a date; `grep -c "hosts --record" PRIVACY.md` is at least 1.

## Traps in this phase

- Phase 03's reviews found, in the Codex adapter: a file header indented by spaces or tabs that was skipped; a post hook installed on shell calls only, so patch writes were never reported (the test called the hook directly and missed it); a context line that looked like a header. For each new adapter: read every path a write names after trimming, refuse what cannot be read while code is closed, install the after-hook on every write tool and not only the shell, and test through the matchers the installed config declares, not by calling the hook directly.
- Messages a non-Claude host shows must not name Claude, the Read tool, Write or Edit, or a `/phaseproof:` slash command. Route them through the adapter, as phase 03 does.
- Never use `.pathname` of a URL for a file path; use `fileURLToPath`. CI runs on Windows.

- Tools rename and merge fast. In December 2026 Cursor's documentation redirects to another product's, Windsurf's to another's, and Gemini CLI is being replaced by Antigravity. Never write an adapter from an older page or from memory.
- Field names differ in small ways that matter: `tool_name` on one tool, `toolName` on another, and one tool changes the casing of its messages depending on how the hook was declared. Read the field the fixture shows, not the one that seems likely.
- A tool that fails open on a timeout turns a slow hook into no gate. Measure the hook's time on a large repo and print it next to that tool's caution.
- A recording is a log of what an agent did in someone's repo. Trim before saving, not when sharing.
