# Phase 16 design review

The reviewer's own report. What was changed after it is in `progress.md`, under "After the reviews".

VERDICT: PASS

No blockers and no majors. The build is very close to the design at 390 and 1440, in light and dark, and all six state pictures match. The eight findings below are all minor.

All picture paths are under `_launch/docs-design/`. Theme files are under `website/.vitepress/theme/`. I changed nothing.

### Findings

- [minor] `built/files-1440-light.png` (also 1440-dark, 390-light, 390-dark) - the folder tree in the first code block, and the small tree under "The proof report folder". **Not in the builder's list.**
  - Design (`exports/full/files-1440-light.png`): solid tree lines in the text colour, with all descriptions in one straight column.
  - Build: thin grey tree lines, and names pushed right. The description column shifts by about 6 px between top-level rows and nested rows. Everything is still readable.
  - Likely cause: `index.ts` loads only the latin files of JetBrains Mono. None of the character ranges in the package's `400.css` covers the line-drawing characters, so a fallback font draws them. The result will probably vary by computer.
  - Fix: self-host a small JetBrains Mono subset covering U+2500-257F, plus the tick U+2714. Importing more `@fontsource` subsets will not help.

- [minor] `pairs/start-a-project-390-light-5.png` - page end on a phone when there is no previous page.
  - Design: about 29 px between the divider and the Next card.
  - Build: about 45 px, and the page ends 8 px lower than drawn.
  - Cause: VitePress always outputs both pager boxes, so the empty one still takes the 16 px row gap set in `docs/page-end.css`. By the same logic, `what-it-runs-and-sends` has 16 px extra below its only card.
  - Fix: below 640 px only, `#VPContent .VPDocFooter .pager:empty { display: none; }`. Do not apply it at 640 px and up, where it would move the Next card into the left column.

- [minor] `built/what-the-gate-cannot-stop-1440-light.png` - the "On this page" outline on the right.
  - Design: "The code review and the gate" and "Warnings about tests and size" each fit on one line.
  - Build: both wrap, leaving "gate" and "size" alone on a second line. Nothing is cut.
  - Fix: give the entries a few px more width, or accept it and note it in progress.md.

- [minor] `pairs/config-1440-dark-2.png`, `pairs/config-1440-dark-3.png` - "Default models" table, Model and Effort columns.
  - Design and build: both break inside the word, "mediu / m" and "sonne / t". This is a flaw in the design, not a departure, but visitors will notice it.
  - Fix: keep these values on one line at 640 px and up, for this table only. A rule for all tables could change the Script column on `what-it-runs-and-sends` and move its headings.

- [minor] `pairs/commands-390-light-5.png` - top edge, the `sim init` line of the "Every option" block.
  - Design: breaks before `<api>=<spec>`, so the characters stay separate.
  - Build: breaks after `<api>=`, and the font joins `>=` into one symbol that looks like "greater than or equal". A reader could misread the command.
  - Fix: `font-variant-ligatures: none` on code.

- [minor] `pairs/commands-1440-dark-2.png` (row `phaseproof sim`), `pairs/commands-390-light-3.png` and `-4.png` - options split across lines.
  - Design and build: on the laptop `--online` splits between its two hyphens. On the phone `--` is left at the line end, away from `phase`, `new-base` and `effort`.
  - Fix (optional): prevent breaks inside an option name.

- [minor] `built/no-js-hosts-390.png` - page end with JavaScript off.
  - Design: a date after "Last changed:".
  - Build: the label with no date.
  - Fix (optional): write the date at build time, or hide the line until there is one.

- [minor] `built/copied-1440.png`, `built/copied-390.png` - copy button after a click.
  - Build: the only sign is a small grey tick inside the icon on a pale green square, which is easy to miss.
  - Fix (optional): draw the tick in the accent green.

### The builder's reported differences

- **(a) Phone top menu keeps phase 14's look:** acceptable. tasks.md section 2 says it stays as it was.
- **(b) Search:** acceptable.
  - Listing every result is better than stopping at seven.
  - "x" clearing the field is fine, because the laptop shows Esc and the phone has a back arrow. The plan also keeps VitePress's own search component.
  - I saw no green edge on the field in the search exports either, so I do not count that as a difference.
- **(c) One phone code block breaks at "/" elsewhere:** harmless, but undercounted. Please correct progress.md. I saw different line breaks in:
  - two blocks on `start-a-project`
  - `scope-lines` (`test/ otp.test.js`)
  - `files` (`approvals/phase-01.json`)
  - `commands` (`<default|lean|max>` and `<api>=`)
- **(d) Page ends up to 14 px taller, icons a shade off:** barely visible. The one part worth fixing is the empty pager gap above. The icon shades need no change.
- **(e) Search restyle on the home page:** acceptable, as scope.md decides it. I saw the home page only at 390 light with search closed.

### Checked

**Pairs**
- All six states: page menu 390, outline 390, top menu 390, search 390, search 1440, search empty 1440
- start-a-project: 1440-light 1, 3; 1440-dark 1-3; 390-light 1-5; 390-dark 1, 4, 5
- models-and-reviewers: 1440-light 1, 3, 5; 1440-dark 2, 4, 6; 390-light 1, 3, 5; 390-dark 2, 4, 6
- commands: 1440-light 1, 3, 4, 6; 1440-dark 2, 5; 390-light 1, 3, 4, 5; 390-dark 2, 6
- config: 1440-light 1; 1440-dark 2, 3; 390-light 1, 3, 4; 390-dark 2, 5
- hosts: 1440-light 1, 2; 390-light 1, 2, 3
- other-tools: 1440-light 1, 2, 3, 5; 390-light 1, 2, 3, 5
- read-a-proof-report: 1440-light 1, 2, 3; 390-light 1, 2, 3, 5

**Full-page design against build, light, 1440 and 390**
- scope-lines, files, bound-facts, what-it-runs-and-sends, adopt-an-existing-project, simulate-a-system, what-the-gate-cannot-stop, scenarios, changelog
- models-and-reviewers 390 light and commands 390 dark

**Built dark pages**
- 1440: files, hosts, what-the-gate-cannot-stop, adopt-an-existing-project, bound-facts, scope-lines, what-it-runs-and-sends, other-tools, scenarios, changelog, simulate-a-system, read-a-proof-report
- 390: files, scope-lines, bound-facts, hosts, adopt-an-existing-project, read-a-proof-report, simulate-a-system, what-the-gate-cannot-stop, what-it-runs-and-sends, scenarios, other-tools, changelog, commands
- The dark state pictures: page menu, outline, top menu, search at both widths, search empty 1440

**Others**
- copied-1440, copied-390, no-js-hosts-390, outline-commands, outline-models-and-reviewers, landing-after/390-light

**Seen only as overall layout, too reduced to read**
- changelog at both widths
- at 390: simulate-a-system, what-the-gate-cannot-stop, other-tools dark, and the full-page models-and-reviewers and commands pictures

**Not checked**
- Safari, Firefox, a real phone, a screen reader
- Hover, focus rings, scrolling long code lines, and widths other than 390 and 1440
- Pair slices not listed above
- Contrast ratios, heading offsets, sideways scroll and "home page otherwise unchanged". I did not re-measure these; they rest on the builder's figures in progress.md. By eye, nothing in the dark pages looked too faint.
