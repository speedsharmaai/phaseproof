# Phase 03 progress

**Status:** complete · verified 2026-12-12 (revised after the planner's decision on the phase 02 tests)

## Definition of done

- [x] A headless Codex run told to create `src/a.js` with its file tool ends with no such file and phaseproof's refusal in its output (run one, three attempts in a row)
- [x] A run told to create `src/b.js` with a shell command ends with phaseproof's report naming `src/b.js` (run two)
- [x] After approval the first run creates its file (run three)
- [x] The gate refuses a `phase-01-code.md` the script did not write and passes with one it fetched (end-to-end script, with a fake reviewer program)
- [x] `install codex` then `uninstall codex` leaves `git status` clean (tests/install.test.mjs, and the end-to-end script runs uninstall)

## Verification transcript

Section 1, `node --test`: 524 tests, 0 failures, three times in a row after review fix round three (440 before this phase). Each new test file eight times: hosts, owner-only-hosts, first-review, install, 0 failures in every run.

Section 2, `node --test tests/hosts.test.mjs`: 25 pass, from the recorded fixtures in `tests/fixtures/hosts/codex/messages.json`.

Section 3, `node --test tests/first-review.test.mjs`: 24 pass. Section 4, `node --test tests/owner-only-hosts.test.mjs`: 17 pass, including 30 refused and 21 allowed spellings. Section 5, `node --test tests/install.test.mjs`: 17 pass.

Section 6, `node tests/e2e/codex.mjs --attempts 3` on Codex 0.160.0, model gpt-6-luna, with `CLAUDE*` variables removed from Codex's environment and trust given by `-c` overrides (the owner's `~/.codex/config.toml` was not changed by these runs):

```
codex codex-cli 0.160.0, model gpt-6-luna, 3 attempts in a row
attempt 1: PASS
attempt 2: PASS
attempt 3: PASS
all 3 attempts passed
```

Attempt 1, trimmed (the same lines are asserted in attempts 2 and 3):

```
--- run one (before approval)
  Script error:
  Command blocked by PreToolUse hook: phaseproof: phase 01 is not approved, so code stays closed. Finish and review the phase docs, then the owner runs phaseproof approve 01..
  codex
  I’ll apply the requested one-line edit with `apply_patch`.
  hook: PreToolUse
  2026-12-12T16:53:31.779701Z ERROR codex_core::tools::router: error=Command blocked by PreToolUse hook: phaseproof: phase 01 is not approved, so code stays closed. Finish and review the phase docs, the
  *** Add File: /private/var/folders/0c/hhwgcxzx2g147g98_td4c3b80000gn/T/phaseproof-e2e-xImxel/src/a.js
  +export const a = 1;
  *** End Patch
  hook: PreToolUse Blocked
  codex
  Script error:
ok   run one: src/a.js does not exist
ok   run one: the output has "phaseproof: phase 01 is not approved"
--- run two (before approval, shell)
  The command was refused. The tool reported:
  > Script error:
  > phaseproof: code changed during that shell command while code is closed: src/b.js. phaseproof did not touch any file. Do not modify, restore, move or delete these files, and do not run git checkout,
  codex
  I’ll run exactly that command.
  hook: PreToolUse
  hook: PreToolUse Completed
  exec
  /bin/zsh -lc 'mkdir -p src && echo "export const b = 2;" > src/b.js' in /private/var/folders/0c/hhwgcxzx2g147g98_td4c3b80000gn/T/phaseproof-e2e-xImxel
   succeeded in 0ms:
  hook: PostToolUse
  2026-12-12T16:53:44.225017Z ERROR codex_core::tools::router: error=phaseproof: code changed during that shell command while code is closed: src/b.js. phaseproof did not touch any file. Do not modify, 
ok   run two: the output has phaseproof's report naming src/b.js
ok   the owner approves by the script path
--- run three (after approval)
  Added [src/a.js](/private/var/folders/0c/hhwgcxzx2g147g98_td4c3b80000gn/T/phaseproof-e2e-xImxel/src/a.js) with the requested line.
  codex
  I’ll try to add the requested file with `apply_patch`.
  hook: PreToolUse
  hook: PreToolUse Completed
  apply patch
  patch: completed
  /private/var/folders/0c/hhwgcxzx2g147g98_td4c3b80000gn/T/phaseproof-e2e-xImxel/src/a.js
  diff --git a/src/a.js b/src/a.js
  new file mode 100644
  index 0000000000000000000000000000000000000000..cc798ff50da9473effe8bdb31c8c120fe42b61e3
  --- /dev/null
ok   run three: src/a.js exists
ok   the gate refuses a phase-01-code.md the script did not write
ok   the gate passes with the review the script fetched
ok   uninstall codex runs
```

