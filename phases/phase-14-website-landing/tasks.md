# Phase 14 tasks

## 1 · The design (done by the planner before the build)

- [x] The frames in `screens.md`, drawn in the Pencil document `phaseproof.pen`, with the document's own colours and typefaces and the real words
- [x] Reviewed from the exports. Round one FAIL, round two PASS: `design-review.md` in this folder
- [x] Exported. Pencil shrinks a picture taller than 8,192 pixels, so the two long pages were exported section by section and joined on the page's own background colour. The committed copies are at half that size with 256 colours, because installing the plugin clones the repository
- [x] The planner's first commit: this plan replaces the older one in `phases/phase-14-website-landing/`
- [x] The planner copies the eight exports to `docs/design/exports/website/`, and the pictures the page itself uses to `website/public/landing/`:

| Section | Picture or HTML | File |
|---|---|---|
| First screen, terminal | HTML, real text | none |
| Phase flow, desktop | SVG in the page, so it can move and its words are text (task 3b) | none |
| Phase flow, phone | HTML: a list of steps in two bordered groups | none |
| Three things it does | HTML: three small cards | none |
| Proof report, desktop | picture | `report-light.png`, `report-dark.png`, the README's own |
| Proof report, phone | two pictures, one above the other | `report-phone-case-light.png`, `report-phone-light.png`, and the same two in dark |
| Everything else | HTML | none |

**Check:** `design-review.md` ends with `VERDICT: PASS`; `docs/design/exports/website/` holds one image per row and theme of `screens.md`, eight in all; and every file in the table is in `website/public/landing/`.

## 2 · Build the first screen

- [x] `website/.vitepress/theme/components/HomeHero.vue`: headline, sentence, the terminal with the refused write and the approval, the install command with a copy button that works without a mouse
- [x] The terminal's text is real text in the page, not an image, so it can be read aloud and selected
- [x] At 390 wide the terminal sits under the headline and nothing scrolls sideways

**Check:** In the browser setup of phase 13's task 6, with the preview opened on `localhost` inside the container (elsewhere the browser refuses clipboard access and a working button looks broken): tabbing to the copy button and pressing Enter puts the install commands on the clipboard, and the button reads "Copied" without changing its width. On the built page at 1440 by 900, the headline, the terminal and the install command are all inside the first screen; at 390 wide the page has no horizontal scroll.

## 3 · Build the rest of the page

- [x] One component per section in `screens.md`: the phase flow, the three things, the report, the tools by level, the limits, the start, the footer
- [x] The tools row reads its names and levels from `scripts/lib/hosts.mjs`, by calling its `hostsTable()`. A small script of its own under `website/scripts/`, run before the build, writes a JSON file the component reads, which `.gitignore` leaves out; the copy script stays free of imports from outside the folder. Rows marked "not supported yet" are left off the page. Phase 13's workflows already run when that file changes
- [x] Links between pages and picture addresses inside components go through VitePress's `withBase()`. The link to the sample report also has `target="_self"`
- [x] The pictures from task 1's table, each with words that say what it shows, each with a light and a dark version. Where a picture is also in the README, both use the same export
- [x] Buttons flat and solid. Focus outlines visible. Every link reachable by keyboard in reading order
- [x] `website/index.md` uses the components. They are built to plain HTML, so the page still says how to start when scripts are off. The "Start" section keeps the links to start a project and to adopt one, the limits section keeps the link to what the gate cannot stop, and both install blocks keep their commands. Phase 13's locked test looks for all of these

**Check:** After a build, `node --test website/tests/landing.test.mjs` passes: the built home page contains each section's heading from `screens.md`; every image has alternative text; the tools row lists the same names as `node scripts/phaseproof.mjs hosts` in each of the three levels shown; no element on the page loads from a host other than the site's; and phase 13's test on built links still passes, now that the links live in components. The tools are compared by the level `hostsTable()` gives each, not by searching the printed text: Aider's own line there holds the words "not supported yet" although its level is advisory. The docs-check workflow runs this file next to phase 13's.

