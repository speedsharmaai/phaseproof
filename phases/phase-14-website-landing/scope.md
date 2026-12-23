# Phase 14 - the landing page

**Goal:** The first page of the site makes a visitor understand phaseproof in one screen and want to try it. It is designed in Pencil first, then built to match, and it looks right on a phone, in light and in dark, and when someone pastes the link into a chat.

**Done when:** The live home page shows, without scrolling on a laptop, what phaseproof is, the refused write, and one way to install; every section in `screens.md` is on the page in both themes at 390 and 1440 pixels wide and passes the design review against the Pencil exports; the page scores at least 90 for performance, accessibility and search in Lighthouse's mobile run; pasting the address into a link preview shows the preview image drawn for the site; and a fresh install of the plugin reports version 1.0.2 with its homepage pointing at the site.

## Who this is for

The visitor with thirty seconds. They arrived from a post or a search. They will read a headline, look at one picture, maybe scroll once. The page has to answer "what is it, is it for me, how do I start" in that time.

## In scope

| Item | Notes |
|---|---|
| The design, in Pencil | The landing page at desktop and phone width, light and dark, in `phaseproof.pen`, in the colours and type already there. Exported and reviewed before any of it is built. Listed in `screens.md` |
| The first screen | A headline, one supporting sentence, the refused-write transcript drawn as a terminal, and the install command with a copy button |
| How a phase flows | The swimlane picture redrawn for the page: you, the builder, the independent checks; where code is locked and where it opens |
| Three things it does | Any model, any tool, proof you can watch. Each with one picture and three lines, each linking to its guide |
| The proof report, shown | A real screenshot of the sample report with one test case open, and a link that opens the sample, which the site has served since phase 13 |
| Which tools, honestly | The tools as a row of names grouped by level: tested live, built from the docs, advisory. Tools marked "not supported yet" are left off. The names and levels are read at build time from `scripts/lib/hosts.mjs`, the same table `phaseproof hosts` prints |
| What it will not do | A short, plain section: it is a guardrail against drift, not a sandbox, with a link to the full list of limits. On the first page, not buried |
| Start | The install commands again, for Claude Code and for other tools, and the four commands of a first phase |
| Footer | Licence, GitHub, changelog, privacy |
| The preview image | Drawn in Pencil at 1200 by 630, replacing the stand-in from phase 13 |
| The page for a wrong address | Restyled to match the landing page |
| `plugin.json` | Its homepage and documentation addresses point at the site |
| Release | Version 1.0.2, changelog, tag and GitHub release |

## Out of scope

- Animation beyond what the browser gives for free, except the phase flow: it is animated, asked for by the owner on 2026-12-22 after seeing the design, with a button to pause it (task 3b). Nothing else moves. No scroll effects, no video background.
- A blog or articles section.
- Titles, descriptions, the sitemap and `llms.txt`. Phase 13 did those.
- Structured data for search engines. Later, if search traffic shows it is worth it.
- Analytics, cookie banners, sign-up forms. The site collects nothing.
- A custom domain.
- Translations.

**Removes tests:** none

**Locked tests:** website/tests/landing.test.mjs

**Gate runs:**
- pnpm --dir website install --frozen-lockfile --ignore-scripts
- pnpm --dir website build
- node --test website/tests/built.test.mjs website/tests/landing.test.mjs

**Budget:** 1,600 lines, 45 files

## Decisions

- Design before build, and the design is reviewed from exported images, the way phaseproof asks of any phase with screens. The page is built from the approved exports, not adjusted by eye afterwards.
- The page shows the product, not a drawing of the idea of it. The terminal is the real transcript from the README. The report is a real screenshot. If either looks weak on the page, the product gets the finding, not a prettier mock-up.
- The owner's standing rules for design apply: flat, solid buttons with no gradient and no glow; not the black-and-neon look of a generic AI tool; nothing cramped. The palette is phaseproof's own paper, ink and green.
- The limits section is on the landing page. The README's most trusted sentence is "a guardrail against drift, not a security boundary", and a site that hides it would claim more than the product does.
- Everything is static and served from the site. No fonts, scripts or images from another host, so the privacy page stays true.
- The components are written for this site. Logixia's site is the model for how the pieces fit together, not a source of code or styling.
- The owner's launch posts for 1.0 wait for this phase, so the link in them opens the finished page. The 30 days of "the one number" in `phases/README.md` are counted from those posts, not from the 1.0 tag.
- The checks on the built page run in the docs workflow, where the site is built, like phase 13's. They are not part of the plugin's own test run.
- The design is drawn in the Pencil document `phaseproof.pen`, which the Pencil app keeps in its own documents folder, not in this repository. What is committed is the exported images.
- This repository does not run phaseproof on itself, so the design reviewer's reports are saved beside the phase, in its folder, and not under `.phaseproof/reviews/`.
