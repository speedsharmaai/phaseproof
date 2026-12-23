# Phase 16 progress

Built on 2026-12-23, on branch `feat/docs-pages-design`. Reviewed, merged and released the same day.

## Built

- `website/.vitepress/theme/docs/`: one stylesheet each for the page, code, tables, sidebar, outline, local bar, top bar, search and page end.
- `theme/components/DocsFoot.vue`, the closing line, in the `doc-after` slot.
- `.vitepress/table-labels.ts`: column names and table roles written at build time.
- Search: no detailed view, and the footer in words.
- Version 1.0.3, changelog entry, and the two release pins (`tests/sim-release.test.mjs` and `tests/sim-drift.test.mjs`; the tasks name only the first).

Not in the plan, needed to meet it:

- `.vitepress/code-breaks.ts`. The exports wrap a path in a code block after a slash. Chromium does not, which put headings 22 to 45 pixels out on two phone pages. A `<wbr>` after the slash fixes it; it is switched off from 640 up, and the copied text is unchanged.
- The docs pages preload four fonts. Without that, `reference/config` jumped as its fonts arrived (layout shift 0.239, performance 83 to 87). It is 0.002 now.

## Heading positions

Distance from the heading before, in the export and in the built page, in pixels. The script finds each built heading in its export by its pixels (`_launch/tools/docs-locate.mjs`). One row per page, width and theme, with the worst heading of that page.

| Page | Width | Theme | Compared | Worst heading | Design | Built | Off |
|---|---|---|---|---|---|---|---|
| adopt-an-existing-project | 1440 | light | 5 | 1. Install the plugin | 372 | 371 | -1 |
| adopt-an-existing-project | 390 | light | 5 | 3. Look at what it wrote | 1586 | 1584 | -2 |
| bound-facts | 1440 | light | 2 | When the agent sees one | 675 | 674 | -1 |
| bound-facts | 390 | light | 2 | When the agent sees one | 1028 | 1029 | 1 |
| changelog | 1440 | light | 26 | 1.0.0 - 2026-12-22 | 417 | 417 | 0 |
| changelog | 390 | light | 26 | 1.0.0 - 2026-12-22 | 624 | 624 | 0 |
| commands | 1440 | dark | 6 | Commands | 496 | 495 | -1 |
| commands | 1440 | light | 6 | Commands | 496 | 495 | -1 |
| commands | 390 | dark | 6 | Commands | 655 | 656 | 1 |
| commands | 390 | light | 6 | Commands | 655 | 656 | 1 |
| config | 1440 | dark | 4 | Keys | 488 | 487 | -1 |
| config | 1440 | light | 4 | Keys | 488 | 487 | -1 |
| config | 390 | dark | 4 | Keys | 635 | 636 | 1 |
| config | 390 | light | 4 | Keys | 635 | 636 | 1 |
| files | 1440 | light | 4 | Committed records | 1382 | 1381 | -1 |
| files | 390 | light | 4 | Committed records | 2313 | 2314 | 1 |
| hosts | 1440 | light | 2 | Hosts tested live | 308 | 307 | -1 |
| hosts | 390 | light | 2 | Hosts tested live | 414 | 415 | 1 |
| models-and-reviewers | 1440 | dark | 12 | See what runs on what | 986 | 984 | -2 |
| models-and-reviewers | 1440 | light | 12 | See what runs on what | 986 | 984 | -2 |
| models-and-reviewers | 390 | dark | 12 | See what runs on what | 1134 | 1136 | 2 |
| models-and-reviewers | 390 | light | 12 | See what runs on what | 1134 | 1136 | 2 |
| other-tools | 1440 | light | 7 | Install into Codex | 308 | 307 | -1 |
| other-tools | 390 | light | 7 | Install into Codex | 385 | 387 | 2 |
| read-a-proof-report | 1440 | light | 6 | Make one | 429 | 428 | -1 |
| read-a-proof-report | 390 | light | 6 | Read it from the top | 833 | 831 | -2 |
| scenarios | 1440 | light | 4 | Scenario keys | 563 | 562 | -1 |
| scenarios | 390 | light | 4 | Scenario keys | 846 | 847 | 1 |
| scope-lines | 1440 | light | 3 | Lines in scope.md | 588 | 587 | -1 |
| scope-lines | 390 | light | 3 | Lines in scope.md | 775 | 776 | 1 |
| simulate-a-system | 1440 | light | 9 | 1. Map what the project talks to | 506 | 505 | -1 |
| simulate-a-system | 390 | light | 9 | 4. Write scenarios | 1118 | 1116 | -2 |
| start-a-project | 1440 | dark | 7 | Install the plugin | 251 | 250 | -1 |
| start-a-project | 1440 | light | 7 | Install the plugin | 251 | 250 | -1 |
| start-a-project | 390 | dark | 7 | Install the plugin | 301 | 303 | 2 |
| start-a-project | 390 | light | 7 | Install the plugin | 301 | 303 | 2 |
| what-it-runs-and-sends | 1440 | light | 6 | The hooks | 542 | 541 | -1 |
| what-it-runs-and-sends | 390 | light | 6 | The hooks | 888 | 889 | 1 |
| what-the-gate-cannot-stop | 1440 | light | 13 | What the gate does | 275 | 274 | -1 |
| what-the-gate-cannot-stop | 390 | light | 13 | What the gate does | 399 | 400 | 1 |

