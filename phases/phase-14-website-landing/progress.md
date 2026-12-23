# Phase 14 progress

Built on 2026-12-22, on branch `feat/landing-page`. Not yet pushed, merged or released.

## Built

- The home page: one Vue component per section in `website/.vitepress/theme/components/`, the wrong-address page, and VitePress's top bar styled to the design with its search button kept.
- The phase flow as inline SVG that plays one round with a Pause and Play button (task 3b). Below 1200 pixels the list of steps plays it.
- `website/scripts/hosts-data.mjs` writes the tools list from `hostsTable()` before the build and before dev.
- `website/public/og.png` from the design (55 KB, 1200 by 630) and a dark logo mark.
- `website/tests/landing.test.mjs`, run next to `built.test.mjs` by both docs workflows.
- Version 1.0.2, changelog entry, `homepage` and `documentationUrl` in `plugin.json`.
- `_launch/posts-1.0.md`: every draft links to the site (not in git, nothing posted).

Removed: `website/.vitepress/github.svg` (the top bar now says GitHub in words) and the two desktop flow pictures (the SVG replaces them).

## Built against the design

At 1440 and 390, light and dark. The design is on the left. The full 2x screenshots, one recorded round, four stills, the Play state, the open phone menu, a refused copy and eight other widths are in `_launch/phase14-images/built/`, outside git.

| Page | Design | Built |
|---|---|---|
| Desktop, light | <img src="../../docs/design/exports/website/landing-desktop-light.png" width="360"> | <img src="built/desktop-light.jpg" width="360"> |
| Desktop, dark | <img src="../../docs/design/exports/website/landing-desktop-dark.png" width="360"> | <img src="built/desktop-dark.jpg" width="360"> |
| Phone, light | <img src="../../docs/design/exports/website/landing-phone-light.png" width="200"> | <img src="built/phone-light.jpg" width="200"> |
| Phone, dark | <img src="../../docs/design/exports/website/landing-phone-dark.png" width="200"> | <img src="built/phone-dark.jpg" width="200"> |

## Where each section starts

Design and built top in pixels, after the fixes from the design reviewer's report on the built page (`design-review.md`, round 3).

| Section | 1440 design | 1440 built | off | 390 design | 390 built | off |
|---|---|---|---|---|---|---|
| First screen | 80 | 80 | 0 | 64 | 64 | 0 |
| Flow | 740 | 740 | 0 | 1134 | 1137 | +3 |
| Three things | 1527 | 1523 | -4 | 2397 | 2400 | +3 |
| Proof report | 2209 | 2203 | -6 | 3960 | 3963 | +3 |
| Which tools | 3508 | 3502 | -6 | 4937 | 4940 | +3 |
| Limits | 4022 | 4019 | -3 | 5826 | 5827 | +1 |
| Start | 4628 | 4628 | 0 | 6493 | 6495 | +2 |
| Footer | 5611 | 5611 | 0 | 8137 | 8141 | +4 |
| Page end | 5702 | 5703 | +1 | 8296 | 8301 | +5 |

Every top is within the 8 pixels aimed for.

## Where the page differs from the exports

- The flow section moves, which a picture cannot show. The owner asked for that after the design was drawn, and the Pause button was then added to the design and exported again.
- The top bar keeps VitePress's search button, on desktop and on the phone. The new bar applies to the docs pages too.
- Between 768 and 1279 pixels VitePress puts the theme switch in its "..." menu. No size there is drawn, and this is left as it was.
- Below 390 pixels the headline gets smaller so it stays on two lines. At 320 the tool chips need four rows and the label "Order total" wraps; the numbers stay on one line.
- The headline at 72 pixels, the size given from the Pencil file, is about 2% wider than in the export.
- The two numbers in the changed row sit closer together than drawn below 1380 pixels, so they fit beside the label down to 1200.
- Besides Inter 500, JetBrains Mono 500 is loaded, because the wordmark is drawn in it. That makes seven font files on the home page.
- The phone's "Return to top" bar is hidden on the home page.
- Below about 1430 pixels the first install command takes two lines. Text small enough to fit would be hard to read. What the button copies does not change.

## Numbers

