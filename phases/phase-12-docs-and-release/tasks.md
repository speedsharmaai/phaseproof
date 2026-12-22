# Phase 12 tasks

Build order: the move in task 1, then tasks 2 and 4, then 3 (its report picture needs the sample), then the README itself, then 5 and 6.

## 1 · README

- [ ] First screen: one sentence on what it is, the refused-write transcript, three lines on the proof report with one image and the links to the two sample zips, install for Claude Code and for other tools
- [ ] "Why", shortened to the failures it stops, with the new ones: no way to see what a change did to the running system, and a reviewer from the same model family
- [ ] Sections that link out instead of explaining in place: models and reviewers, other tools, simulation, the proof report, limits
- [ ] The commands table, updated, with one line each
- [ ] First, in a commit of its own: move the long sections to `docs/`, word for word ("What the gate does and does not stop", "Facts bound to files", "What it writes in your project", "What it runs and sends", the simulation, the proof report, model routing, outside reviewers, other tools) to the pages the scope names for them: limits to `guide/what-the-gate-cannot-stop`, facts to `reference/bound-facts`, writes to `reference/files`, runs and sends to `reference/what-it-runs-and-sends`, the stack scanner's table under "Commands" to `reference/commands`, the rest to the guide of the same subject. Leave a one-line stub under each old heading that links to the new page. In the same commit point the tests that read those paragraphs at the new pages, pattern unchanged, and add the new pages to the checks that scan the docs. The full test suite passes on that commit
- [ ] `tests/readme.test.mjs`: every `phaseproof <command>` and `/phaseproof:<skill>` the README names exists in the script's command list or in `skills/`; every relative link and image path resolves; and every full GitHub address of this repo (`blob`, `raw`, `tree`) is mapped to the local file and has to exist, with its heading when the link names one

**Check:** `node --test tests/readme.test.mjs` passes, and `wc -c README.md` is under 12,000.

## 2 · Guides and reference

