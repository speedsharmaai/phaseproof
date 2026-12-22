# Phase 11 tasks

Where a Check opens the report in a browser, it uses the browser container from phase 10, not a browser on the host.

Checks that say "a prepared copy" use `tests/e2e/prepare-example.mjs` from phase 06, with `--proof`.

## 1 · The report page

- [x] `scripts/lib/proof/render.mjs`: turn a run record, its compare result, the evidence index and the last check run into one HTML page. Every value is escaped; nothing from the project is ever written as raw HTML
- [x] `templates/proof/report.css`: readable at phone width, light and dark, with a print stylesheet that puts each test case on its own page
- [x] Top block: phase, goal, verdict, counts, sealed or not, commit, date
- [x] Test case block: title, why, numbered steps from each step's `says` line, expected, actual, status, duration, evidence, and a folded "details" with the raw request or command
- [x] Screenshots as images, videos with the browser's own player, before and after side by side when a compare marked them changed
- [x] Sections for failures tested, automated checks and environment

**Check:** `node --test tests/proof-report.test.mjs` passes: for a recorded run of 9 cases the page has 9 case blocks with their titles; a step whose text contains `<script>` is shown as text; and the page has 0 `src` or `href` values that start with `http`.

## 2 · Manual re-check

- [x] Each case gets a "Check it yourself" box: the steps a person repeats, from the scenario's `manual` lines (required by the scenario format since phase 08), and a tick box with a notes field
- [x] A small inline script keeps ticks and notes in the browser's storage for that report, and falls back to "not saved" when storage is unavailable
- [x] "Export my checks" downloads a small file with the tester's ticks, notes and the report's id, so a tester can send their result back
- [x] The page works with scripts off: everything except saving ticks

**Check:** Opening the report built from a recorded run in the phase 10 browser container, ticking 2 cases and reloading shows 2 ticks kept; with scripts disabled, all 9 cases and their evidence are still visible.

## 3 · Redaction

- [x] `scripts/lib/proof/redact.mjs`: collect the values of the project's env files, header values such as `Authorization` and `Cookie`, and the entries under `redact` in `sim.json`
- [x] Replace them in every text that goes into the report: step details, captures, logs, check output, file names
- [x] Values shorter than 6 characters are not used as patterns, so a setting like `PORT=3000` does not blank out every `3000`
- [x] The report states at the bottom how many replacements were made, without showing the values

**Check:** With a planted secret present in a response body, a log line and a header in a recorded run of `examples/orders`, `grep -r <secret> .phaseproof/proof/` finds 0 matches, and the report footer says 3 replacements were made.

## 4 · Sending it

- [x] `phaseproof proof` writes `.phaseproof/proof/phase-NN/` and prints the path to `index.html`. `proof/` is added to `.phaseproof/.gitignore`, like `cache/`, and to the folders the hook keeps script-only
- [x] `--out <folder>` writes a copy. It refuses a folder inside the project that git does not ignore, and says why: an untracked report would count as changed code at the gate
- [x] Before a file is copied into the report, its hash is checked against the run record
- [x] `--zip`: write `proof-phase-NN.zip` using Node's built-in compression, with a test that a standard unzip tool reads it
- [x] `--single-file`: embed images and videos in the page when the total is under 25 MB; over that, refuse and suggest `--zip`

**Check:** In a prepared copy of `examples/chat`, `phaseproof proof --zip` writes a zip that `unzip -t` reports as OK, and opening the unzipped `index.html` in the phase 10 browser container finds one video element whose file loads.

## 5 · Proof and the gate

- [x] `phaseproof proof`: run `sim compare`, then write the proof record to `.phaseproof/runs/phase-NN-proof.json`: result, sealed or not at both ends of the run (containers and browser), the code fingerprint from the run, the image ids, how the before image was obtained, and the hash of `sim/`
- [x] `gate`, for a phase whose approved scope says `**Proof:** required`: refuse when the record is missing; when its result is not a pass; when it was not sealed; when its fingerprint differs from the current code; when its `sim/` hash differs from the approved one. Each refusal says which
- [x] The fingerprint is the same function the code review record uses
- [x] `gate` warns, naming them, when scenarios changed as listed under `**Changes behaviour:**`, so the owner reads the report before trusting the gate
- [x] `status` shows a proof line: not run, passed, failed, not sealed or stale
- [x] A phase without the line is untouched: no proof is asked for and none of this runs

**Check:** `node --test tests/proof-gate.test.mjs` passes these cases: required and missing refuses; passing, sealed and fresh allows; a one-line code edit after the run refuses with "code changed after the proof run"; a record from an online run refuses with "not sealed"; a record from a host-browser run refuses with "browser not sealed"; a record whose `sim/` hash differs refuses; a passing record followed by `phaseproof proof` writing its report and then `gate` passes, which shows the report folder is not counted as changed code; and a phase without `**Proof:**` gates exactly as before.

## 6 · The skill

- [x] `skills/proof/SKILL.md`: run `phaseproof proof`, then tell the owner the verdict, the path to the report and each failed case in one line
- [x] The build skill calls it before the code review when the phase requires proof, and hands the reviewer the report path
- [x] The code reviewer's brief: read the report's failed and changed cases, and treat a required proof that is missing as a blocker
- [x] README "What it writes" and PRIVACY.md: the proof folder under `.phaseproof/`, what goes into it, the redaction, and that phaseproof never uploads it. The limits page: what a proof record cannot rule out
- [x] CHANGELOG 0.19.0

**Check:** In a prepared copy of `examples/orders` whose phase requires proof, `/phaseproof:build` with headless Claude Code ends with the gate passing and `.phaseproof/proof/phase-01/index.html` on disk, and the saved code review mentions the report.

## Traps in this phase

- Browsers block scripts and storage on `file://` pages differently. Test the saved ticks in Chromium and Firefox, and make "not saved" a visible state, not a silent one.
- Escaping is the whole security story of this page: step text, captures and logs all come from the project and from the systems under test. One raw insert is a stored script in a file people forward to each other.
- A report that embeds a 200 MB video will not open on a tester's laptop. The 25 MB limit on `--single-file` is there for that reader.
- Redacting by value means a secret that is also a common word would blank out half the report. The 6 character floor helps; the footer count makes an over-eager rule visible.
- The zip format stores file names and times. Write names with forward slashes and a fixed time, or the same run produces a different zip each time and Windows tools show odd paths.
- A proof run and a code review both record "the code as it was". Use the same fingerprint function for both, so the gate cannot be told two different stories.
- The fingerprint ignores nothing the build can see. A file that is gitignored but copied into the image by the Dockerfile changes the image without changing the fingerprint; `doctor` warns when the build context includes ignored files.
