# Phase 16 tasks

## 1. Before the build

- [x] Phase 14 is merged, released and tagged `v1.0.2`. This phase branches from it
- [x] Export every frame of "Website docs" and "Website docs dark". A frame taller than 8,192 pixels is exported in parts and joined. Full-size copies, 1440 or 390 wide, stay in `_launch/docs-design/exports/` for the comparison. Committed copies go to `docs/design/exports/website-docs/` as the first 2,400 pixels of each, desktop at half size, 5 MB in all at most, because everyone who installs the plugin downloads them. Both are named `<page>-<width>-<theme>.png`, or `state-<name>-<width>.png`, and `screens.md` lists the names
- [x] Doc review of this plan
- [x] The owner's approval, given in advance on 2026-12-22 for the phases that follow

**Check:** `git tag -l v1.0.2` prints the tag, `docs/design/exports/website-docs/` holds the 46 files listed in `screens.md`, and the doc review ends with `VERDICT: PASS`.

## 2. Style

- [ ] Pictures of the landing page at 1440 and 390 in both themes, menu and search closed, with reduced motion on so the phase flow stands still, before anything changes
- [ ] `theme/docs/` with one small file per part: page, code, table, sidebar, outline, local bar, search, page end
- [ ] Every rule for the page, code, tables, sidebar, outline, local bar and page end is limited to the docs pages. The search box and the top menu are shared with the landing page: the search box changes there too, on purpose, and the top menu stays as phase 14 made it
- [ ] The copy button has its own column beside the code. A long line scrolls inside the code's part and never under the button
- [ ] `!important` only where VitePress's own scoped rule wins otherwise
- [ ] Contrast at least 4.5 to 1 for text, in both themes
- [ ] A visible focus ring on every link and button

**Check:** After a build, the landing page's pictures, taken the same way, are identical to those taken before this section. Tabbing through `guide/start-a-project` shows a focus ring on every stop in both themes.

## 3. Markup

- [ ] A markdown rule that writes each cell's column name and the table roles. A plain function in its own file, tested without VitePress
- [ ] The closing line in the slot after the page
- [ ] Search, without replacing VitePress's component: in `themeConfig.search.options`, `disableDetailedView: true` and `translations.modal` for "to move", "to open" and "to close". In the style: the page name under the heading by reversing the order, the "#" hidden, the arrow icons replaced by the words "Up and down" and "Enter", and the line "Try one word, or a command such as approve." as generated content after "No results". The keys keep their `aria-label`

**Check:** The unit test of the markdown rule passes without VitePress. With JavaScript off, `reference/hosts` at 390 wide shows each value under its column's name, and the closing line is there.

## 4. Tests

- [ ] Every body cell on every built page has its column's name in `data-label`, shown or not, and every table its roles
- [ ] The docs closing line, found by its class `pp-docs-foot`, is once on each of the sixteen pages and not on the landing page or the 404 page
- [ ] The words of each built page are those of its source (`docs/guide`, `docs/reference`, `CHANGELOG.md`), so the build loses none
- [ ] Every class the docs stylesheet names is in the built HTML or JavaScript. The built CSS is not searched
- [ ] Nothing is loaded from another host
- [ ] Add `website/tests/docs-pages.test.mjs` to the `node --test` line in `.github/workflows/docs.yml` and `.github/workflows/docs-check.yml`
- [ ] By hand before the merge: `git diff --exit-code v1.0.2 -- docs/guide docs/reference` prints nothing, and `git diff v1.0.2 -- CHANGELOG.md` shows only the 1.0.3 entry

**Check:** The three commands under "Gate runs" exit 0. Removing the markdown rule, removing the closing line, and renaming one class in the stylesheet each make `docs-pages.test.mjs` fail.

## 5. Look

- [ ] Pictures of the built pages at 1440 and 390, beside the exports
- [ ] The position of every heading, design against built, measured by a script
- [ ] 320, 768, 1024 and 1280: nothing scrolls sideways except the inside of a code block
- [ ] The six states: page menu, outline and top menu open on the phone, search open on both, search with nothing found
- [ ] Contrast of the twelve pages in dark that were not drawn
- [ ] Lighthouse, three pages, three runs each

**Check:** `progress.md` has the table of heading positions (design, built, difference), the six states beside their exports, and the three Lighthouse results per page.

## 6. Close

- [ ] Design review: PASS
- [ ] Code review: PASS
- [x] `phases/README.md`: this phase in the table before 15 as 1.0.3, 15's releases as 1.0.4 and 1.0.5, "sixteen phases" in the opening, and one sentence on this phase after the one on 13 and 14
- [x] `phases/phase-15-typescript/`: its releases move up by one. 1.0.3 becomes 1.0.4 in `scope.md` "Two releases" and in `tasks.md` sections 3, 6, 7 and 8. 1.0.4 becomes 1.0.5 in `scope.md` "Two releases" and in `tasks.md` section 11. Its starting point moves from 1.0.2 to 1.0.3 in `scope.md` "Done when" and "A golden test", and in `tasks.md` section 1 (the branch and the approved project) and the Check of section 11
- [ ] Version 1.0.3 in `.claude-plugin/plugin.json` and `package.json`, the release pins that rule 2 of `phases/README.md` allows (today `tests/sim-release.test.mjs`), changelog entry, pull request, green CI, merge, tag `v1.0.3`, GitHub release
- [ ] The live site checked: every point of "Done when"

**Check:** The live run of "Done when" is recorded in `progress.md`, and a fresh install reports 1.0.3.
