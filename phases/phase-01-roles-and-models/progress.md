# Phase 01 progress

**Status:** complete · verified 2026-12-12

## Definition of done

- [x] With the code reviewer set to `haiku` in `.phaseproof/config.json`, a real `/phaseproof:build 01` run (headless, tiny phase) made the reviewer's start carry `haiku`, seen in `.phaseproof/runs/roles-applied.jsonl` and in `runs/reviews.jsonl`
- [x] `phaseproof roles` prints all 7 roles with model, effort and source
- [x] Changing a role after approval closes code until the owner approves again (`roles set` says so; `status`, `gate` and the hook refuse; tested)
- [x] A project with no `roles` section: the hook returns nothing on agent starts and writes nothing; the same build left no `roles-applied.jsonl`
- [x] The 243 earlier tests pass with no existing test file edited (304 in all)

## Verification transcript

Probe (throwaway plugin under the session scratchpad, Claude Code 2.1.333, 12 headless runs on haiku; recorded in `docs/learnings.md`):

```
agent start   -> PreToolUse, tool_name "Agent", tool_input.subagent_type "rprobe:pa", no model/effort fields
updatedInput {model:"haiku", effort:"max"} -> subagent ran on haiku only (agent file says sonnet);
                its own Bash call reached the hook with agent_type "rprobe:pa" and effort.level "max" (file says low)
updatedInput on an Agent start with permissions.deny "Agent(rprobe:pa)" (via --settings): refused with and without the hook changing the call;
                an ask rule in the same form never matched, so "prompt skipped" is untested
```

Section 1 (`node --test tests/roles.test.mjs`, reading cases first at commit 504b47d): 11 pass. Final file: 61 tests, all pass. The "approval made before this phase" test writes the hash 0.9.1 computed (`{checks, docPaths}`) into the approval by hand.

Section 2 (temp project, checks and one commit):

```
$ phaseproof roles set code-reviewer fable --effort high && phaseproof roles
role             model   effort  source
researcher       haiku   medium  default
explorer         haiku   medium  default
builder          sonnet  medium  default
doc-reviewer     opus    high    default
design-reviewer  opus    high    default
code-reviewer    fable   high    config
ship-verifier    sonnet  medium  default
$ phaseproof roles preset lean ; phaseproof approve 01
phase 01 approved. Code is open for this phase. Roles signed: doc-reviewer sonnet/high, design-reviewer sonnet/high, code-reviewer sonnet/high; the others are at their defaults. The gate will run: node -e "process.exit(0)".
lower-tier warnings printed: 0
```

Section 3 (real `/phaseproof:build 01` in two temp git projects, `claude -p --plugin-dir <this tree> --model haiku`; phase = create hello.txt):

```
project A, roles: {"code-reviewer": {"model": "haiku"}}
  init event lists plugin phaseproof at /Users/sanjeevsharma/Documents/speedsharma.ai/devtools/phaseproof (source phaseproof@inline), once
  roles-applied.jsonl:
  {"at":"2026-12-12T09:58:52.005Z","phase":"01","role":"builder","agent":"phaseproof:builder","model":"sonnet","effort":"medium",...}
  {"at":"2026-12-12T09:59:12.853Z","phase":"01","role":"code-reviewer","agent":"phaseproof:code-reviewer","model":"haiku","effort":"high",...}
  reviews.jsonl:
  {"phase":"01","kind":"code","verdict":"PASS","blockers":0,"at":"2026-12-12T09:59:40.045Z","review":"ac6ba8...","model":"haiku","effort":"high"}
  run cost by model: haiku 0.031, sonnet 0.161 (no opus: the reviewer ran on haiku)
project B, no roles section:
  runs/ holds phase-01-checks.json, phase-01-code-review.json, reviews.jsonl; no roles-applied.jsonl
  reviews.jsonl line has no model; run cost by model: haiku 0.026, sonnet 0.149, opus 0.121 (reviewer on its file's model)
hook on a project with no state file, 10 runs: 0.43 s total (bare `node -e 0` x10: 0.29 s); nothing written
```

Section 4:

```
$ node --test
# tests 304
# pass 304
# fail 0
$ CLAUDE_CODE_SUBAGENT_EFFORT=low phaseproof doctor
ok   Node 22.23.4
ok   plugin hooks file found
warn CLAUDE_CODE_SUBAGENT_EFFORT is set to low, which can override the effort of every agent, including the roles in .phaseproof/config.json. Unset it to run the reviewers at the effort you chose
...
```

Section 5: CHANGELOG 0.10.0 names `phaseproof roles`, `roles set`, `roles preset`, `default`, `lean`, `max` (tested); `grep -c "roles" PRIVACY.md` prints 1.

## What the checks caught

- Rewording the gate's "checks or doc paths changed" message broke an existing test that pins it. The wording is now unchanged unless the config has a `roles` section (`configWhat` in project.mjs)
- The "model names" test first tripped on a contrast ratio (4.5:1) in the design reviewer; the pattern now looks for model names and `claude-<name>-<digit>` IDs

## Differences from the scope

- The probe found `updatedInput` honoured for both model and effort, so the refuse-a-mismatch fallback and the "effort not applied" mode were not built
- The hook's input has no `model` field on 2.1.333, so `roles-applied.jsonl` holds what was asked for, never what answered
- The Check in tasks section 3 says "after `/phaseproof:build` reaches the review step"; the run used a real `/phaseproof:build` on a one-task phase, with a haiku main session
- `roles` columns are padded to the longest role name, so `code-reviewer    fable   high    config` has more than two spaces between columns
- The review history takes the latest applied start of the matching reviewer for that phase; it does not tie a review to one agent run
- The e2e runs happened before the version bump, so their init event shows 0.9.1; the plugin path, not the version, shows which copy ran
- Size: about 250 lines of code in scripts and 510 lines of tests, 23 files touched outside the scope and ADR edits (docs and skills included), against the first budget of 500 lines and 14 files; the scope now allows 600 lines and 26 files

