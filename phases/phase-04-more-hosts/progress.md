# Phase 04 progress

**Status:** complete · verified 2026-12-13 (after review fix round four)

## Definition of done

- [x] For Copilot CLI, Gemini CLI and Antigravity CLI, the adapter refuses a code write before approval, allows it after, and allows a docs write (9 cases, all passing)
- [x] `install <host>` and `uninstall <host>` for each leave `git status` clean
- [x] `phaseproof hosts` shows all three as "built from the docs" with the date the reference was read; Devin CLI is "not supported yet", dated, with its reason

## Verification transcript

Section 1: `tests/fixtures/hosts/` has `copilot`, `gemini`, `antigravity` and `devin`, each with `messages.json` and `note.md` (page address, date read 2026-12-13, what is unclear, which messages are verbatim and which assembled). Devin has only the one shell message its reference prints.

Sections 2 and 3: `tests/hosts-docs.test.mjs` runs every case through the config `install` wrote: the matcher the file declares is checked against the fixture's tool name, then the command string from the file runs with the message on standard input, and exit code and output are checked. `tests/hosts-more.test.mjs` includes `install` then `uninstall` by the script's path with `git status --porcelain` empty for each tool, and a config that held `{}` or a version coming back byte for byte.

Section 4: the issue template "My tool's hook messages" exists. `git grep -n -i "hosts --record\|record.mjs\|recording" -- scripts skills README.md PRIVACY.md CHANGELOG.md` finds nothing that describes a recorder (one hit is "recording it in approvals/hosts.json"). `git diff origin/main -- tests/owner-only.test.mjs scripts/lib/owner.mjs scripts/lib/words.mjs` is empty.

Section 5: `phaseproof hosts` from outside a project prints 13 rows, each with a level: two tested live, three built from the docs (2026-12-13), seven not supported yet (Devin dated), Aider advisory.

After review fix round four: `node --test tests/*.test.mjs` is 509 tests, 0 failures, three times in a row. `tests/hosts-docs.test.mjs` and `tests/hosts-more.test.mjs` five times: 39 tests, 0 failures each time. `measure()` against the merge base with origin/main: 1,054 lines, 19 files (budget 1,400 and 24). Hook time on a 30,000-file repository: 0.04 to 0.05 s per call.

## What the checks caught

- A Copilot `apply_patch` whose `toolArgs` was a JSON string was refused every time, because the raw string was searched for a patch; the string is now parsed once.
- The `process.cwd()` fallback for a missing `cwd` had also reached Codex; it is limited to the three new hosts.
- Reviews of the recorder found, in turn: short secrets saved inside JSON-looking strings, stub config files left behind or deleted, and a record in `cache/` that a shell command could rewrite. The recorder was removed (below).
- An existing test calls `judge` with an unreadable write on the default host and expects the apply_patch message, so the "no readable path" refusal applies to the new hosts only (open or closed).
- With another host installed `approve` takes only a docs review the script fetched, so the acceptance test allows `claude` with a fake program and runs `review docs` first.

## Review fix round four

- Copilot's file tools (`create`, `edit`, `str_replace_editor`) are judged by their path keys alone; what they write (`file_text`, `old_str`, `new_str`, `content`) is never read for paths or patch frames, so a file that mentions `*** Begin Patch` is no longer refused. A key holding an object is still not understood and refused. Only `apply_patch` reads patch text, from `input`, `patch`, `command` or a bare string, and refuses any other key; the earlier smuggling shapes are still refused. `str_replace_editor` with `command: "view"` reads and is allowed; `create`, `str_replace`, `insert` and `undo_edit` write; any other word is refused.
- Antigravity's `allow`: the page says "Allows the tool call to proceed, delegating to the next hook or default policy." and lists `auto_approve` separately ("Automatically approves the tool call when the default policy would otherwise prompt..."), so `allow` does not skip the user's approval. It stays; recorded in note.md and tested.
- The README and the hosts limits now say the installed config is protected from the file tools, that `approve` and `gate` refuse once the entry is removed or changed (tested for the three hosts), and that a shell command such as `rm .github/hooks/phaseproof.json` is not stopped.
- Install refuses to add a second entry when the config already has a command with `--host <name>` that the record does not list (missing or damaged record, all hosts including Codex), and says to remove it by hand or uninstall first. The damaged-record message names a step that works, the Codex shape error reads as on origin/main, and the install and uninstall skills list all four hosts.

## Differences from the scope

- Devin CLI is not built (planner accepted). Its reference prints no file-write message and never names the keys inside its write, edit and apply_patch tools.
- Copilot's reference does not list the keys of a file tool's arguments. The adapter reads `path`, `file_path`, `filePath` and `paths`, and parses `toolArgs` once. File tools (`create`, `edit`, `str_replace_editor`) are judged by those path keys alone: contents are never read, an unknown key holding an object is refused, one holding plain text is ignored. `apply_patch` reads patch text from its patch values only and refuses any unknown key. (Earlier rounds read patch headers in every string; round four narrowed that after file contents were refused.)
- No after-hook and no snapshot on the three tools: the shell report is out of scope and three of the four give no call id. A shell command that writes a file is not seen there, and the README says so.
- The recorder (`hosts --record`) was built and removed after three reviews, on the planner's decision: scripts/record.mjs, the `hosts` skill, the flagged entry in the owner-only list and the flag handling in the shell rules are gone, and so are their tests and every mention. `tests/owner-only.test.mjs`, `scripts/lib/owner.mjs` and `scripts/lib/words.mjs` are exactly as on origin/main. The issue template asks for one hook message pasted by hand, with a warning to remove private content first.
- `install` and `uninstall` keep what each file was before (whether it existed, its exact bytes, a `version` key install added) in `.phaseproof/approvals/hosts.json`, as phase 03's records do. Uninstall puts the exact bytes back and deletes only a file install created.
- Existing test expectations changed in my own new tests during the rounds: the `{"decision":"allow"}` Antigravity answer is stripped before checking silence; the Gemini and Antigravity `path` assertions flipped to readable for `path`, `absolute_path` and `TargetFile`; the unreadable-write test expects a refusal open as well as closed. In round four, two more in tests/hosts-docs.test.mjs: the case `edit {new_str: '*** Add File: src/q.js'}` expecting a refusal was removed, because content keys are no longer read; and `unknown_key: 1` became `{a: 1}`, because an unknown key holding plain text is now ignored and only an object is refused.
- Mistral Vibe's reason in the table comes from search results (its docs say `pre_tool`, its 2.15.0 notes say `before_tool`), not a page read directly.

## Notes for later phases

- Fetch references from source: GitHub docs and Gemini's reference are on `raw.githubusercontent.com`, Devin's pages have `.md` twins, Antigravity's raw HTML has the text; the summariser used on HTML pages will not print code blocks.
- `node --test tests/` fails on Node 22.23 (it looks for a module named `tests`); use `node --test tests/*.test.mjs`.
- Not re-run: `node tests/e2e/codex.mjs`. `run()` in `scripts/hook.mjs` returns `{text, code, err}` and `respond()` still returns the text, so Codex is covered by the unit tests.
