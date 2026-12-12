# Phase 02 progress

**Status:** complete, after code review round 1 · verified 2026-12-12

## Definition of done

- [x] Ollama as a required second code reviewer: `review code` saves its review, the gate refuses on FAIL and passes on PASS (outside-review.test.mjs)
- [x] A provider only in the config gets 0 requests
- [x] Same flow with the Codex CLI on this machine (trial)
- [x] With nothing allowed, 0 requests
- [x] Section 6 Check, headless (below)

## Verification transcript

```
node --test (3 runs): 440 of 440 each
each new file 8 runs: providers 12/12, outside-review 40/40, owner-only 9/9
measure() against the merge base with origin/main (139a9d2): 2,061 lines in 14 files (budget 2,600 and 14)

headless, claude -p --model haiku --permission-mode acceptEdits --allowedTools Bash Write Edit Read Agent Task Glob Grep, one-task phase, fake command reviewer replying FAIL:
  allowed as advisory: gate passed, phase-01-code.fake.md on disk, final message names the FAIL as something to decide
  not allowed: final message says "run /phaseproof:allow fake", no phase-01-code.fake.md
```

Trial (Codex CLI 0.160.0 gpt-5.6-luna, Ollama llama3.1:8b): docs codex FAIL 35s, ollama PASS 16s; code codex PASS 44s, ollama PASS 21s.

## What the checks caught (review round 1)

- Changing a provider's address and allowing again deadlocked the phase; "already asked" now means same provider, kind, input and allowed settings, and `allow` asks again.
- `skills/allow/SKILL.md` was never committed (a failed `sed` ended the chain before the `cat`); now committed, with a test that every named skill exists.
- The owner-only guard was weaker than 0.10 for the script path; it keeps the old rule, now for `allow` too. A short-name rule written in this phase was cut after three reviews and moves to phase 03.
- A checkout of `.phaseproof` gave back the round cap; a call count in the common git directory is kept as well (round 2: written after the ledger, checked writable before anything is sent, shared by worktrees).
- Round 2: `xargs` with the script name is refused (now within one pipeline only).
- Round 4: a reply is never lost when a path cannot be written (verdict and blockers are printed, the round and the asked key are recorded in the git directory, and the owner runs `allow` to ask again); a rewind no longer lets the same input be asked again.

- Round 3: every path a review writes is checked before anything is sent (plain message, nothing created); the round is recorded before the review file is written; the short-name guard left this phase for phase 03, so the owner-only rule is 0.10's script-path rule for approve and allow, plus the xargs form.

## Differences from the scope

- The guard for the short name and package runners, and ADR 0007's interactive-terminal rule for the short name, are phase 03's: nothing installs the short name yet. This phase ships the script-path rule for `approve` and `allow` and the `xargs` form.

## Notes for later phases

- A phase can use the 14th file only by editing one of the 14 already touched.
