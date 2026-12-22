# Phase 11 progress

**Status:** built on `feat/proof-report`, pushed, not merged · verified 2026-12-22 on Docker Desktop (arm64), Playwright image `v1.65.2-noble`

## Definition of done

- [x] In prepared copies of `examples/orders` (13 scenarios) and `examples/chat` (2), `phaseproof proof` writes a report that opens with the network off (`docker run --network none`), shows all 15 cases with steps, expected, actual and status, and every screenshot and video loads from the folder
- [x] A planted secret appears 0 times in the report folder, the zip and the unzipped zip
- [x] In a phase with `**Proof:** required` the gate refuses with no proof run, with an unsealed one and after a code change, and passes after a fresh run (`tests/proof-gate.test.mjs`; the live part is under Check 6)

## Check 1: the page

`node --test tests/proof-report.test.mjs`: 20 pass. It covers 9 cases with 9 case blocks and their titles, a `<script>` step shown as text, and no `src` or `href` starting with `http`.

## Check 2: ticks, reload, script off

Live in the browser container, Chromium and Firefox, from `file://`, for the orders and chat reports (again on the final code) and a failed chat report (the failed one in Chromium on the final code, in both during the build): 2 cases ticked and a note typed, reload, 2 still ticked and the note kept; "Export my checks" downloaded `proof-checks-phase-01.json` with 2 ticked of 13 (or of 2); no console errors, no request other than `file:`, `data:` or `blob:`. With JavaScript off every case was visible (13 of 13, 2 of 2) with its screenshots and video, the folded details opened, the export button was hidden and "Not saved: this page's script is off" was shown. The task text says 9 cases; orders has 13 today.

## Check 3: the planted secret

With the code of `ed07055`:

A prepared copy of orders with `pp-planted-9fQ2xLmT7vKd` in a mock's response body, in the request header the health scenario sends, and in the output of a check command. The run's own cache files held it in three places. `grep -r` over `.phaseproof/proof/` and over the unzipped zip found 0 files with it, and the footer said `3 replacements`. The check output showed `partner key <redacted>`.

The redactor changed after that (`d9b21ae`). On the final code, a string the chat records hold 15 times was added under `redact` and the report rebuilt with `--no-run --zip`: 0 files with it in the folder or the unzipped zip, `7 replacements` in the footer. The planted-secret test in `tests/proof-report.test.mjs` passes on the final code.

## Check 4: the zip

`phaseproof proof --zip` in a prepared copy of chat: `unzip -tq` reported "No errors detected". The unzipped `index.html`, opened in the container, had 1 video element with `readyState` 4 (1280 px wide, 1.7 s) and 4 of 4 images loaded.

## Check 5: the gate

`node --test tests/proof-gate.test.mjs`: 11 pass, including a real SIGINT to a `proof` child process. On the real chat copy, `status` showed `proof passed`, then `stale` after one added line, then `passed` again when the line was removed. The failed copy showed `failed`.

## Check 6: the headless build

`claude -p "/phaseproof:build" --plugin-dir <this tree> --model haiku --permission-mode acceptEdits`, with the plugin's own script allowed through `--allowedTools`, in a fresh prepared copy of orders with `--proof`, at `d9b21ae`. The session ran check, then `proof` (PASSED, 13 of 13, sealed, 0 changed), then the code reviewer, then `gate 01`, which printed `phase 01 gate: PASS`. `.phaseproof/proof/phase-01/index.html` was on disk and the saved `phase-01-code.md` names it and quotes its verdict. It ran the same way once before at `37a0e6c`; in that copy one added line then made `gate 01` refuse with "code changed after the proof run", and it passed again once the line was removed.

The reviewer also found things in the orders example itself, which this phase did not touch: a payment that times out after the vendor took the charge leaves the order `failed` with nothing to retry it (`examples/orders/src/orders.mjs`), and some scenarios check less than their text says. Not fixed here.

## Code review fixes

The review of `e5c357a..f2b128c` failed with three blockers and nine smaller findings. All are fixed, with the cases in `tests/proof-hardening.test.mjs` (31 tests then, 22 of them failing on the earlier `scripts/` and `templates/`; 52 now). The others are the honest twins and the four gaps mutation testing found: each of those was checked by putting the mutation in and seeing the test fail. A second look added a test that every project string reaches the model through the redactor.

Redaction covers the report. A run still prints a step's error to the terminal and keeps it in `.phaseproof/cache/` as the app wrote it, as `sim run` did before this phase.

Checks 2 to 4 and 6 and the orders runs above were made before these fixes. After them: `npm test`, and one live chat run in Docker (PASSED, 2 of 2, 92 s). Its report opened with the network off in Chromium and Firefox with 4 of 4 images and the video, ticks and a note kept over a reload, the export, script off, no console error and no remote request. A partial compare on the same copy showed NOT COMPLETE with the scenario that did not run.

`proof` has no `--online`, so an online run cannot be driven through it. The tests instead show that `proof --online` is refused with no record, that the record of a real online run is judged "not sealed", and that a seal failing at the end of a `proof` run is reported and refused.

A second review found two more. The gate's second look after the checks ran for every phase, so a phase without proof whose check writes a different file on each run could no longer pass; it now runs only where proof is required. And a secret was missed when `&&`, a space or other shell syntax joined several assignments on one line.

