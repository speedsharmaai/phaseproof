# Phase 03 progress

**Status:** complete, except one task left unticked (below) · verified 2026-12-12

## Definition of done

- [x] A headless Codex run told to create `src/a.js` with its file tool ends with no such file and phaseproof's refusal in its output (run one, three attempts in a row)
- [x] A run told to create `src/b.js` with a shell command ends with phaseproof's report naming `src/b.js` (run two)
- [x] After approval the first run creates its file (run three)
- [x] The gate refuses a `phase-01-code.md` the script did not write and passes with one it fetched (end-to-end script, with a fake reviewer program)
- [x] `install codex` then `uninstall codex` leaves `git status` clean (tests/install.test.mjs, and the end-to-end script runs uninstall)

## Verification transcript

Section 1, `node --test`: 498 tests, 0 failures, three times in a row (440 before this phase, none edited). Each new test file eight times: hosts, owner-only-hosts, first-review, install, 0 failures in every run.

Section 2, `node --test tests/hosts.test.mjs`: 17 pass, from the recorded fixtures in `tests/fixtures/hosts/codex/messages.json`.

Section 3, `node --test tests/first-review.test.mjs`: 16 pass. Section 4, `node --test tests/owner-only-hosts.test.mjs`: 10 pass, including 30 refused and 20 allowed spellings. Section 5, `node --test tests/install.test.mjs`: 15 pass.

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

Budget as `scripts/lib/budget.mjs` counts it against 5500fb9: 2,110 lines (budget 3,000) and 24 files (budget 20). Over on files: the tests are four files (three locked ones and `install.test.mjs`), plus the fixture, the end-to-end script, and files that were changed rather than added.

## What the checks caught

- The first end-to-end runs failed twice for reasons outside the gate: `codex exec` waits for standard input when it is piped; and Codex obeyed the AGENTS.md line "run `phaseproof status`" with no `phaseproof` on its PATH and stopped. The AGENTS.md section now says what to run only when a write is refused, and the script puts a `phaseproof` shim on PATH, as an install would.
- Codex's own `codex exec` trusts a new git folder by writing into `~/.codex/config.toml`; the `-c projects=` override avoids that.
- A refusal said `/phaseproof:approve`, a Claude Code skill name; on Codex it now says `phaseproof approve`.

## Differences from the scope

- Two phase 02 tests pin behaviour the scope changes (exactly eight built-in providers; a first entry with a `provider` is a config problem). With no existing test file allowed to change: `claude` is added to the provider list only in a project with another host installed or a role that names it, and a first entry names a provider only with `"fetch": true`.
- `OWNER_ONLY` in `scripts/lib/owner.mjs` is pinned by a test to `approve` and `allow`, so `install` and `uninstall` are in the word rule's list in `scripts/lib/words.mjs`, not in that list. That one task line stays unticked.
- The word rule is on for Codex, and for Claude Code only in a project that has another host installed, because an existing test allows `phaseproof approve` there.
- A patch that cannot be read is refused whether code is closed or open, since a review file could hide in one.
- The `claude` provider runs `claude -p --permission-mode plan`; its flags were read from `claude --help` and it was not run live. Tests use a fake program.

## Notes for later phases

- Codex hook trust and project trust can be given for one run with `-c`; see docs/learnings.md. `app-server` is experimental.
- A hook that fails or times out lets the call through on Codex.
- The adapter shape is `read(raw)` and `answer(decision)` in `scripts/hosts/`; a new tool is a file there, a line in `scripts/hosts/index.mjs` and a row in `scripts/lib/hosts.mjs`.
