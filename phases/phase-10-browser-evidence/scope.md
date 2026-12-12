# Phase 10 - browser evidence

**Goal:** For anything with a screen, the run leaves behind what a person would want to look at: a video of each flow, a screenshot at each step that matters, and a clear flag when a screen looks different from before.

**Done when:** In a prepared copy of `examples/chat`, `phaseproof sim run send-message` produces one playable video and 4 named screenshots for the flow, with the browser itself running inside the sealed network; and with the planted visual change (the send button moved) `phaseproof sim compare` flags that one screenshot as changed and the other 3 as the same, five runs in a row.

## Who this is for

The manual tester and the product owner. They do not read test output. They watch a 20 second video and look at two screenshots side by side.

## In scope

| Item | Notes |
|---|---|
| `examples/chat/sim/` | The simulation for the chat example from phase 06: overlay, `sim.json`, and scenarios for sending a message |
| Step: realtime | Open a WebSocket through the door, send, and check what arrives. Used by the chat example's first scenario |
| Step: browser | Runs one Playwright test file against the app and collects what it produced |
| The browser runs sealed | By default the step runs Playwright's official container image on the sealed network, reaching the app by its service name. The seal check covers it like any other container |
| Video | One recording per browser step, kept for passing runs too, because the point is evidence and not only debugging |
| Screenshots | Taken where the test asks, each with a name the report will show ("composer with a draft") |
| Trace | Playwright's trace file is kept for failed steps, so a developer can open it |
| Visual before and after | The "before" run saves its screenshots as the reference; the "after" run is compared with them using Playwright's own comparison |
| Sizes | Viewport and video size are fixed in `sim.json` so two runs are comparable. A phone-sized run is one more entry, not a new mechanism |
| Where evidence lives | Videos and images go under `.phaseproof/cache/`, which is kept out of git, so nobody commits a video by accident. The small list of them (kind, name, scenario, step, size, hash) goes into the run record, which the agent cannot write, so phase 11 can check each file against its hash |
| Running on the host instead | A project can point the step at a browser on the host. Such a run is recorded as "browser not sealed", and it cannot be used as proof |
| `/phaseproof:simulate` skill, part 4 | Writes one browser test per user-facing behaviour in "Done when", with a screenshot at each step a tester would check |

## Out of scope

- Native mobile apps. Browser only.
- Recording the developer's own screen. The video is the browser page.
- Accessibility and performance audits.
- Cross-browser runs. Chromium only by default; more browsers are a setting the owner adds.
- Other test runners. A project on Cypress or similar can wrap it in a command that writes video and screenshots to the folder the step names; phaseproof does not adapt to each one.

**Removes tests:** none

**Locked tests:** tests/sim-browser.test.mjs

**Gate runs:** node --test tests/sim-browser.test.mjs

**Budget:** 700 lines, 18 files

## Decisions

- The browser goes inside the seal. A browser on the host can reach the internet, and the only thing stopping it would be a config file the agent wrote. In a container on the sealed network there is nothing to trust. It also gives every machine the same fonts, so screenshots compare cleanly, and it avoids the headless Chromium launch failures seen on recent macOS versions.
- The cost is one large image, well over a gigabyte, pulled once. The skill tells the owner the size and waits for a yes before the first pull.
- phaseproof still bundles no browser and no Playwright. The official image has the browsers but not the test runner, so the project's `sim/browser/` carries a small `package.json` and lockfile, and the script builds one image from the two. That build is outside the seal, as all builds are; the lockfile is signed with the rest of `sim/`.
- Screenshot comparison is Playwright's, not ours. Writing an image differ would be the first real dependency or a few hundred lines of pixel code, and theirs already handles anti-aliasing and thresholds.
- Video is kept for passing runs. Playwright's usual advice is to keep it only on failure to save space; here a passing video is the deliverable. Old runs are pruned instead: the last 3 per phase are kept.
- Animations, carets and clocks are frozen during screenshots, and a screenshot of unchanged code must match itself in the stability pass before any comparison is trusted.
- Browser test files live under `sim/browser/` and are signed with the rest of `sim/` when a phase requires proof.
