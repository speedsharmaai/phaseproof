# Phase 14 tasks

## 1 · Design in Pencil

- [ ] In the open Pencil document `phaseproof.pen` (kept by the Pencil app, not in this repository), the frames listed in `screens.md`: the landing page at 1440 and 390 wide, light and dark; the 404 page; the link preview image
- [ ] Use the document's existing colour variables and the three typefaces already in it. Reuse the phase flow and the report screenshot from phase 12 instead of redrawing them
- [ ] Real words throughout: the headline, the transcript, the install commands, the limits. No placeholder text in an exported frame
- [ ] Export every frame to `docs/design/exports/website/`
- [ ] Design review against `screens.md` by the design reviewer, from the exports. Fix and review again until it passes, at most two rounds

**Check:** The design reviewer's report is saved at `phases/phase-14-website-landing/design-review.md` with `VERDICT: PASS`, and `docs/design/exports/website/` holds one image per row of `screens.md`.

## 2 · Build the first screen

- [ ] `website/.vitepress/theme/components/HomeHero.vue`: headline, sentence, the terminal with the refused write and the approval, the install command with a copy button that works without a mouse
- [ ] The terminal's text is real text in the page, not an image, so it can be read aloud and selected
- [ ] At 390 wide the terminal sits under the headline and nothing scrolls sideways

**Check:** On the built page at 1440 by 900, the headline, the terminal and the install command are all inside the first screen; at 390 wide the page has no horizontal scroll.

## 3 · Build the rest of the page

- [ ] One component per section in `screens.md`: the phase flow, the three things, the report, the tools by level, the limits, the start, the footer
- [ ] The tools row reads its names and levels from `scripts/lib/hosts.mjs`, which phase 03 wrote as plain data: the copy script imports that file and writes a small JSON file the component reads, so the page cannot disagree with `phaseproof hosts`
- [ ] Images exported from Pencil into `website/public/`, each with words that say what it shows, each with a light and a dark version. Where a picture is also in the README, both use the same export
- [ ] Buttons flat and solid. Focus outlines visible. Every link reachable by keyboard in reading order
- [ ] `website/index.md` uses the components and keeps one plain "Quick start" block under them, so the page still says how to start if a script fails to load

**Check:** After a build, `node --test website/tests/landing.test.mjs` passes: the built home page contains each section's heading from `screens.md`; every image has alternative text; the tools row lists the same names and levels as `node scripts/phaseproof.mjs hosts`; and no element on the page loads from a host other than the site's. The docs-check workflow runs this file next to phase 13's.

## 4 · Match the design

- [ ] Screenshot the built page at 1440 and 390, light and dark, and put the four next to the four Pencil exports in `phases/phase-14-website-landing/progress.md`
- [ ] The design reviewer compares them and lists what differs. Fix what is a real difference; note what is the browser's rendering

**Check:** The design reviewer's second report, saved next to the first, passes the built page against the exports.

## 5 · The preview image and the 404 page

- [ ] Export the link preview frame to `website/public/og.png`, 1200 by 630, under 300 KB, replacing phase 13's stand-in
- [ ] Restyle the 404 page to the design

**Check:** On the live site, `/phaseproof/og.png` answers 200 and is the new picture, and a wrong address shows the restyled 404 page with a link home.

## 6 · Speed and access

- [ ] Run Lighthouse on the live home page, mobile settings, three times, and keep the middle run
- [ ] Fix what holds a score under 90: image sizes, font loading, contrast, missing names on controls
- [ ] Record the three scores in `progress.md`

**Check:** Performance, accessibility and search are each 90 or above in the recorded run.

## 7 · Point everything at the site

- [ ] `.claude-plugin/plugin.json`: `homepage` and `documentationUrl` to the site
- [ ] README: its first-screen link now opens the finished landing page; nothing else in it changes
- [ ] The repository's own description and website field on GitHub, set by the planner
- [ ] `_launch/posts-1.0.md`: every draft links to the site, and a note to the owner that the posts are ready to go out
- [ ] Version 1.0.2 in `.claude-plugin/plugin.json` and `package.json`, CHANGELOG entry, pull request, merge, tag `v1.0.2`, GitHub release

**Check:** `gh repo view speedsharmaai/phaseproof --json homepageUrl` shows the site's address, every address in `_launch/posts-1.0.md` answers 200, and a fresh install of the plugin reports 1.0.2.

## Traps in this phase

- A landing page drifts from its design one small "just this once" at a time. Task 4 exists so the comparison is made with pictures side by side, not from memory.
- Custom fonts are the usual reason a page is slow on a phone. Load two weights of each face at most, and let text show in a fallback font first.
- A copy button with no keyboard path and no spoken label fails the access score and real users. It is a button element with a name.
- Dark mode is not the light design with colours inverted. Each image has its own dark version from Pencil; the terminal looks the same in both.
- Link previews are cached by the apps that show them. Check with a fresh address (add a query string) before deciding the tags are wrong.
- The page must not promise what the hosts table does not. "Works with" is for the tested-live row only.
