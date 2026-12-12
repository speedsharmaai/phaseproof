# Phase 14 - the landing page

**Goal:** The first page of the site makes a visitor understand phaseproof in one screen and want to try it. It is designed in Pencil first, then built to match, and it looks right on a phone, in light and in dark, and when someone pastes the link into a chat.

**Done when:** The live home page shows, without scrolling on a laptop, what phaseproof is, the refused write, and one way to install; every section in `screens.md` is on the page in both themes at 390 and 1440 pixels wide and passes the design review against the Pencil exports; the page scores at least 90 for performance, accessibility and search in Lighthouse's mobile run; pasting the address into a link preview shows the title, the description and the preview image; and the README's own images and the site's are the same set.

## Who this is for

The visitor with thirty seconds. They arrived from a post or a search. They will read a headline, look at one picture, maybe scroll once. The page has to answer "what is it, is it for me, how do I start" in that time.

## In scope

| Item | Notes |
|---|---|
| The design, in Pencil | The landing page at desktop and phone width, light and dark, in `phaseproof.pen`, in the colours and type already there. Exported and reviewed before any of it is built. Listed in `screens.md` |
| The first screen | A headline, one supporting sentence, the refused-write transcript drawn as a terminal, and the install command with a copy button |
| How a phase flows | The swimlane picture redrawn for the page: you, the builder, the independent checks; where code is locked and where it opens |
| Three things it does | Any model, any tool, proof you can watch. Each with one picture and three lines, each linking to its guide |
| The proof report, shown | A real screenshot of the sample report with one test case open, and a link to open the sample itself |
| Which tools, honestly | The hosts table as a row of names grouped by level: tested live, built from the docs, advisory |
| What it will not do | A short, plain section: it is a guardrail against drift, not a sandbox, with a link to the full list of limits. On the first page, not buried |
| Start | The install commands again, for Claude Code and for other tools, and the four commands of a first phase |
| Footer | Licence, GitHub, changelog, privacy |
| Link previews | A page title and description on every page, the tags link previews read, and a preview image drawn in Pencil at 1200 by 630 |
| Found by search and by AI tools | A sitemap, a robots file, a canonical address on every page, structured data for the site and for each guide's breadcrumb, and an `llms.txt` that lists the main pages in plain text |
| A page for a wrong address | A 404 page in the site's style with links back |
| The same images in both places | The README's pictures from phase 12 and the site's come from the same exports |
| `plugin.json` | Its homepage and documentation addresses point at the site |

## Out of scope

- Animation beyond what the browser gives for free. No scroll effects, no video background.
- A blog or articles section.
- Analytics, cookie banners, sign-up forms. The site collects nothing.
- A custom domain.
- Translations.

**Removes tests:** none

**Locked tests:** tests/website-landing.test.mjs

**Gate runs:** node --test tests/website-landing.test.mjs

**Budget:** 1,600 lines, 22 files

## Decisions

- Design before build, and the design is reviewed from exported images, the way phaseproof asks of any phase with screens. The page is built from the approved exports, not adjusted by eye afterwards.
- The page shows the product, not a drawing of the idea of it. The terminal is the real transcript from the README. The report is a real screenshot. If either looks weak on the page, the product gets the finding, not a prettier mock-up.
- The owner's standing rules for design apply: flat, solid buttons with no gradient and no glow; not the black-and-neon look of a generic AI tool; nothing cramped. The palette is phaseproof's own paper, ink and green.
- The limits section is on the landing page. The README's most trusted sentence is "a guardrail against drift, not a security boundary", and a site that hides it would claim more than the product does.
- Everything is static and served from the site. No fonts, scripts or images from another host, so the privacy page stays true.
- The components are written for this site. Logixia's site is the model for how the pieces fit together, not a source of code or styling.
- The owner's launch posts for 1.0 wait for this phase, so the link in them opens the finished page.