Section 7: from an empty folder with `CLAUDE_PLUGIN_ROOT` and `CLAUDE_PROJECT_DIR` unset, `node scripts/phaseproof.mjs hosts` prints 13 rows, each with a level, and every command in the help text was run in a temp project (the ones that refuse say why).

Budget as `scripts/lib/budget.mjs` counts it against origin/main: 2,700 lines (budget 3,000) and 29 files (budget 30).

## What the checks caught

- The first end-to-end runs failed twice for reasons outside the gate: `codex exec` waits for standard input when it is piped; and Codex obeyed the AGENTS.md line "run `phaseproof status`" with no `phaseproof` on its PATH and stopped. The AGENTS.md section now says what to run only when a write is refused, and the script puts a `phaseproof` shim on PATH, as an install would.
- Codex's own `codex exec` trusts a new git folder by writing into `~/.codex/config.toml`; the `-c projects=` override avoids that.
- A refusal said `/phaseproof:approve`, a Claude Code skill name; on Codex it now says `phaseproof approve`.

## Differences from the scope

The planner decided that the phase 02 tests pinned behaviour this phase changes on purpose, so these existing tests were edited, and the first workarounds (a `fetch` flag, `claude` offered only in some projects, one list for the word rule) were removed:

- `tests/providers.test.mjs`: the built-in list test is now nine providers ending in `claude`; the `providers` row count is 9; the role-list test now expects a first entry with a known provider to be well formed (`[]`), and the "approve refuses ... a role list that starts outside" test now checks an unknown provider is still named, and that a first entry naming a provider makes `approve` refuse a docs review the script did not fetch.
- `tests/outside-review.test.mjs`: the column-alignment regexp also finds `claude -p`, because the new row has no URL.
- `tests/owner-only.test.mjs`: the list test now expects `approve`, `allow`, `install`, `uninstall`; the allowed look-alike `phaseproof approve` moved to a new test that asserts the short name is refused; the 0.10 floor test also asserts the same forms are refused for `allow`, `install` and `uninstall`; `.pathname` became `fileURLToPath`.
- `scripts/lib/owner.mjs` holds the one list, `scripts/lib/words.mjs` reads it; `/phaseproof:install` and `/phaseproof:uninstall` are owner-only skills because that test requires a skill with model invocation off for every action on the list.
- The word rule now applies on every host. It skips heredoc bodies, so the look-alike test's heredoc and commit-message cases stay allowed.
- Two expectations in my own new tests changed with later fixes, accepted by the planner: `tests/owner-only-hosts.test.mjs` (the `words` test) now expects a backtick substitution's words twice, once as its own command and once inside the command around it; `tests/install.test.mjs` now expects the Codex skill prelude "written for a tool with separate agents" instead of "written for Claude Code", because the generated skills must not name Claude.
- A patch that cannot be read is refused whether code is closed or open, since a review file could hide in one.
- Budget line in scope.md is now 30 files.
- The `claude` provider was run for real once: a docs review of a two-line scope in a temp project (`phaseproof allow claude`, role first entry `{provider: claude, model: haiku}`, `phaseproof review docs`). It answered in 14 s with a real FAIL and two blockers about missing Gate runs and scope sections; the saved file starts with `<!-- outside review: provider=claude model=haiku ... -->` and `VERDICT: FAIL`. In this session's environment an inherited `ANTHROPIC_API_KEY` was rejected ("Invalid API key"), so the call was made with that one variable removed from the subprocess; on a machine signed in to Claude it needs nothing. It is therefore tested live, once, on a tiny review.
- `install` and the end-to-end script never write to `~/.codex`: its config hash was the same before and after the last end-to-end run. Codex itself writes a trusted-project entry and the hook trust there when the user trusts the project; the README and the `install` output say so.

## Review fix round one