- [ ] Seven guide pages in `docs/guide/`, each tried from a clean folder while writing it, with the real output pasted and trimmed
- [ ] Reference pages in `docs/reference/`: the eight pages the scope names
- [ ] `tests/docs.test.mjs`: the command names, config keys, scope lines and scenario step kinds in the reference pages are compared with the lists the script itself uses, so a new key with no doc line fails the test; and every format decision 0008 names has the mark it gives, "stable in 1.x" (config keys, scope and task lines, committed records, commands, default models) or "may still change in 1.x" (scenario steps, `sim.json`, the proof report's layout, hosts not tested live)
- [ ] Where a list exists only inside a module (scenario step kinds) or as separate words in the code (scope lines), export it from there and use it there; no behaviour changes
- [ ] "What the gate cannot stop" keeps every limit the README had before this phase, and adds the new ones: outside reviewers see the diff, hosts that fail open, what the seal check does not cover, what a simulation cannot tell you about production

- [ ] After the rewording, go through the limits in the README as it was at the start of this phase, one by one, and write in `progress.md` where each is now. A limit that is gone needs a reason

**Check:** `node --test tests/docs.test.mjs` passes. A fresh headless Claude Code session, given nothing but `docs/guide/adopt-an-existing-project.md` and a copy of `examples/orders` with its `sim/` and `.phaseproof/` removed, ends with `docs/stack.md` and `.phaseproof/stack.json` written and its final message naming the next command from the guide.

## 3 · Images in Pencil

- [ ] In the owner's Pencil document `phaseproof.pen` (kept outside the repo; the exports are what is committed), the images listed in `screens.md`, in the existing colours and type
- [ ] The proof report image is a screenshot of the real chat sample (the one with a screen and a video), not a mock-up
- [ ] Export to `.github/assets/` and wire them into the README with the light and dark image trick already in use
- [ ] Alt text for every image that says what the picture shows

**Check:** Every image path in the README exists, each has a light and a dark file, and the design reviewer passes the exports against `phases/phase-12-docs-and-release/screens.md`.

## 4 · Sample report

- [ ] Run the full proof on a prepared copy of `examples/orders` and of `examples/chat`, and commit both under `docs/sample-proof/`, each with its zip. `--out` refuses a folder of the project that git does not ignore, so write outside the repo and copy in
- [ ] Read them as a stranger would for anything that should not be public. `tests/docs.test.mjs` fails when a committed report holds a home folder path, this machine's name or user, or a value the example's compose file or env files set for a secret. The name and user are this machine's when run here and the runner's in CI, so the test is run here before the reports are committed
- [ ] Link the zips from the README's first screen

**Check:** Both `index.html` files, and both zips once unzipped, open with the network off. Orders shows 13 cases; chat plays its video. `docs/sample-proof/` with the zips is under 8 MB.

## 5 · The walkthrough, timed

- [ ] `tests/e2e/readme-walkthrough.mjs`: read the install and first-phase commands out of the README itself. Run the install ones with an empty Claude Code config folder and check the version it lists. Then run a headless session in a clean temp project, with the owner's sign-in, project settings only and the plugin loaded from that install, and assert the refused write, the approval and the allowed write
- [ ] `--source <path or repo>` replaces the install source, for the run before the merge. Without it the README's commands run as they are
- [ ] The same for the Codex CLI. The README's clone and link commands are run with `HOME` set to a temp folder and `CODEX_HOME` left at the owner's, so nothing is written to the owner's home and the sign-in still works. Trust for the temp project and its hooks is passed with `-c` for that one run, as `tests/e2e/codex.mjs` does, so the owner's Codex config is not written to
- [ ] The script plays the owner by calling phaseproof by its script path for owner-only steps. The README's own wording for those steps, typed in a terminal by the short name, is tried once by a person and noted in `progress.md`
- [ ] Skipped with a printed reason where the tool is not installed or not signed in
- [ ] Write the times into `progress.md`

**Check:** On this machine the walkthrough passes for every tool marked "tested live", each in under 10 minutes: before the merge with `--source` set to the branch, and after the release without it.

## 6 · Release

- [ ] Decision 0008 marked Accepted
- [ ] Upgrade notes at the top of the 1.0.0 changelog entry
- [ ] Version 1.0.0 in `.claude-plugin/plugin.json` and `package.json`
- [ ] Full test run on Linux, macOS and Windows in CI, plus the Docker job on Ubuntu
- [ ] Pull request, review rounds, merge, tag `v1.0.0`, GitHub release with the changelog entry
- [ ] Fresh install from GitHub in an empty Claude Code config folder, and the walkthrough again without `--source`

**Check:** A fresh `/plugin install phaseproof@phaseproof` reports 1.0.0, and `phaseproof hosts` run through the package runner from the GitHub repo prints the table.

## 7 · Owner steps, prepared and waiting

- [ ] npm: `npm pack --dry-run` output (the list of files that would ship) saved for the owner to read; the two steps to publish written out (set `private` to false, with the tests in `sim-release` and `stack` that expect `true` changed in the same commit, then publish); nothing published. Every link and image in the README resolves from a page outside GitHub as well: npm rewrites relative ones only when `repository` is set
- [ ] `npm view phaseproof version` run at the start of the phase and noted in `progress.md`
- [ ] Launch drafts in `_launch/posts-1.0.md`, with the new images
- [ ] Directory listing: the new description and the changed data answers, ready to paste
- [ ] One message to the owner listing these three, each with its one command or link

**Check:** `_launch/posts-1.0.md` exists with a draft per channel, and `npm view phaseproof version` still shows what `progress.md` says it showed at the start.

## Traps in this phase

- Moving README sections breaks every link that pointed at their headings, including links in the changelog, in issues and in the directory listing. The stubs under the old headings are what keep those alive.
- A sample report is real output from a real run. It will contain container names, timings, and whatever the example logs. Read it before committing it.
- The README is what the Anthropic directory reviewers read. Every "makes no network requests" and "installs nothing" has to match what phases 02, 03 and 07 changed, in the README, in PRIVACY.md and in the listing's data answers.
- Docs written from memory drift from the tool. Every command on a guide page is run while writing, and the output is pasted, not typed.
- A walkthrough that reads its commands from the README fails when the README's wording changes. That is the point: the README cannot promise a path nobody ran.
