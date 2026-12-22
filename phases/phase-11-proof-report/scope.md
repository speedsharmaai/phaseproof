# Phase 11 - proof report

**Goal:** Every phase can end with one file a manual tester opens in a browser: what was tested, the steps in plain words, what was expected, what happened, with the screenshots and videos next to each case, and a way for the tester to tick off what they re-checked by hand.

**Done when:** In prepared copies of `examples/orders` and `examples/chat`, `phaseproof proof` writes a report folder whose `index.html` opens with the network off and shows every scenario (all of them in both examples, 15 today) with its steps, expected and actual results and status; every screenshot and video plays from the folder; the planted secret value appears 0 times anywhere in the folder; and in a phase whose scope says `**Proof:** required`, the gate refuses when there is no proof run, when the run was not sealed, and when the code changed after the run, and passes after a fresh run.

## Who this is for

Three readers, in this order. The manual tester, who needs to know what to click and what they should see. The owner, who needs one verdict at the top. The reviewer on the pull request, who needs a link.

## In scope

| Item | Notes |
|---|---|
| `phaseproof proof` | Runs `sim compare` for the current phase, then builds the report from the run records. `--no-run` builds it from the last run without starting anything |
| The folder | `.phaseproof/proof/phase-NN/index.html` plus `assets/`. Plain HTML and CSS, no outside requests, works from a file path. It sits inside `.phaseproof/` so it never counts as a code change, is kept out of git by default, and only the script writes it. `--out <folder>` also writes a copy wherever the owner wants one |
| Top of the report | Phase and goal, verdict, date, commit, how many cases passed, and whether the run was sealed from the internet |
| One section per test case | Title and why it matters, numbered steps in plain words, expected, actual, status, time taken, and the evidence for that case. An evidence file whose hash does not match the run record is not shown, and the case says so |
| Before and after | For each compared capture or screenshot: same or changed, and when changed, the before image's result and the after image's result side by side. Says whether the before image was built here or supplied |
| Failures tested | A table of the failure scenarios: what was broken, what the system was expected to do, what it did |
| Automated checks | The phase's test, typecheck and lint commands with pass or fail and duration, from the last check run |
| Environment | The stack from the stack map, the images used with their ids, and what was mocked |
| Manual re-check | Each case has a "Check it yourself" box with the steps to repeat by hand, taken from the `manual` lines every scenario has carried since phase 08, and a tick box. Ticks and tester notes are saved in the browser and can be exported as a small file |
| Redaction | Values from env files, tokens in headers and anything in the project's redaction list are replaced before anything is written |
| One file to send | `phaseproof proof --zip` writes `proof-phase-NN.zip` next to the folder. `--single-file` puts images and small videos inside the HTML when the total is under 25 MB |
| The proof record | Written by the script to `.phaseproof/runs/`: the compare's result, whether every container and the browser were sealed, the code fingerprint the images were built from, and the hash of `sim/` it ran with |
| Gate | When the scope says `**Proof:** required` (signing of `sim/` came in phase 08), the gate now also needs a proof record that passed, was sealed, was built from the current code, and used the signed `sim/`. The refusal says which of these failed. It warns, listing them, when the compare showed scenarios changed as expected |
| `status` | A proof line: not run, passed, failed, not sealed, or stale |
| `/phaseproof:proof` skill | Runs `phaseproof proof` and tells the owner the verdict, the path, and each failed case in one line |
| README and PRIVACY.md | In this release: the proof folder and what it can contain, and that it is the owner's to share |

## Out of scope

- Hosting or uploading the report anywhere. It is a folder on disk; the owner shares it.
- PDF output. A browser prints the page well enough, and the print stylesheet is in scope.
- A dashboard across phases. `/phaseproof:report` already covers history.
- Sign-off workflow for testers. The tick boxes are a convenience, not an approval the gate reads.

**Removes tests:** none

**Locked tests:** tests/proof-report.test.mjs, tests/proof-gate.test.mjs

**Gate runs:** node --test tests/proof-report.test.mjs tests/proof-gate.test.mjs

**Budget:** 3,000 lines, 45 files (code and tests together, as phaseproof counts them; re-set when the phase started, from 1,100 and 14, because phase 10 used about 1,900 lines in 33 files and this phase has more parts)

## Decisions

- A run with the network on, or with the browser on the host, is never proof. The report can still be built from it, and says "not sealed" at the top in words nobody can miss.
- The default is a folder, not one giant file. Videos inside HTML as text grow by a third and make the page slow to open. See `docs/decisions/0005-proof-report-is-a-folder.md`.
- The gate checks the proof record instead of running the simulation again. The record is written by the script into a folder the agent cannot write to, and it carries the fingerprint of the code its images were built from, taken by the script around the build and the run. A stale record, an unsealed one, or one made with a different `sim/` is refused. See `docs/decisions/0006-simulation-files-are-signed-when-used-as-proof.md`.
- The gate trusts a record, and the record trusts the `docker` on the machine. Phase 08 records which `docker` the owner approved with and uses that one. An agent that replaces the binary itself, or the daemon behind it, can still fake a run. That limit is written on the limits page; phaseproof is a guardrail, and a sandbox is the tool for anything stronger.
- Proof is opt-in per phase. A docs-only phase or a small fix should not need Docker. The owner turns it on in scope, and it cannot be turned off after approval without approving again.
- The report is written for someone who has never seen the code. Step text comes from the `says` line each scenario step must have, not from the request or command behind it. The raw details are one click away, folded.
- Redaction happens when the report is built and is tested with a planted secret. Evidence is the most likely place for a token to leak, because it is the first thing anyone will forward.
- The zip is written with Node's own compression, so there is still nothing to install.
- Settled when the phase started (2026-12-22), against the code phases 08 to 10 shipped:
  - `phaseproof proof` always runs every scenario in `sim/`. It takes no scenario names, because a partial run is not proof.
  - A compare that does not hold still gets a report and a proof record, both saying FAILED. `sim compare` keeps its behaviour on the command line.
  - The gate reads the fingerprint of the "after" run, computed with `fingerprintOf` in `scripts/lib/drift.mjs`, the function the code review record uses. The hash of `sim/` comes from one helper that sorts its keys, used by the run, the approval and the gate.
  - The proof record is tied to the approval it was made under. Approving again after the run asks for a fresh proof run, because the list under `**Changes behaviour:**` may be different.
  - `--no-run` only builds the page. It never writes or changes a proof record.
  - Hash first, then redact: evidence is checked against the hash of the original bytes, and only the text that goes on the page is redacted. Redaction also catches a secret written with JSON, URL or base64 encoding.
  - Playwright traces are not copied into the report. A trace is a zip that holds headers and bodies, so a secret in one would not be seen. The report names the trace's place in `cache/` instead.
  - Redaction cannot see inside a screenshot or a video. The report says so at the bottom, and so do PRIVACY.md and the limits text.
  - `--out` writes into a new or empty folder, or over an earlier phaseproof report. It never clears a folder it did not write.
  - The page carries a content security policy that allows its own style, its own script and its own evidence, and nothing else.