| What | Result |
|---|---|
| Lighthouse 13.9.1, mobile settings, Chrome 159 in `mcr.microsoft.com/playwright:v1.65.2-noble`, local preview | performance 97, 95, 84 (middle 95); accessibility 100 and search 100 in all three |
| The same for the build before these fixes, run just before | performance 89, 96, 93 (middle 93) |
| Total blocking time in those runs | 210 to 620 ms. The machine had a load of 8 to 17 from other programs, and blocking time follows it |
| Layout shift in those runs | 0 to 0.01 |
| Layout shift while the flow plays | 0 |
| One round of the flow | about 13.2 seconds, then 3 seconds at rest |
| Live page, 2026-12-23, same version and settings | performance 98, 100, 97 (middle 98); accessibility, best practices and search 100 in all three |

## Checks

| Command | Result |
|---|---|
| `pnpm --dir website install --frozen-lockfile --ignore-scripts` | exit 0 |
| `pnpm --dir website build` | exit 0 |
| `node --test website/tests/built.test.mjs website/tests/landing.test.mjs` | 36 pass, 0 fail |
| `node --test tests/first-reviewer-codex.test.mjs` | 2 pass, 0 fail |
| `npm test` | 1045 tests, 1041 pass, 0 fail, 4 skipped |

In a browser: each copy button works with Tab and Enter and keeps its width; a refused clipboard shows a message; no sideways scroll at 320, 360, 390, 640, 768, 960, 1024, 1100, 1199, 1200, 1280 and 1920; the headline, terminal and install command are inside 1440 by 900; no requests to another host; no console errors; with scripts off the headline, the commands and the full drawing are there. The flow holds when paused, off screen and in a hidden tab, and does not start by itself with reduced motion.

A first `npm test` run had 2 failures in `proof-hardening.test.mjs` (`EADDRNOTAVAIL`, no local port free on a busy machine). That file passed alone, and the whole suite passed on the next run.

`built.test.mjs` is unedited. The only edits to earlier tests are the 1.0.2 release pins.

## Size

Over both budgets. Counted as `phases/README.md` says, code and tests with docs left out (`git diff --numstat 21a423d`, without the lockfile, `phases/` and Markdown): 2,827 lines added in 52 files, against 1,600 lines and 45 files. About 680 of the lines are CSS and 350 are tests.

It was over in lines before the animation: 1,902 at the release commit `9fd8e60`. The animation added 670 lines, and the fixes from the two reviews about 500.

## Found

- The committed desktop flow pictures were broken: reducing them to 256 colours had turned the transparent background solid red and hid "Code locked", "You" and the FAIL arrow. Fixed in its own commit, then replaced by the SVG.

- The page's advice "No Claude? Use allow codex instead." was false: with another host installed the first reviews are asked of `claude`. The page, the Codex guide and the two limit notes in `hosts.mjs` now say to name the reviewer first in `roles`, and `tests/first-reviewer-codex.test.mjs` holds the guide's block to that.

## Not done, not verified

- Safari, Firefox and a screen reader. The moving dot and the dashed outlines were checked in Chromium only.
- `vue` cannot be imported from the tests under pnpm, so the decisions are in plain modules with tests (`controls.ts`, `player.ts`, `copier.ts`). The two thin Vue wrappers, and the real click on a copy button, are checked in the browser only.
- `approve` says "all seven at their defaults" when `roles` names another company's reviewer first, because it looks at Claude's models only. Found by the code reviewer, older than this phase, not changed here.
- `&&` between the two Claude commands does not work in Windows PowerShell 5.1. It does in PowerShell 7, bash and zsh.

## Live, 2026-12-23

- Pull request #55, merged as `52edadd`, released as `v1.0.2`.
- The home page, `/og.png` (55,415 bytes), the guides, the reference, the changelog and `llms.txt` answer 200. A wrong address answers 404 with the new page.
- The section tops on the live page are the ones measured before the merge, in both themes, and no width from 320 to 1920 scrolls sideways.
- The repository's website field shows the site.
- Into an empty Claude Code configuration, the two commands copied from the page install 1.0.2, and `doctor` finds the hooks.
- Every address in the launch posts answers 200.
