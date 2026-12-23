# Phase 16 - the docs pages, designed

**Goal:** A reader who leaves the landing page for a guide stays on the same site. The sixteen docs pages get the type, colours and spacing of the landing page, as designed in Pencil, and they are easier to read on a phone.

**Done when:** On the live site, all sixteen docs pages in light and the four drawn in dark match their Pencil exports at 1440 and 390 pixels wide: every heading starts within 8 pixels of the export, measured from the heading before it, and the design review passes. The changelog is compared from its 1.0.1 entry down, and "Use another tool" without its section "Without Claude", so the distance from that heading to the next one is not compared: both got new text after the design was drawn. The other twelve pages in dark have text contrast of at least 4.5 to 1. The guide and reference sources are unchanged since `v1.0.2`, and the changelog differs only by its new entry. At 390 wide no page scrolls sideways and every table can be read without swiping. In Lighthouse's mobile run, the middle of three runs is at least 90 for performance, accessibility and search on `guide/start-a-project`, `reference/config` and `changelog`. A fresh install reports version 1.0.3.

It has number 16 because 15 was planned first. It is built before 15.

## Who this is for

Someone who decided to try phaseproof and is now reading how. On a laptop they jump between the sidebar and the outline. On a phone they followed a link to one page and want the answer on it.

## In scope

| Item | Notes |
|---|---|
| Page type | Headings in Fraunces, the opening paragraph larger and muted, body text at 17 on 28 |
| Code | Blocks as cards with a copy button that is always there, 44 by 44. Inline code as a small neutral label |
| Tables | Rounded cards. On a phone each row becomes a small stack. In a table of three or more columns, each value after the first shows its column's name |
| Sidebar and outline | The active page marked in green. Long outline entries wrap instead of being cut |
| Phone bar and menus | The page menu, the outline and the top menu, with rows at least 44 high; the top menu keeps its 56 |
| Search | The search box, its results and "nothing found" in the same style |
| The end of a page | Previous and next as cards, then the closing line with GitHub, changelog and privacy |
| Release | Version 1.0.3, changelog, tag and GitHub release |

## Out of scope

- The words. A mistake found on the way gets its own pull request, so this one can be checked by "no word changed".
- The landing page and the page for a wrong address. Phase 14 made them.
- New pages, a new order of pages, versions of the docs, translations.
- Another search engine. The built-in local search stays.
- Colours in code beyond the three the design has.

**Removes tests:** none

**Locked tests:** website/tests/docs-pages.test.mjs

**Gate runs:**
- pnpm --dir website install --frozen-lockfile --ignore-scripts
- pnpm --dir website build
- node --test website/tests/built.test.mjs website/tests/landing.test.mjs website/tests/docs-pages.test.mjs

**Budget:** 1,100 lines, 35 files

## Decisions

- **The design came out of the real pages.** The Pencil frames were made from the built site with a new stylesheet, so they hold the real text and real heights. That stylesheet is the starting point of the build, not something to copy unread: it was written to draw pictures and leans on `!important`.
- **VitePress stays, with its own components.** We style them and fill the slots it offers. Replacing the sidebar or the search would mean owning their keyboard and screen reader behaviour for a change of colour.
- **Table labels are written at build time,** by a rule in the markdown step, so they are there without JavaScript.
- **A stacked table is still a table to a screen reader.** Browsers drop table meaning when CSS changes how its parts are displayed, so the same rule writes the roles into the markup. On a phone the header row is hidden from sight only, not with `display: none`, so its names are still read.
- **The search box changes on the landing page too.** VitePress has one search box for the whole site and puts it outside the page. Giving it two looks would be more code and stranger to use.
- **Four pages are drawn in dark, not sixteen.** The rest use the same parts and colours. The review looks at the four against their exports and at the others for contrast.

## Risks

| Risk | What we do |
|---|---|
| A VitePress update renames a class and the style falls off quietly | The version is pinned in the lockfile. The test checks that each class the stylesheet names is in the built pages or the built script |
| Restyling hides something, such as the focus ring or the skip link | The review goes through one page by keyboard, in both themes |
| The style leaks into the landing page | The landing page's pictures are taken before and after, and compared |
