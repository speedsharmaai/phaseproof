# Phase 12 tasks

## 1 · README

- [ ] First screen: one sentence on what it is, the refused-write transcript, three lines on the proof report with one image and a link to the sample, install for Claude Code and for other tools
- [ ] "Why", shortened to the failures it stops, with the new ones: no way to see what a change did to the running system, and a reviewer from the same model family
- [ ] Sections that link out instead of explaining in place: models and reviewers, other tools, simulation, the proof report, limits
- [ ] The commands table, updated, with one line each
- [ ] Move "What the gate does and does not stop", "Facts bound to files" and "What it runs and sends" to `docs/`, word for word first, then edit there. Leave a one-line stub under each old heading that links to the new page
- [ ] `tests/readme.test.mjs`: every `phaseproof <command>` and `/phaseproof:<skill>` the README names exists in the script's command list or in `skills/`; every relative link and image path resolves

**Check:** `node --test tests/readme.test.mjs` passes, and `wc -c README.md` is under 12,000.

## 2 · Guides and reference

- [ ] Seven guide pages in `docs/guide/`, each tried from a clean folder while writing it, with the real output pasted and trimmed
- [ ] Reference pages in `docs/reference/`: commands, config keys, scope lines, scenario steps, hosts
- [ ] `tests/docs.test.mjs`: the command names, config keys, scope lines and scenario step kinds in the reference pages are compared with the lists the script itself uses, so a new key with no doc line fails the test; and every format has a stability mark, "stable in 1.x" or "may still change in 1.x"
- [ ] "What the gate cannot stop" keeps every limit the 0.9 README listed, and adds the new ones: outside reviewers see the diff, hosts that fail open, what the seal check does not cover, what a simulation cannot tell you about production

**Check:** `node --test tests/docs.test.mjs` passes. A fresh headless Claude Code session, given nothing but `docs/guide/adopt-an-existing-project.md` and a copy of `examples/orders` with its `sim/` and `docs/stack.md` removed, ends with a stack map written and its final message naming the next command from the guide.

## 3 · Images in Pencil

- [ ] In `phaseproof.pen`, the images listed in `screens.md`, in the existing colours and type
- [ ] The proof report image is a screenshot of the real sample report, not a mock-up
- [ ] Export to `.github/assets/` and wire them into the README with the light and dark image trick already in use
- [ ] Alt text for every image that says what the picture shows

**Check:** Every image path in the README exists, each has a light and a dark file, and the design reviewer passes the exports against `phases/phase-12-docs-and-release/screens.md`.

## 4 · Sample report

- [ ] Run the full proof on a prepared copy of `examples/orders` and of `examples/chat`, and commit one report under `docs/sample-proof/` using `--out`, with video kept under 5 MB in total
- [ ] Read it as a stranger would for anything that should not be public, then run the redaction test on it
- [ ] Link it from the README's first screen

**Check:** `docs/sample-proof/index.html` opens offline, shows at least 8 cases, and the repo's size grows by less than 8 MB.

## 5 · The walkthrough, timed

- [ ] `tests/e2e/readme-walkthrough.mjs`: read the install and first-phase commands out of the README itself, run them in a clean temp folder with headless Claude Code, and assert the refused write, the approval and the allowed write
- [ ] The same for the Codex CLI when the hosts table marks it "tested live"
- [ ] The script plays the owner by calling phaseproof by its script path for owner-only steps. The README's own wording for those steps, typed in a terminal by the short name, is tried once by a person and noted in `progress.md`
- [ ] Skipped with a printed reason where the tool is not installed or not signed in
- [ ] Write the times into `progress.md`

**Check:** On this machine the walkthrough passes for every tool marked "tested live", each in under 10 minutes.

## 6 · Release

- [ ] Upgrade notes at the top of the 1.0.0 changelog entry
- [ ] Version 1.0.0 in `.claude-plugin/plugin.json` and `package.json`
- [ ] Full test run on Linux, macOS and Windows in CI, plus the Docker job on Ubuntu
- [ ] Pull request, review rounds, merge, tag `v1.0.0`, GitHub release with the changelog entry
- [ ] Fresh install from GitHub in an empty Claude Code config folder

**Check:** A fresh `/plugin install phaseproof@phaseproof` reports 1.0.0, and `phaseproof hosts` run through the package runner from the GitHub repo prints the table.

## 7 · Owner steps, prepared and waiting

- [ ] npm: `npm pack --dry-run` output (the list of files that would ship) saved for the owner to read; the two steps to publish written out (set `private` to false, then publish); nothing published
- [ ] Launch drafts in `_launch/posts-1.0.md`, with the new images
- [ ] Directory listing: the new description and the changed data answers, ready to paste
- [ ] One message to the owner listing these three, each with its one command or link

**Check:** `_launch/posts-1.0.md` exists with a draft per channel, and `npm view phaseproof version` still shows what it showed before this phase.

## Traps in this phase

- Moving README sections breaks every link that pointed at their headings, including links in the changelog, in issues and in the directory listing. The stubs under the old headings are what keep those alive.
- A sample report is real output from a real run. It will contain container names, timings, and whatever the example logs. Read it before committing it.
- The README is what the Anthropic directory reviewers read. Every "makes no network requests" and "installs nothing" has to match what phases 02, 03 and 07 changed, in the README, in PRIVACY.md and in the listing's data answers.
- Docs written from memory drift from the tool. Every command on a guide page is run while writing, and the output is pasted, not typed.
- A walkthrough that reads its commands from the README fails when the README's wording changes. That is the point: the README cannot promise a path nobody ran.