## 3b · Animate the phase flow

Asked for by the owner on 2026-12-22, after seeing the design.

- [x] The desktop drawing is inline SVG in the theme's colours, and at rest it looks like the export
- [x] One round of 12 to 14 seconds (plan, review, approval, build, proof, review, one FAIL and back, PASS, gate, go live), then 3 seconds on the full drawing. Below 1200 pixels the list of steps plays it
- [x] It runs only while on screen in a visible tab, does not start by itself with reduced motion, and shows the full drawing with scripts off
- [x] A Pause and Play button, at least 44 pixels high, the same width with either word

**Check:** `node --test website/tests/landing.test.mjs` passes: the flow's words are text in the built page, the button has a name and the styles have a reduced-motion rule. In the browser the marked step changes over time, Pause holds it, reduced motion does not start it, and the layout shift while it runs is 0.

## 4 · Match the design

- [x] Screenshot the built page at 1440 and 390, light and dark, and put the four next to the four Pencil exports in `phases/phase-14-website-landing/progress.md`
- [x] The design reviewer compares them and lists what differs. Fix what is a real difference; note what is the browser's rendering

**Check:** The design reviewer's second report, saved next to the first, passes the built page against the exports.

## 5 · The preview image and the 404 page

- [x] `link-preview.png` from the exports, scaled down from 2400 by 1260, as `website/public/og.png`, 1200 by 630, under 300 KB, replacing phase 13's stand-in
- [x] Restyle the 404 page to the design

**Check:** On the live site, `/phaseproof/og.png` answers 200 and is the new picture, and a wrong address shows the restyled 404 page with a link home.

## 6 · Speed and access

- [x] Lighthouse, at a version pinned in `progress.md`, installed in a scratch folder outside the repo and run with the Chromium in the Playwright image phase 13 used. Mobile settings, three runs, keep the middle one. First on `pnpm preview` before the pull request, then on the live page
- [x] Fix what holds a score under 90: image sizes, font loading, contrast, missing names on controls
- [x] Record the scores of both in `progress.md`. The live ones may go in with one small follow-up pull request

**Check:** Performance, accessibility and search are each 90 or above in the recorded run.

## 7 · Point everything at the site

- [x] `.claude-plugin/plugin.json`: `homepage` and `documentationUrl` to the site
- [x] README: its first-screen link now opens the finished landing page; nothing else in it changes
- [x] The repository's own description and website field on GitHub, set by the planner
- [x] `_launch/posts-1.0.md`: every draft links to the site, and a note to the owner that the posts are ready to go out
- [x] Version 1.0.2 in `.claude-plugin/plugin.json` and `package.json`, the release pins in rule 2 of `phases/README.md`, CHANGELOG entry, pull request, merge, tag `v1.0.2`, GitHub release

**Check:** `gh repo view speedsharmaai/phaseproof --json homepageUrl` shows the site's address, every address on the site or on GitHub in `_launch/posts-1.0.md` answers 200 (the file is kept out of git and lives only in the main checkout), and a fresh install of the plugin reports 1.0.2.

## Traps in this phase

- A landing page drifts from its design one small "just this once" at a time. Task 4 exists so the comparison is made with pictures side by side, not from memory.
- Custom fonts are the usual reason a page is slow on a phone. Load only the weights the design draws, and let text show in a fallback font first.
- A copy button with no keyboard path and no spoken label fails the access score and real users. It is a button element with a name.
- Dark mode is not the light design with colours inverted. Each image has its own dark version from Pencil; the terminal looks the same in both.
- Link previews are cached by the apps that show them. Check with a fresh address (add a query string) before deciding the tags are wrong.
- The page must not promise what the hosts table does not. "Works with" is for the tested-live row only.
- A plain `href` inside a component misses the base path and is a 404 on the live site. `withBase()` on every one.
