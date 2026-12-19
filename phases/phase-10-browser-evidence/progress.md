# Phase 10 progress

**Status:** built on `feat/browser-evidence`, not pushed · verified 2026-12-19 and 2026-12-20 on Docker Desktop 24.0.2 (arm64), Playwright image `v1.65.2-noble`

## Definition of done

- [x] In a prepared copy of `examples/chat`, `phaseproof sim run send-message` produces one playable video and 4 named screenshots, with the browser inside the sealed network
- [x] With the moved-button patch, `phaseproof sim compare` flags `send-message / composer` as changed and the other 3 as the same, five runs in a row

## Check 1 and 2: the realtime step, the browser step

- `phaseproof sim run send-message-realtime` in a prepared copy: `ok step 1`, sealed at the start and at the end (27 s with images cached).
- `tests/sim-browser.test.mjs` (fake docker): the realtime step's good form and its 4 format mistakes; the browser image built before `compose create` from the pinned base (`--pull=false`) and the lockfile; the container created on the sealed network with the project label, `--init`, `--shm-size`, no `--ipc`, no published port, one read-only mount; seal check after create and before start; a hung container killed at the limit and removed; host mode recorded "browser not sealed" with `counts: false`.

## Check 3: evidence (prepared copy of `examples/chat`, `--proof` so `sim/` was signed)

`phaseproof sim run send-message` printed `seal: sealed at the start, sealed at the end`, `browser: in a container on the sealed network (Playwright 1.65.2, image sha256:71d7a92555c3)`, `evidence: 1 video, 4 screenshots`, and `code and seal unchanged during the run`. The evidence folder:

```
  3550  send-message.step-1.screenshot.composer.png
  1411  send-message.step-1.screenshot.connected.png
  1999  send-message.step-1.screenshot.heading.png
  5175  send-message.step-1.screenshot.messages.png
106295  send-message.step-1.video.send-message-a-person-send-e29a4-age-and-sees-it-in-the-list.webm
```

The record (`runs/sim/<run>.json`) lists the same 5 files with kind, the name the test gave, scenario, step, size and sha256 (the `sim-browser-live` test re-hashes each file and compares). `git status --untracked-files=all` shows nothing under `cache/`; the only evidence-related file git sees is `runs/sim-evidence.json`, the run order used for pruning. No `pp-sim-*` container was left.

## Check 4: five compares in a row

Prepared copy made with `planted/moved-button.patch` and `--changes send-message`; `phaseproof sim compare`, run 5 times in the same copy (exit 0 each time, 81 to 84 s):

```
run 1..5 (identical):
send-message-realtime: unchanged
send-message: changed
send-message / heading: same
send-message / connected: same
send-message / composer: changed  difference image: .phaseproof/cache/sim/phase-01-after-<id>/evidence/send-message.step-1.diff.composer.png
send-message / messages: same
1 changed, 1 unchanged, 0 noisy, 0 failed
```

After the fifth, 3 evidence folders remained (the newest three runs) and the evidence folders of the 12 earlier runs had been removed (their step files stay). Composer's reference was 3550 bytes and its changed version 3760.

## Check 5: the two headless runs

`claude -p "/phaseproof:simulate ..." --plugin-dir <this tree> --model haiku --permission-mode acceptEdits`, in a prepared copy of `examples/chat` with `sim/browser/` and `send-message.json` deleted and committed, and the Playwright image removed from the machine first.

1. No go-ahead: it wrote the test and scenario, then stopped at part 4 step 2: "`sim pull-browser --check` reports `state: not present`. The image is `mcr.microsoft.com/playwright:v1.65.2-noble`, about 1 GB to download and about 3.6 GB on disk. Nothing has been pulled." `docker images` showed no playwright image afterwards.
2. With the owner's go-ahead in the prompt: it pulled, ran `sim run send-message`: 1 scenario, all ok, sealed at both ends, `counts: true`, evidence 1 video (112268 bytes) and 4 screenshots, and opened two screenshots with Read. (It described the screenshots as "marked new"; the record says `written`. Haiku's wording, not the code's.)

