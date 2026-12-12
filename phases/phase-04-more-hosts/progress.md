# Phase 04 progress

**Status:** complete · verified 2026-12-13 (after the rebase onto origin/main)

## Definition of done

- [x] For Copilot CLI, Gemini CLI and Antigravity CLI, the adapter refuses a code write before approval, allows it after, and allows a docs write (9 cases, all passing)
- [x] `install <host>` and `uninstall <host>` for each leave `git status` clean
- [x] `phaseproof hosts` shows all three as "built from the docs" with the date the reference was read; Devin CLI is "not supported yet", dated, with its reason

## Verification transcript

Section 1: `tests/fixtures/hosts/` has `copilot`, `gemini`, `antigravity` and `devin`, each with `messages.json` and `note.md` (page address, date read 2026-12-13, what is unclear). The three built tools have a code write, a docs write and a shell message; Devin has the one shell message its reference prints.

Sections 2 and 3: `node --test tests/hosts-docs.test.mjs` passes (3 per adapter, run through the config `install` wrote: the matcher the file declares is checked against the fixture's tool name, then the command string from the file runs with the message on standard input). `tests/hosts-more.test.mjs` includes `install` then `uninstall` by the script's path with `git status --porcelain` empty for each tool.

Section 4, one real Codex 0.160.0 run (model gpt-6-luna), a scratch script doing what `tests/e2e/codex.mjs` does for trust, nothing written in `~/.codex`:

```
$ phaseproof hosts --record codex -> 0 recording codex: .codex/hooks.json now logs every tool call ...
project hooks listed: 2
codex exit 0 model gpt-6-luna notes.txt exists: true
messages: 6 longest line: 655
$ phaseproof hosts --record codex --stop -> 0 recording stopped. 6 messages saved in .phaseproof/cache/host-messages.jsonl, which git ignores.
git status --porcelain: "?? notes.txt\n"   (the file Codex was asked to write)
```

Section 5: `phaseproof hosts` from outside a project prints 13 rows, each with a level: two tested live, three built from the docs (2026-12-13), seven not supported yet (Devin dated), Aider advisory. `grep -c "hosts --record" PRIVACY.md` prints 2.

After the owner-only change and the rebase: `node --test tests/*.test.mjs` is 497 tests, 0 failures, three times in a row. `tests/hosts-docs.test.mjs` and `tests/hosts-more.test.mjs` five times: 27 tests, 0 failures each time. `measure()` against the merge base with origin/main (5b4312b): 951 lines, 23 files (budget 1,400 and 24). Hook time on a 30,000-file repository: 0.04 to 0.05 s per call.

## What the checks caught

- An existing test calls `judge` with an unreadable write on the default host and expects the apply_patch message, so the "no readable path while code is closed" refusal applies to the new hosts only.
- The hosts table test needs each row's first line to name a level; Aider's first line also says "not supported yet" for a gate.
- With another host installed `approve` takes only a docs review the script fetched, so the acceptance test allows `claude` with a fake program and runs `review docs` first.
- The word rule returned the bare word `hosts`; for a flagged entry it now returns `hosts --record`, which is what the refusal and the skill name use.

## Differences from the scope

- Devin CLI is not built (the planner accepted this). Its reference prints no file-write message and never names the keys inside its write, edit and apply_patch tools, and no message has a `cwd` or a call id. `hosts --record devin` is built so a user can capture them.
- Copilot's reference does not list the keys of a file tool's arguments; the adapter reads `path` (from Copilot's SDK page) and refuses file writes while code is closed if it is missing. Gemini's and Antigravity's references print no file-write example, so those messages are assembled from the field tables and tool pages; each `note.md` says which are verbatim.
- No after-hook and no snapshot on the three tools: the shell report is out of scope, three of the four give no call id, and Antigravity's PostToolUse can only answer `{}`. A shell command that writes a file is not seen there, and the README says so.
- One owner-only list, as decision 0007 says. Each entry in `OWNER_ONLY` is a bare action or an action with the flag that makes it owner-only (`hosts` with `--record`). `words.mjs` builds its words from it and refuses a flagged entry only when its flag comes after it, so `phaseproof hosts` is allowed and `phaseproof hosts --record codex` is refused; the script-path rule does the same. `/phaseproof:hosts` is an owner-only skill (the owner-only test requires one for every entry), left out of the Codex skills.
- Existing test edited, on the planner's decision: `tests/owner-only.test.mjs` line 27, the assertion that pinned the list to four actions, now checks four bare actions plus `hosts --record`. No other existing test was edited.
- Mistral Vibe's reason in the table comes from search results (its docs say `pre_tool`, its 2.15.0 notes say `before_tool`), not a page read directly.

## Notes for later phases

- Fetch references from source: the HTML pages go through a summariser that will not print code blocks. GitHub docs and Gemini's reference are on `raw.githubusercontent.com`, Devin's pages have `.md` twins, Antigravity's raw HTML has the text.
- `node --test tests/` fails on Node 22.23 (it looks for a module named `tests`); use `node --test tests/*.test.mjs`.
- Not re-run: `node tests/e2e/codex.mjs`. `run()` in `scripts/hook.mjs` returns `{text, code, err}` and `respond()` still returns the text, so Codex is covered by the unit tests.