The worst difference is 2 pixels, at both widths. The changelog is compared from its 1.0.1 entry down. For "Use another tool" the two distances that touch "Without Claude" are left out, since that heading is not in the export. The first heading sits 1 to 2 pixels higher than drawn.

## States

The export on the left, the built page on the right. Dark pictures of the built states are in `_launch/docs-design/built/`; none were drawn.

| State | Design | Built |
|---|---|---|
| Page menu open | <img src="../../docs/design/exports/website-docs/state-page-menu-390.png" width="200"> | <img src="built/state-page-menu-390.jpg" width="200"> |
| Outline open | <img src="../../docs/design/exports/website-docs/state-outline-390.png" width="200"> | <img src="built/state-outline-390.jpg" width="200"> |
| Top menu open | <img src="../../docs/design/exports/website-docs/state-top-menu-390.png" width="200"> | <img src="built/state-top-menu-390.jpg" width="200"> |
| Search, phone | <img src="../../docs/design/exports/website-docs/state-search-390.png" width="200"> | <img src="built/state-search-390.jpg" width="200"> |
| Search, laptop | <img src="../../docs/design/exports/website-docs/state-search-1440.png" width="360"> | <img src="built/state-search-1440.jpg" width="360"> |
| Nothing found | <img src="../../docs/design/exports/website-docs/state-search-empty-1440.png" width="360"> | <img src="built/state-search-empty-1440.jpg" width="360"> |

## Numbers

| What | Result |
|---|---|
| Lighthouse 13.9.1, mobile settings, `mcr.microsoft.com/playwright:v1.65.2-noble`, local preview | performance, three runs each: `start-a-project` 97, 99, 100 (middle 99); `config` 100, 99, 100 (middle 100); `changelog` 93, 99, 100 (middle 99). Accessibility, best practices and search 100 in all nine |
| Lowest text contrast, 16 pages at 1440 and 390 and the search box | light 4.92, dark 5.31. Nothing under 4.5 |
| Sideways scroll or a cut table at 320, 390, 640, 768, 960, 1024 and 1280 | none |
| Code lines that wrap at 1440 | none |
| Stops of the Tab key on `start-a-project`, both themes | 71 at 1440 and 62 at 390, every one with a ring |
| Landing page, 1440 and 390, both themes, before and after | identical, byte for byte |
| With JavaScript off, `hosts` at 390 | column names shown, closing line there |

## Checks

| Command | Result |
|---|---|
| `pnpm --dir website install --frozen-lockfile --ignore-scripts` | exit 0 |
| `pnpm --dir website build` | exit 0 |
| `node --test website/tests/built.test.mjs website/tests/landing.test.mjs website/tests/docs-pages.test.mjs` | 50 pass, 0 fail |
| `npm test` | 1045 tests, 1041 pass, 0 fail, 4 skipped |
| `git diff --exit-code v1.0.2 -- docs/guide docs/reference` | prints nothing |
| `git diff v1.0.2 -- CHANGELOG.md` | the 1.0.3 entry only |

The three trials, each made and undone: without the markdown rule the cell test fails; without the closing line its test and the class test fail; with one class renamed in the stylesheet the class test fails.