## What I saw live that the fakes could not

- **Chromium opens a service named `app` over https.** The first probe against a container called `app` failed with `net::ERR_SSL_PROTOCOL_ERROR`: `.app` is on the HSTS preload list and a single-label host `app` matches it. `sim.json` now refuses `app`, `dev`, `page`, `new` (and a few more) as `browser.app.service`, and says why. The orders example's service is called `app`; the chat example's is `chat`.
- **A caught mismatch does not fail the test.** `expect(png).toMatchSnapshot()` on a Buffer, inside try/catch, writes `<name>-expected/actual/diff.png` to the test's output folder and the test still passes; the helper finds the diff in `testInfo.attachments`. A missing reference in `updateSnapshots: 'none'` mode throws, so the helper checks for the file first and reports `new`. In `'all'` mode a missing reference is written without failing.
- **`docker cp` into a created container works**, also into `/out/refs` when only `/out` exists; the image sets `/out` up so the browser, root in the container, can write it.
- **The image is stored by digest only** after `docker pull name:tag@digest` (no tag): `docker image inspect <name:tag@digest>` finds it, and `docker build --pull=false` with `FROM name:tag@digest` uses it without asking the registry.
- A caught Ctrl-C: the step's own `finally` removes the container by name before the registry's teardown by label looks, so the teardown finds nothing left; the label is what would remove it if the process were gone.

## Differences from the task text

- **No writable mount.** "An output folder mounted for writing" and "both mounts" in the task text became the settled design: one read-only bind and `docker cp` in and out.
- **`sim pull-browser [--check]`** is a new command (not named in the scope). The scope needs the skill to stop before the first pull and a way to pull once the owner says yes; `sim run` itself never pulls.
- **A second check on the browser container:** besides the seal check (run after `create` and again after it exits), `mountProblem` requires exactly one mount, a read-only bind at `/work/tests`. The seal check allows a writable bind inside `sim/`, and changing that would change every earlier phase.
- **Release pins:** `tests/sim-release.test.mjs` (0.18.0 and the changelog index `[4]` to `[5]`) and line 226 of `tests/sim-drift.test.mjs` (the changelog heading it pins, 0.17.0 to 0.18.0), as phase 09 did. `tests/sim-run-fake.mjs` gained `files`, `fakeOptions` and `state.fn`; `tests/fixtures/cli-child.mjs` gained `FAKE_BROWSER`; `docker.mjs` passes the call's options to the fake.
- **No clock freeze.** The chat page shows no time, so the screenshots need none, and `page.clock.install` would stall the page's reconnect timer. Animations are disabled and the caret hidden for every shot, and the 5-in-a-row result above is the evidence.
- **Screenshots are elements, not pages.** A full-page shot puts the composer in every image and all four would change when the button moves.
- **npm, not pnpm,** for `sim/browser/` (`npm ci --ignore-scripts`), so nothing needs corepack inside the image.

## Left out on purpose

- A CI job that pulls the image (the live test, `tests/sim-browser-live.test.mjs`, skips without `PHASEPROOF_DOCKER_TESTS=1` and the pulled image).
- Cross-browser, native mobile, other runners, and phase 11's check of each file against its hash.
- Windows signal behaviour for the host-mode kill (no process groups there; the two real-signal tests skip on win32).

## Numbers

- `measure()` against `fe3d555`: 1,681 lines in 32 files (budget 3,000 and 45).
- `npm test`: 891 tests, 887 pass, 0 fail, 4 skipped (the 3 opt-in Docker checks of earlier phases and `sim-browser-live`, which passed separately with `PHASEPROOF_DOCKER_TESTS=1` against the pulled image). `tests/sim-browser.test.mjs` alone: 35 tests, all pass, in about 9 s.