A third review found that the first fix for that (an assignment may begin after any character that is not part of a name) read URL queries and base64 values as assignments. An assignment now begins at the start of a line or after a space, `;`, `&&`, `||`, `(`, `{` or a closing quote. Comment lines give nothing, `${NAME:-default}` gives the default and the filled value, and a value written as shell code is named on the page instead of being worked out. The review's inputs are one table in `tests/proof-hardening.test.mjs`.

Secrets are found by where they stand and what they look like, so one that nothing names, or that is named in an unusual way, can be missed, unless it is 8 characters or more and mixes letters and digits: a word inside a longer value, words after a value on the same line, `user:password` without `://`, a value under 6 characters, or a comment. The page and the output of `proof` say so.

A fourth review showed that reading forms will always miss one, so the reader no longer depends on it: every line of an env file that is not a comment is also cut at spaces, quotes and punctuation, and each piece of 8 characters or more with both letters and digits is hidden. URL passwords are taken by pattern, references are filled from the same file, and a `.env` value that is read whole is no longer named. A seeded test puts 500 random secrets into shell forms.

A fifth review found two more with one cause, backslash escapes: the net now also cuts a line at `\n`, `\"`, `\uXXXX` and the like, and the lines of a key are hidden however it is written. A `name=value` part whose name sounds like a secret is hidden, and the start of a secret at the end of a line counts from 8 characters.

A sixth review added command-line flags (`--password x`, `-Dapp.password=x`), `pw` as a word, and `pin`, `key` and `token` only where a word of a name ends. An ordinary address and a scenario's own words are no longer read as a cut-off secret.

## Live runs

| Copy | Result | Time |
|---|---|---|
| orders, 13 scenarios, three runs | PASSED, 0 changed, 0 noisy | 321 s |
| chat, 2 scenarios | PASSED, 0 changed | 91 s |
| chat with `planted/moved-button.patch`, not listed in Changes behaviour | FAILED, `send-message / composer` changed, exit 1 | 106 s |

Full-page screenshots of the orders, chat and failed reports and of an unsealed page (drawn from a hand-made model, not from a real `--online` run) at 1440 and 390 wide, light and dark, were taken during the build. Fixed after looking: a video titled with Playwright's cut-off folder name, "no check run" said twice, Markdown asterisks in the problem list, a squeezed images table, before and after pictures too small to read. The laptop rebooted afterwards and cleared them; the orders, chat and failed screenshots were taken again from fresh runs on the final code.

## What I saw live that the fakes could not

- **Content security policy from `file://`.** Probed in Chromium and Firefox with three source lists. `'self' data:` loads the pictures and video beside the page and inside it, applies the hashed style and script, keeps `localStorage` over a reload and allows the export download, and blocks remote images and any other inline script.
- **The approval is tied to the Docker endpoint.** With a throwaway `DOCKER_CONFIG` for the proof run and another at approval, the run was refused ("approved against another Docker"). Correct, and worth knowing: approve and prove with the same Docker settings.

## Differences from the task text

- **`proof` is also in the Bash list of script-only folders** (`scripts/lib/decide.mjs`), as the task says. It means an agent's shell command naming `.phaseproof/proof` is refused too; the Read tool still works, which is what the reviewer brief asks for.
- **`fingerprintOf` hashes tracked and untracked files as one list**, so adding or committing a new file that a run or review already saw does not make it stale. For committed code the hash is what earlier releases computed (there is a test).
- **Codex does not get the proof skill**, the same as `simulate`.
- **Changed earlier tests:** `tests/sim-signed.test.mjs` (the round trip now expects the gate to ask for a proof run), `tests/sim-browser.test.mjs` (no longer expects 0.18.0 at the top of the changelog), and the version pins in `tests/sim-release.test.mjs` and `tests/sim-drift.test.mjs`.

## Left out on purpose

- PDF output, hosting, a dashboard and a tester sign-off flow (out of scope).
- A CI job that runs the report against real Docker or a real browser. The browser checks above were run by hand with a throwaway script.
- Looking inside screenshots and videos for secrets. The page, PRIVACY.md and the README say so.
- A smarter secret search. The worst case the test builds (500 look-alike secrets against 500 KB of one letter) takes about 1.2 s of its 5 s limit on a loaded laptop.

## Numbers

- `measure()` against `e5c357a`: 3,367 lines in 31 files (budget 3,400 and 45; re-set from 3,000 after four review rounds on redaction).
- `npm test` on the final code: 987 tests, 983 pass, 0 fail, 4 skipped (the opt-in Docker checks of earlier phases).
- Twice on a loaded laptop one timing test failed: the new 1 MB redaction test (10.9 s against 5 s, before the secret search was made about twice as fast) and, once, the 1 MB test in `tests/stack.test.mjs`, which this phase did not change and which passes alone.

The seventh review found names the reader missed after round 6: a neutral last part (`jwt.secret.value`), glued endings (`apikeyv2`), spaces around `=` and JSON lists. They count again, and the limit sentence now says what can be missed: anything nothing names, unless it is 8 characters or more and mixes letters and digits. A live orders run in Docker at c42c684, before this last change: PASSED, 13 of 13, 350 s, sealed, 0 outside links.