## Fix round one (code review blocker)

- The hook now takes each role from the approval's stored table once a phase is approved, returns nothing when that approval has no table, and reads the config only before the first approval. `approve` stores the table. `gate` refuses a reviewer start since the approval that differs from the signed role, and roles with problems. The shell guard refuses any command naming `roles-applied.jsonl`; a name built from pieces still gets through, and the README says so
- The three reviewer repro sequences are tests in tests/roles.test.mjs: roles edited and restored around a reviewer start now applies the signed opus/high; a project approved without roles gets nothing from roles added later; a forged mismatching start line makes the gate refuse, naming the role and both values
- `node --test`: 304 tests, 304 pass

## Fix round two and what was removed

Round two made `approve` refuse a docs or design review made on an unsigned model, with a window of reviewer starts per saved review and an "unapplied" record for starts the hook could not set. Three code reviews each found a way round it (the session saves the review text, so nothing ties text to reviewer), and its tests failed about 1 run in 3 because saves and starts were ordered by millisecond timestamps. The owner decided to remove it.

- Removed: the `approve` refusal on the docs and design review's model; the window logic ("one model, none, mixed") in history.mjs; the unapplied-start record in roles.mjs; `startsSince` and every time comparison
- Kept and enforced: doc-reviewer and design-reviewer take their role from the config when it has a `roles` section, and each start is recorded; every other role takes the signed table once approved; the gate refuses a reviewer start on an unsigned model (found by position in the record, using the line count stored in the approval) and roles with problems; the shell rule on `roles-applied.jsonl`
- Added: a saved review's history line carries the model and effort of the latest recorded start of its reviewer role for the phase, by position in the file. A full `approve` with roles in the config prints one line with the last recorded doc-reviewer start, adds "Warning" when it differs from the signed doc-reviewer, and never changes the exit code. `--quick` and projects without roles print nothing
- Timestamps: the only ones left are written (`at`, `approvedAt`) and never compared by code from this phase. Nothing depends on two events landing in different milliseconds
- `node --test tests/roles.test.mjs` 15 runs in a row: 68 of 68 pass every time. `node --test` 3 runs: 311 of 311 pass every time
- `measure()` against 8f6b198: 1,069 lines in 11 files (budget 1,200 lines, 14 files)
- Limits kept: roles govern phaseproof's own agents only; "ask" prompt skipping untested; a file name built from pieces gets past the shell rule; a start refused later by a deny rule still leaves a line

## Fix round three (how the hook and gate find the approval)

- The hook pads the phase with `padPhase` when it looks up the approval and when it writes a record line; if the phase cannot be read, working roles get nothing and no record, and the doc and design reviewers still read the config. `unsignedStart` counts every recorded start of a working role after the approval's stored count, and a line whose phase is missing or not the gated phase is a mismatch. The approval stores the record's line count and a hash of those lines, and the gate refuses when the record no longer begins with them (rewound or replaced). The shell guard names `.phaseproof/state.json`, reads included
- Tests: phase "1" in state.json still finds the approval; `{}` leaves working roles alone; a line for phase "1", none or "02" is refused; builder counts; a deleted record plus one bad line, and a truncated one plus three, are refused; the earlier "config restored" test now runs the gate; honest path gate 01, next, approve 02 with a role change, start, gate 02 passes
- With the fix, the six-step sequence ends in the signed model being applied, so its gate passes legitimately; the refusal is tested with the record line the old code would have written
- `node --test tests/roles.test.mjs` 10 runs: 77 of 77 every time. `node --test` 3 runs: 320 of 320. `measure()` against origin/main: 1,196 lines in 11 files (budget 1,200 and 14)
- Hash covers the record's first lines only; a Bash command that reaches state.json or the record without naming its path is not caught

## Notes for later phases

- `resolveRoles`, `roleCall` and `appliedFor` in `scripts/lib/roles.mjs` are the places phase 02 extends for providers
- `configWhat(root)` in project.mjs names what the config hash covers; phase 02 should add reviewers to it
- The permission trap is settled for deny rules only (see the probe). An ask rule could not be made to match in headless mode, so whether `updatedInput` skips an ask prompt is untested

## Round three follow-up

An unreadable phase in a project that uses roles now writes a record line with no phase and the model the call asked for; the gate refuses it. No roles and no record file: nothing written. 5 runs of tests/roles.test.mjs: 79 of 79; node --test: 322 of 322; measure() against origin/main: 1,223 lines in 11 files.

## Final headless run (after the last fixes)

One real `/phaseproof:build 01` on a one-task phase, `--model haiku`, code-reviewer set to haiku, plugin loaded from this tree (phaseproof@inline, one entry). The gate passed.

```
roles-applied.jsonl:
{"at":"2026-12-12T11:18:01.552Z","phase":"01","role":"builder","agent":"phaseproof:builder","model":"sonnet","effort":"medium",...}
{"at":"2026-12-12T11:18:25.128Z","phase":"01","role":"code-reviewer","agent":"phaseproof:code-reviewer","model":"haiku","effort":"high",...}
reviews.jsonl:
{"phase":"01","kind":"code","verdict":"PASS","blockers":0,...,"model":"haiku","effort":"high"}
run cost by model: haiku 0.028, sonnet 0.158 (no opus)
.phaseproof/.gitattributes: runs/reviews.jsonl merge=union / runs/roles-applied.jsonl -text
```

`node --test`: 324 of 324.
