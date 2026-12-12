# Phase 10 tasks

Checks that say "a prepared copy" use `tests/e2e/prepare-example.mjs` from phase 06.

## 1 · The chat example's simulation, and the realtime step

- [ ] Realtime step in the runner: a WebSocket client on Node's built-in `WebSocket`, through the door; send, wait for a message that matches, with a limit. On Node 20 it fails with "this step needs Node 22", and `doctor` says so when a scenario uses it
- [ ] `examples/chat/sim/`: overlay, `sim.json`, and the scenario `send-message-realtime`

**Check:** In a prepared copy of `examples/chat`, `phaseproof sim run send-message-realtime` passes with the network sealed, and the scenario checker accepts and refuses the realtime step's 4 format cases in `tests/sim-browser.test.mjs`.

## 2 · The browser step

- [ ] `scripts/lib/sim/browser.mjs`: build a small browser image for the project, from the official Playwright image plus the packages in `sim/browser/package.json` installed from its lockfile. This build happens before the seal, with the network on, like every other image build, and its image id goes into the run record
- [ ] Run that image as a one-off container on the sealed network, with the test files from `sim/browser/` mounted read-only and an output folder mounted for writing, passing the app's address and the ref (`base` or `head`)
- [ ] `templates/sim-browser/`: a Playwright config with video on, a fixed viewport, animations off; and one example test with two named screenshots
- [ ] Pin the image by version in `sim.json`, and fail with a clear message when its version and the test files' Playwright version disagree
- [ ] The seal check counts the browser container: sealed network only, no published ports
- [ ] A step limit (default 3 minutes) stops a hung browser container
- [ ] Host mode, set in `sim.json`: run a command on the host instead; the run is recorded as "browser not sealed"

**Check:** `node --test tests/sim-browser.test.mjs` passes with the fake `docker`: the browser image is built before the seal from the pinned base and the lockfile; the step starts it on the sealed network with both mounts; a container that hangs is stopped at the limit and the step fails; and a host-mode run is recorded as "browser not sealed".

## 3 · Collect the evidence

- [ ] After a browser step, move its video, screenshots and trace into `.phaseproof/cache/sim/<run>/evidence/`, named by scenario and step
- [ ] Add the evidence list to the run record under `.phaseproof/runs/sim/`: one line per file with kind, the name the test gave it, scenario, step, size and a hash
- [ ] Videos over 50 MB are kept but flagged, so phase 11 can link them instead of embedding them
- [ ] Keep the last 3 runs per phase and remove older evidence folders

**Check:** On a machine with Docker, in a prepared copy of `examples/chat`: `phaseproof sim run send-message` leaves 1 `.webm` over 10 KB and 4 `.png` files in the run's evidence folder, the run record lists all 5 with the names from the test and their hashes, `git status` shows none of them, and the run is recorded as sealed.

## 4 · Screens before and after

- [ ] The `base` run writes its screenshots as the reference set for this phase
- [ ] The `head` run compares against them; each screenshot is reported as same, changed (with the difference image) or new
- [ ] `sim compare` includes screenshots in its result, under the same rule as captures: a changed screen in a scenario not listed under `**Changes behaviour:**` fails the compare
- [ ] The stability pass covers screenshots: one that differs between two `base` runs is "noisy"

**Check:** In a prepared copy of `examples/chat` made with the moved-button patch: `phaseproof sim compare` reports `send-message / composer: changed` with a difference image written, and the other 3 screenshots as the same, on 5 consecutive runs.

## 5 · The skill, and telling users

- [ ] `skills/simulate/SKILL.md`, fourth part: one browser test per user-facing line in "Done when"; a named screenshot wherever a tester would stop and look; no fixed waits
- [ ] Before the first pull of the browser image, the skill stops and shows the owner the image name and size. It continues only when the owner's message says to
- [ ] The design reviewer's brief gains a line: when a phase has browser evidence, look at the screenshots from the run, not only the design exports
- [ ] README and PRIVACY.md: the browser image that is pulled, and where evidence files are written
- [ ] CHANGELOG 0.18.0

**Check:** In a prepared copy of `examples/chat` with `sim/browser/` deleted, two headless Claude Code runs of `/phaseproof:simulate`: the first, with the image not present, ends with a message naming the image and its size and with nothing pulled; the second, whose prompt includes the owner's go-ahead for the pull, writes a test for the send flow and `phaseproof sim run` passes it with a video.

## Traps in this phase

- Playwright writes a video only when the browser context closes. Collect files after the container exits, not while it runs.
- The Playwright package version in the test files and the version of the image must match, or the browser does not launch. Pin both and check before running.
- A page that loads a font or a script from a CDN will show a broken page inside the seal. That is the seal working: serve it locally in the simulation.
- The image is large and arm64 and amd64 builds differ in size. `doctor` reports free disk before the pull.
- Screenshots from the container are not comparable with screenshots from a host browser. References are never mixed between modes, and are not committed: the comparison is always `base` against `head`, in one run, in one mode.
- Evidence in `cache/` can be written by the agent. That is why its hashes live in the run record, and why the report in phase 11 refuses a file whose hash does not match.
- Videos add up. A 30 second run at 1280 by 720 is roughly 1 to 3 MB; forty flows is why old runs are pruned.
