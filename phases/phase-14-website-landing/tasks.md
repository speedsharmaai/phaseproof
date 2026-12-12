# Phase 14 tasks

## 1 · Design in Pencil

- [ ] In `phaseproof.pen`, the frames listed in `screens.md`: the landing page at 1440 and 390 wide, light and dark; the 404 page; the link preview image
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
- [ ] The tools row reads its names and levels from the same data file `phaseproof hosts` prints, copied in at build time, so the page cannot disagree with the tool
- [ ] Images from the shared exports, each with words that say what it shows, each with a light and a dark version
- [ ] Buttons flat and solid. Focus outlines visible. Every link reachable by keyboard in reading order
- [ ] `website/index.md` uses the components and keeps one plain "Quick start" block under them, so the page still says how to start if a script fails to load

**Check:** `node --test tests/website-landing.test.mjs` passes: the built home page contains each section's heading from `screens.md`; every image has alternative text; the tools row lists the same names and levels as `phaseproof hosts`; and no element on the page loads from a host other than the site's.

## 4 · Match the design

- [ ] Screenshot the built page at 1440 and 390, light and dark, and put the four next to the four Pencil exports in `phases/phase-14-website-landing/progress.md`
- [ ] The design reviewer compares them and lists what differs. Fix what is a real difference; note what is the browser's rendering

**Check:** The design reviewer's second report, saved next to the first, passes the built page against the exports.

## 5 · Link previews, search engines, AI tools

- [ ] In the site config: a canonical address, a title and a description on every page, and the tags link previews read, with the page's own title and description
- [ ] The preview image from Pencil at `website/public/og.png`, 1200 by 630, under 300 KB
- [ ] A sitemap, `robots.txt`, structured data for the site on the home page and a breadcrumb on each guide and reference page
- [ ] `website/public/llms.txt`: what phaseproof is in three sentences, the install commands, and a list of the main pages with one line each
- [ ] A 404 page in the site's style

**Check:** On the live site: `curl -s https://speedsharmaai.github.io/phaseproof/ | grep -c 'property="og:image"'` prints 1; `/sitemap.xml`, `/robots.txt`, `/llms.txt` and `/og.png` each answer 200; a wrong address shows the 404 page with a link home.

## 6 · Speed and access

- [ ] Run Lighthouse on the live home page, mobile settings, three times, and keep the middle run
- [ ] Fix what holds a score under 90: image sizes, font loading, contrast, missing names on controls
- [ ] Record the three scores in `progress.md`

**Check:** Performance, accessibility and search are each 90 or above in the recorded run.

## 7 · Point everything at the site

- [ ] `.claude-plugin/plugin.json`: `homepage` and `documentationUrl` to the site
- [ ] README: the site link on the first screen; images from the shared exports
- [ ] The repository's own description and website field on GitHub, set by the planner
- [ ] `_launch/posts-1.0.md`: every draft links to the site, and a note to the owner that the posts are ready to go out
- [ ] CHANGELOG entry

**Check:** `gh repo view speedsharmaai/phaseproof --json homepageUrl` shows the site's address, and every address in `_launch/posts-1.0.md` answers 200.

## Traps in this phase

- A landing page drifts from its design one small "just this once" at a time. Task 4 exists so the comparison is made with pictures side by side, not from memory.
- Custom fonts are the usual reason a page is slow on a phone. Load two weights of each face at most, and let text show in a fallback font first.
- A copy button with no keyboard path and no spoken label fails the access score and real users. It is a button element with a name.
- Dark mode is not the light design with colours inverted. Each image has its own dark version from Pencil; the terminal looks the same in both.
- Link previews are cached by the apps that show them. Check with a fresh address (add a query string) before deciding the tags are wrong.
- The page must not promise what the hosts table does not. "Works with" is for the tested-live row only.