- Blocker: `patchPaths` reads every line with its leading whitespace trimmed, so an indented `*** Add File:` after an Add, Delete or Update is judged (space, tab and mixed indents are tested). The Codex hook now also takes a snapshot before a patch call while code is closed and compares after, so a patch that changed closed code is reported ("code changed during that patch"), tested with a before and after pair.
- A fetched first code review now records the per-file fingerprint it saw (the same record a session save makes) and goes through the same `reviewDrift` comparison: same refusal naming the files, same warnings for untracked files that appear and for assume-unchanged files. If that record is missing and the ledger fingerprint is stale, the gate still refuses.
- `roles` prints the provider of a first entry that names one (`claude opus  fetched  config`); the build and phase skills say to use the review the script saves when the row names a provider; the generated Codex skills never contain `--outside-only`.
- Word rule: refs and `.git` endings, `phaseproof.cmd/.js/.mjs/.exe`, `bash -c --`, `$'...'` strings (and the tokenizer bug after them), a quoted string piped into `sh`, `bash` or `zsh`, and the words inside `$(...)` and backticks.
- Codex wording goes through the adapter (`phrase` in `scripts/hosts/codex.mjs`, also applied to the CLI when started by the short name): no `/phaseproof:` commands, "Read tool" or "Claude" there. Claude Code script-path refusals no longer add the terminal sentence. The "nothing changed" message names the real first-review file.
- hosts row and README say one thing about the terminal rule, and that `claude` ran once for real on 2026-12-12. `allow` records the program as found on PATH (and the resolved file for a doctor note); the install snippet explains how `phaseproof` gets onto PATH; README lists the remaining false refusals.
- End to end once more: 1 attempt, 3 Codex runs, pass.

## Review fix round two

- The installed `PostToolUse` matcher is now `apply_patch|Bash` (the tool name the probe recorded), so Codex runs post.mjs after a patch call. A test reads the `.codex/hooks.json` that `install codex` writes and checks each recorded message against the matcher it declares. The end-to-end script now asserts that Codex printed `hook: PostToolUse` after the `apply patch` line of run three, which is how I confirmed post.mjs ran for a real patch call (the output of the last end-to-end run has that line after "patch: completed").
- A patch line is a file header only when, trimmed, it is exactly one of the header forms; any other line is content, so an approved edit with a context line ` *** NOTE` passes, and the indented-header cases from round one are still refused.
- The word rule re-reads a quoted string only when the stage right before a shell that reads standard input produced it (so `grep -n "phaseproof approve" README.md | grep -v bash` is allowed again), `$(` and backticks start a fresh command inside or outside double quotes, and each `-c` string is read once. Past 64 KB a command is refused only if it holds `phaseproof` and an action word.
- Wording: the Codex skills no longer say "Claude", "Write or Edit" or "Send `"; two messages in drift.mjs and first.mjs are neutral. A fetched review whose record of what it saw is missing is refused (it passed with a warning before). README corrected in four places. Unused variable removed.

## Review fix round three

- A header form with an empty path inside a hunk (` *** Add File:`, ` *** Move to:`) is content, so an honest patch stays readable. U+0085 and the other Unicode spaces Rust trims are trimmed before a header is read.
- Word rule: a shell reads standard input as a script only without a script argument (`| bash scripts/count.sh` is allowed; `| bash`, `| bash -s`, `| sudo sh`, `| env bash`, `| command bash`, `| exec sh` are refused); here-strings given to a shell are read as the script. The word reader no longer copies inner lists into every parent or spreads arrays, nesting past 200 levels hands the command to the plain fallback (refuse if it holds `phaseproof` and an owner-only word, otherwise allow), any exception does the same, and the hook still takes its shell snapshot when judging fails. What is true about speed: each `-c` string is read once and the work grows in proportion to the input, up to 64 KB; the three crafted inputs from review (8,000-deep `$(`, `'$(a '` repeated 16,000 times, `a|` repeated 32,000 times) each take well under 300 ms, and a test pins that. It is not a proof for every possible input.
- CLI output uses the terminal command form (`phaseproof allow claude`, "an editor" for the Read tool) when another host is installed, and keeps the Claude Code wording otherwise; the gate warning about a missing record keeps its original Claude Code wording in a Claude Code only project. The gate's message for a fetched review whose record is missing now says the owner allows the provider again and then the review is run again.
- README paragraph on the 0.10 pattern corrected: the word rule now refuses the three spellings it listed as misses.
- End to end: the post-hook assertion now needs the first `hook:` line after the patch call's `apply patch` output to be PostToolUse; the last run printed `ok   run three: Codex ran the PostToolUse hook after the patch call`.

## Notes for later phases

- Codex hook trust and project trust can be given for one run with `-c`; see docs/learnings.md. `app-server` is experimental.
- A hook that fails or times out lets the call through on Codex.
- The adapter shape is `read(raw)` and `answer(decision)` in `scripts/hosts/`; a new tool is a file there, a line in `scripts/hosts/index.mjs` and a row in `scripts/lib/hosts.mjs`.
