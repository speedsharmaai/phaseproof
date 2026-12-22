# Phase 14 progress

Built on 2026-12-22, on branch `feat/landing-page`. Not yet pushed, merged or released.

## Built

- The home page: one Vue component per section in `website/.vitepress/theme/components/`, the wrong-address page, and VitePress's top bar styled to the design with its search button kept.
- The phase flow as inline SVG that plays one round with a Pause and Play button (task 3b). Below 1024 pixels the list of steps plays it.
- `website/scripts/hosts-data.mjs` writes the tools list from `hostsTable()` before the build and before dev.
- `website/public/og.png` from the design (55 KB, 1200 by 630) and a dark logo mark.
- `website/tests/landing.test.mjs`, run next to `built.test.mjs` by both docs workflows.
- Version 1.0.2, changelog entry, `homepage` and `documentationUrl` in `plugin.json`.
- `_launch/posts-1.0.md`: every draft links to the site (not in git, nothing posted).

Removed: `website/.vitepress/github.svg` (the top bar now says GitHub in words) and the two desktop flow pictures (the SVG replaces them).

## Built against the design

At 1440 and 390, light and dark. The design is on the left. The full 2x screenshots, one recorded round and four stills are in `_launch/phase14-images/built/`, outside git.

| Page | Design | Built |
|---|---|---|
| Desktop, light | <img src="../../docs/design/exports/website/landing-desktop-light.png" width="360"> | <img src="built/desktop-light.jpg" width="360"> |
| Desktop, dark | <img src="../../docs/design/exports/website/landing-desktop-dark.png" width="360"> | <img src="built/desktop-dark.jpg" width="360"> |
| Phone, light | <img src="../../docs/design/exports/website/landing-phone-light.png" width="200"> | <img src="built/phone-light.jpg" width="200"> |
| Phone, dark | <img src="../../docs/design/exports/website/landing-phone-dark.png" width="200"> | <img src="built/phone-dark.jpg" width="200"> |

## Where the page differs from the exports

- The flow section has a Pause button and moves. The owner asked for both after the design was drawn. At rest the drawing is the export.
- The top bar keeps VitePress's search button. Its links are in the regular weight, because the site loads two weights of the body face. The new bar applies to the docs pages too.
- Some lines wrap a word earlier or later than in Pencil, mostly on the phone. The page is 5723 pixels high against 5704 on desktop and 8302 against 8178 on the phone (the Pause button is part of the phone's extra height).
- The phone's "Return to top" bar is hidden on the home page.

## Numbers

| What | Result |
|---|---|
| Lighthouse 13.9.1, mobile settings, Chrome 159 in `mcr.microsoft.com/playwright:v1.65.2-noble`, local preview | three runs: 99/100/100, 100/100/100, 100/100/100 (performance, accessibility, search). Middle: 100/100/100 |
| Layout shift in those runs | 0.042, when the terminal's font arrives |
| Layout shift while the flow plays | 0 |
| One round of the flow | about 13.2 seconds, then 3 seconds at rest |
| Live page Lighthouse | not run yet |

## Checks

| Command | Result |
|---|---|
| `pnpm --dir website install --frozen-lockfile --ignore-scripts` | exit 0 |
| `pnpm --dir website build` | exit 0 |
| `node --test website/tests/built.test.mjs website/tests/landing.test.mjs` | 32 pass, 0 fail |
| `npm test` | 1043 tests, 1039 pass, 0 fail, 4 skipped |

In a browser: each copy button works with Tab and Enter and keeps its width; a refused clipboard shows a message; no sideways scroll at 320, 390, 640, 768, 960, 1024, 1100, 1280 and 1920; the headline, terminal and install command are inside 1440 by 900; no requests to another host; no console errors; with scripts off the headline, the commands and the full drawing are there. The flow holds when paused, off screen and in a hidden tab, and does not start by itself with reduced motion.

`built.test.mjs` is unedited. The only edits to earlier tests are the 1.0.2 release pins.

## Size

Over the line budget, within the file budget. Counted as `phases/README.md` says, code and tests with docs left out (`git diff --numstat 21a423d`, without the lockfile, `phases/` and Markdown): 2,443 lines added in 43 files, against 1,600 lines and 45 files. About 630 of the lines are CSS and 250 are tests.

It was over before the animation: 1,902 lines at the release commit `9fd8e60`. The animation commit `6d01caf` added 670 lines and removed 129 outside the docs. With docs and the small screenshots counted too, it is 2,491 lines in 53 files.

## Found

- The committed desktop flow pictures were broken: reducing them to 256 colours had turned the transparent background solid red and hid "Code locked", "You" and the FAIL arrow. Fixed in its own commit, then replaced by the SVG.

## Not done, not verified

- The design reviewer's second report, everything that needs the live site, the GitHub settings, the pull request, merge, tag and release.
- Safari, Firefox and a screen reader. The moving dot and the dashed outlines were checked in Chromium only.
- `useFlow.ts` has no unit test of its own: `vue` cannot be imported from the tests under pnpm. Its timer and story logic are tested, and the rest was checked in the browser.
