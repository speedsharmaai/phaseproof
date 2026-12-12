# Phase 02 progress

**Status:** in progress, sections 1-5 and 7 done, section 6 Check not run · verified 2026-12-12

## Definition of done

- [x] Ollama as a required second code reviewer: `review code` writes its review to `.phaseproof/reviews/`, the gate refuses on FAIL and passes on PASS (outside-review.test.mjs, local test server)
- [x] A provider added to the config without `allow` gets 0 requests (test "not allowed receives no request")
- [x] Same flow with the Codex CLI on this machine (trial below)
- [x] With nothing allowed, 0 requests (test with `fetch` replaced by a thrower)
- [ ] Section 6 Check (headless `/phaseproof:build`) not run: the sandbox classifier refused a nested `claude -p --permission-mode bypassPermissions`

## Verification transcript

```
$ node --test tests/providers.test.mjs tests/outside-review.test.mjs tests/owner-only.test.mjs
# pass 44   # fail 0
10 runs each: providers 12/12, outside-review 26/26, owner-only 6/6, every run
$ node --test
# tests 368  # pass 367  # fail 1   (the one failure: tests/roles.test.mjs pins version 0.10.0, see below)
measure() against b6edb8a: 1,629 lines in 13 files (budget 2,600 and 14)
```

Trial (temp git project, Codex CLI 0.160.0 gpt-5.6-luna, Ollama llama3.1:8b):

```
review docs   codex FAIL 2 blockers 35.3s | ollama PASS 15.8s
review code   codex PASS 43.8s (required) | ollama PASS 20.8s
status        code review by codex (required)  PASS, round 1/3
```

## Differences from the scope

- Section 6 Check not run. The skills, `doctor` output and the "not allowed" stop are written and the script side is tested.
- ADR 0007's "interactive terminal for the short name" is not built: there is no short command yet and tasks.md does not list it.
- `tests/roles.test.mjs` fails after the 0.11.0 bump (it asserts version 0.10.0 and a first changelog entry starting `0.10.0`). The bump is its own last commit; either update that test's three literals or drop the commit.

## Notes for later phases

- The record chain and anchor live in `runs/outside-reviews.jsonl` and `approvals/providers.json`; `allow` re-baselines them.