## Where the pages differ from the exports

- The open top menu is phase 14's, as the tasks say. The export has a line under each row, "Guide" in green and smaller words.
- Search shows every result and scrolls; the export was drawn with seven. Their order follows today's words.
- The "x" in the search box empties the field, as VitePress's button does. It does not close the box. "Esc" and a click outside do.
- The search box has no green edge when the field has focus; the text cursor marks it.
- Text is drawn by Chromium, not Pencil, so a line can break elsewhere. In phone code blocks it does on `start-a-project`, `scope-lines`, `files` and `commands`. The laptop outline wraps as drawn on `models-and-reviewers` and `commands`.
- Page ends are up to 8 pixels taller or shorter; `config` is 108 shorter at 1440, since its table of models no longer breaks words.
- The folder trees on `files` have thin lines, and the words beside them are up to 6 pixels off. Our font files hold no line-drawing characters, so another font on the reader's computer draws them.
- Two headings in the outline of `what-the-gate-cannot-stop` take two lines at 1440 where the export has one.
- "Default models" in `config`: the export breaks "medium" and "sonnet" inside the word. The site keeps them whole.
- On a phone the menu and search icons are a shade lighter or heavier than drawn.
- On docs pages the phone's logo is 32, as the exports have it; the landing page keeps 36. The wordmark is medium weight on both: its ink in the export (473) is the ink of weight 500 (476), not of 400 (408).
- Hover, focus and the green tick after copying are not drawn; they use the same colours. VitePress's "Copied" label is off, since it sat over the code.
- The changelog export is older than the 1.0.2 and 1.0.3 entries, and "Use another tool" has the newer "Without Claude" section.

## After the reviews

Design review: PASS with eight minor points (`design-review.md`). Code review, first round: FAIL with two majors and four minors. Second round: PASS. Both majors were real, and the pictures could not show them.

- Search results had no focus ring, since VitePress turns it off and our style had taken away its border. They have one now: 2 pixels in the accent colour, seen by tabbing through an open search box at 1440 and 390 in both themes.
- The "#" beside a second-level heading sat 24 pixels low. It is now level with its heading, measured in the same run.
- From the minor points: more tests for the built pages, a stricter class test, the changelog names the excerpt button that is gone, the tick after copying is green, `>=` in code stays two characters, no gap for a missing previous page on a phone, and no "Last changed" label without a date when scripts are off.
- Left as they are: the folder trees and the outline (above), and an option such as `--online` that can split at its hyphens in a narrow table, as the export does.

All pages were measured and photographed again after these changes. The heading table above came out the same, and nothing scrolls sideways from 320 to 1440.

## Size

Over the line budget: 1,223 lines in 21 files, against 1,100 and 35, counted as the gate counts (added plus deleted against `main`, documents left out). Most are CSS, and about 200 are the new test file. The gate reports it as a warning. The owner can raise the budget; nothing was squeezed to fit.

An earlier `npm test` run had one failure, the second release pin in `tests/sim-drift.test.mjs`. It is moved, and the run above is after that.

## Not done, not verified

- Safari, Firefox, a real phone and a screen reader. Chromium only. The slash breaks and the switch that turns them off on a wide screen are the part to try in Safari.
- Dark pictures were compared with exports for the four drawn pages only.
- A refused clipboard on a docs page. VitePress shows nothing when the browser rejects the write; only the allowed case was tried.

## Live, 2026-12-23

- Pull request #57, merged as `8038251`, released as `v1.0.3`. CodeQL flagged two lines in the new test that stripped tags; they now read the text between tags. The first macOS jobs got no machine at GitHub, and passed on the second try.
- The home page and the sixteen docs pages answer 200, with the closing line on each docs page. A wrong address answers 404.
- The heading table measured on the live site is the one above, line for line. Nothing scrolls sideways from 320 to 1440.
- Search by keyboard opens the chosen page, the focus rings show in both themes, and the copy button copies the command alone.
- Lighthouse on the live pages, middle of three, mobile: `guide/start-a-project`, `reference/config` and `changelog` all have 100 for performance, accessibility, best practices and SEO.
- A fresh install into an empty Claude Code configuration reports 1.0.3, and `doctor` finds the hooks.
