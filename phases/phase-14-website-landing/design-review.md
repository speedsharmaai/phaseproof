# Phase 14 design review

The reviewer's own reports, first round first. After the second round its first four minor points were folded in and the pages exported again.

## Round 1

The layout, type and both themes are in good shape. It fails on four blockers: one false claim in the limits section, two problems with the Codex start path, and an undrawn button state. All four are copy or small drawing fixes.

Findings that name one landing export apply to the other theme too. Paths are relative to docs/design/exports/website/.

### Findings

### Blockers

- [blocker] landing-desktop-light.png, landing-phone-light.png - "What it will not do", second row: "Shell writes are noticed right after."
  - This is false for three of the tools named in the section above it. `scripts/lib/hosts.mjs` and `docs/guide/other-tools.md` say a shell write is not seen at all on Copilot, Gemini and Antigravity.
  - On Claude Code and Codex some are missed too, such as gitignored paths and background processes.
  - An overclaim costs most here, because this is the honesty section.
  - Fix: "In Claude Code and Codex, most shell writes are reported right after. In the other tools they are not seen."

- [blocker] landing-desktop-light.png, landing-phone-light.png - Start, "Other tools, here Codex" block. The three commands run, but they do not leave a working setup. Missing compared with the Codex block in `_launch/phase12-readme.md`:
  - **No `cd your-project`.** `init` tracks whatever folder the terminal is in.
  - **No link that puts `phaseproof` on the PATH.** The Codex skills and the AGENTS.md section that `install` writes call plain `phaseproof` (`scripts/lib/install.mjs`), so those calls fail with "command not found".
  - **No `phaseproof allow claude`.** Without an allowed reviewer the first review cannot be fetched, and `approve` refuses.
  - **No mention of trusting the project and its hooks with `/hooks`.** The README says that until you do, "nothing is refused". A visitor would believe the gate is on when it is off.
  - Fix: use the README's block as it is, plus one line under it: "Then open Codex, trust the project, and trust the hooks with /hooks."

- [blocker] landing-desktop-light.png, landing-phone-light.png - Start, the numbered list.
  - `/phaseproof:kickoff`, `phase`, `approve` and `build` work only in Claude Code, but the list has no label. On the phone it sits directly under the Codex block.
  - In Codex the skills are `$phaseproof-phase` and `$phaseproof-build`, and approval is `phaseproof approve 01` in a terminal.
  - Fix: head the list "Your first phase, in Claude Code" and add a "Using Codex?" link to the other-tools guide.

- [blocker] all four landing exports - the "copied" state of the Copy button is not drawn anywhere. `screens.md` lists "resting, copied" for the first screen and again for Start.
  - Fix: draw it once per theme, for example "Copied" with a tick at the same button width, and export it.

### Majors

- [major] landing-phone-light.png, landing-phone-dark.png - terminal on the first screen.
  - It goes from the refusal straight to `/phaseproof:approve 01`. The product refuses that approval without a passing docs review, so the sequence shown cannot happen.
  - It also ends the refusal at "so code stays closed.", dropping what to do next. The rule is "The terminal and the report are the real ones."
  - Fix: put back "Sending them to the doc reviewer... VERDICT: PASS" and mark the terminal "abridged session".

- [major] landing-desktop-light.png, landing-desktop-dark.png - terminal on the first screen.
  - Lines are shortened without saying so: the `phases/phase-01-sign-in/` path, "(Opus)" and "The gate will run: npm test." are gone. The README labels its version "(abridged session)".
  - Fix: change the title bar to "Claude Code, abridged session", or restore the lines.

- [major] landing-desktop-light.png, landing-phone-light.png - "Any tool" text: "The same phases also install into Copilot, Gemini and others."
  - What installs there is the write gate and the owner-only guard. There are no skills, and phaseproof commands are typed in a terminal.
  - "Others" is only Antigravity. The picture above also shows Aider, which cannot be installed into, in the same chip style as the tools that can.
  - Fix: "The write gate also installs into Copilot, Gemini and Antigravity." Drop the Aider chip or give it a visibly weaker style.

- [major] landing-phone-light.png, landing-phone-dark.png - proof section, under "Open the proof and watch it run."
  - The crop shows only the "composer: changed" box: no verdict, case title, steps or video. `screens.md` asks for the sample report with one case open.
  - A first-time visitor cannot tell this is a report, and "composer" means nothing without the case title.
  - Fix: start with the case title and PASSED badge, then the before and after. A second crop stacked above would do.

### Minors

- [minor] all four landing exports - command text is small. I estimate 13.5 px in Start on desktop and in every command box on the phone, and about 14.5 px in the desktop first screen. I did not count this as breaking the 17/16 px rule, because that rule says body text. Fix: 15 px or more; the boxes have room or already wrap.
- [minor] landing-desktop-light.png, landing-desktop-dark.png - flow picture. The small labels are about 15 px, and "if the plan asks", "code and tests" and "runs your tests" nearly touch the right edge of their boxes (about 7 px, against 12 px on the left). Fix: widen the boxes by 12 to 16 px.
- [minor] landing-desktop-light.png, landing-desktop-dark.png - flow picture. "Plan review: PASS or FAIL" has only the pass route drawn. Fix: add a short return arrow to Plan, or change the label to "must pass".
- [minor] landing-desktop-light.png, landing-desktop-dark.png - proof section. The rules say the changed row should be seen first, but the eye goes to the large PASSED panel. The change sits small in the third column, whose dashed box almost touches the top edge. Fix: add top padding to that crop and put it in the middle or make it larger.
- [minor] all four landing exports - "Tell you the idea is good." is explained by "Proof covers the cases you wrote down, and nothing else.", which is a different limit. Fix: change the heading to "Test what you did not list."
- [minor] all four landing exports, not-found-light.png - "ten-minute guide". Nothing in `docs/guide/start-a-project.md` supports ten minutes. Fix: time it once, or say "Read the first-project guide".
- [minor] all four landing exports - Start does not say Node.js 20 or later is needed. The README does, right above the commands. Fix: one line under the heading.
- [minor] landing-desktop-dark.png - the theme switch is a moon in both themes, so it does not show what a click does. Fix: use a sun in dark.
- [minor] landing-phone-light.png, landing-phone-dark.png - the open menu is not drawn, so where GitHub and the theme switch go is left to the builder. Fix: draw it once.
- [minor] not-found-light.png - a red lock above "This page is not here." reads as "you have no access". Fix: remove it or use a neutral icon.

### Not verified
- **Pasting both `/plugin` lines at once.** One Copy button copies two slash commands. I could not test whether Claude Code runs them as two commands or reads them as one. Try it before building. If it fails, that is a blocker on the page's main action: give each line its own button, or use the terminal form in `docs/guide/start-a-project.md` (`claude plugin marketplace add ...`, then `claude plugin install ...`).
- **Exact contrast.** I judged colours by eye. Nothing is unreadable, but measure two that look close to 4.5:1: the grey "Claude Code" title in the terminal bar, and the grey small text on the pink Approve and Go live boxes in light.
- **Phone hit areas.** The Copy buttons are about 47 px high and pass. An image cannot show the touch area of the menu button, text links or footer links, so set each to at least 44 px in the build.

### What holds
- Every section in `screens.md` is present, in order, in both themes and at both widths.
- Tool names and levels match `hosts.mjs`, and "not supported yet" tools are left out.
- The main headline is six words and no section heading is over eight. Buttons are flat, with no gradient or glow.
- I found no overlapping text and no words cut off. The report crops end mid-card, which reads as a crop.
- By my measurement the desktop first screen fits a 1440 by 900 window without scrolling.
- The link preview reads well and its claims are true.

### Checked
- Full exports: landing-desktop-light.png, landing-desktop-dark.png, landing-phone-light.png, landing-phone-dark.png, not-found-light.png, link-preview.png
- Cut pieces: landing-desktop-light-0 to 3, landing-desktop-dark-0 to 3, phone-light-0, phone-light-4, phone-dark-0, phone-dark-4, landing-phone-dark-0, landing-phone-light-7
- Facts: the files you listed, plus `docs/guide/start-a-project.md`, `docs/guide/read-a-proof-report.md`, `docs/guide/models-and-reviewers.md`, `bin/phaseproof.mjs`, `scripts/phaseproof.mjs`, `scripts/lib/install.mjs`, `skills/kickoff/SKILL.md`. I read these and ran nothing.

VERDICT: FAIL

## Round 2

All four blockers and all four majors from the first round are fixed, and the changes broke nothing serious. What is left is minor and can be settled while building. Paths are relative to docs/design/exports/website/.

### First-round blockers and majors

| Finding | Now | What I saw |
|---|---|---|
| Limits row on shell writes | Fixed | It matches `hosts.mjs`: "most" are reported in Claude Code and Codex, and not seen in the others. |
| Codex block | Fixed | It has the clone, the link, `cd your-project`, `init`, `install codex`, `allow claude` and the `/hooks` line. If the folder name is wrong, the `&&` chain stops before `init`, so it cannot set up the wrong folder. I found no prompt in the `install` or `allow` code. |
| Numbered list had no tool name | Fixed | It is headed "Your first phase, in Claude Code", with a link to the Codex version. |
| "Copied" state missing | Fixed | It is drawn for desktop and phone, in both themes. |
| Phone terminal skipped the review | Fixed | The full refusal, the plan being written and "VERDICT: PASS" now come before the approval. |
| Desktop terminal shortened without saying so | Fixed | The title bar says "Claude Code, abridged session". |
| "Any tool" text and Aider chip | Fixed | It says only the write gate installs into Copilot, Gemini and Antigravity. The Aider chip is gone. |
| Phone report had no context | Fixed | The case title, PASSED and "It changed, as the plan for this phase says it should" sit above the before and after. |

The Claude Code install question is settled too. `docs/guide/start-a-project.md` shows both `claude plugin` commands with the output they print.

### Findings (all minor)

- [minor] landing-desktop-light.png, landing-phone-light.png (both themes) - Codex block in Start.
  - `phaseproof init` works only if `~/.local/bin` is on the PATH, and a default Mac shell does not have it there. The visitor would see "command not found".
  - I rate it minor because it fails visibly and the README has the same gap. It is still the one I would fix first.
  - Fix: add "~/.local/bin has to be on your PATH." to the line under the block.
- [minor] landing-desktop-light.png, landing-phone-light.png (both themes) - same block. `phaseproof allow claude` stops with an error if the `claude` program is not installed, which is likely for someone who uses only Codex. Fix: add "No Claude? Use allow codex." to the same line.
- [minor] landing-desktop-light.png, landing-desktop-dark.png - "Any tool" column. The text is now two lines, so "Set up another tool" sits about 26 px higher than the links beside it. `screens.md` also asks for three lines. Fix: add "There you type its commands in a terminal." That is true for those three tools and brings the link back in line.
- [minor] all four landing exports - limits row: "The other tools don't see them." It is phaseproof that does not see them, not the tools. Fix: "In the other tools, phaseproof doesn't see them."
- [minor] landing-desktop-light.png, landing-desktop-dark.png - the first line of that same row is about 78 characters, and the rule says about 70. Fix: narrow the text column a little.
- [minor] link-preview.png - it still goes from the refusal straight to the approval. That is acceptable for a four-line preview, and the line below says "Plan first. You approve. Then it builds." No change needed unless you redraw it.

### The two you left on purpose
- **Desktop report picture:** fine to keep. It is the real report, and matching the README is a good reason.
- **Command text at 13.5 to 14.5 px:** fine to keep. It is readable, and the size rule covers body text.

### Broken by the changes?
- I found no clipping, overlap or cut-off words in either theme or width. The longest command in the first screen clears the Copy button by about 15 px.
- "Copied" fits its desktop button with about 9 px each side. Fix the button's width in the build so it does not jump when pressed.
- The desktop first screen still fits a 1440 by 900 window.
- The shorter flow labels, the sun icon in dark, the phone menu, the new 404 icon, the Node.js line and the renamed guide link all read well.

### Not verified
- I ran no commands. The command checks come from reading the code and guides.
- The contrast figures are yours. They fit what I see, but the dark terminal title at 4.53 has almost no room, so use the exact colour values in the build.
- Phone menu rows are about 56 px apart. An image cannot show the touch area of the menu button, text links or footer links, so set each to at least 44 px in the build.

### Checked
- Full exports: landing-desktop-light.png, landing-desktop-dark.png, landing-phone-light.png, landing-phone-dark.png, not-found-light.png, link-preview.png, states-light.png, states-dark.png
- Cut pieces: landing-desktop-light-0 to 3, landing-desktop-dark-0 to 3, phone-light-0, phone-light-4, phone-dark-0, phone-dark-4
- Files: the updated `screens.md` and `scripts/lib/providers.mjs`, plus the product files from the first round

VERDICT: PASS

## Round 3, the built page

The page as built at `afb85b4`, against the exports. The picture names are files outside git.

VERDICT: FAIL

No blockers, four majors. At 1440 the page looks like the design in both themes: every section is there, in order, with the right colours and words. The majors are on the phone and at tablet width, and look like small CSS fixes.

Sizes marked "about" are measured from the pictures. Other values are read from the code.

### Findings

#### Blockers

None.

#### Majors

- [major] pairs/phone-light-1 to 4.png, pairs/phone-dark-1 to 4.png - phone text is set smaller than the design.

  | Text | Built | Design, about |
  |---|---|---|
  | Section headings | 33 px | 34 px |
  | Lead sentences | 17 px | 18 px |
  | Row headings in "What it will not do" | 21 px | 23 px |

  - This is why "Start your first phase." fits on one line where the design has two, and why "Which tools, and how sure we are." breaks at a different word.
  - `progress.md` calls this wrapping. It is a size difference, so it is worse than the file admits.
  - Fix: use the design's sizes in the phone rules of `landing.css` and `HomeLimits.vue`.

- [major] menu-light.png, menu-dark.png, pairs/phone-light-1.png, pairs/phone-dark-1.png - the phone top bar and open menu are out of line with the design.
  - **Top bar:** the logo starts 26 px from the edge and the headline under it at 20 px. In the design both start at 20. The menu icon also stops about 17 px further from the right edge than drawn. The logo is 32 px, drawn at 36.
  - **Open menu:** the links start about 25 px to the right of the logo. The design lines them up with it. They are 16 px regular, drawn at about 18 px medium.
  - **Theme row:** there is about 71 px above "Dark theme", against 56 between the other rows. Its icon does not line up with the close icon.
  - **Close icon:** grey, drawn in the ink colour.
  - Fix: use a flat 20 px side margin for the bar and the menu on phones (`nav.css` now uses 6.67% of the width), 56 px rows, 18 px links and an ink close icon. The regular weight can stay, for the reason in `progress.md`.

- [major] pairs/phone-light-2.png, pairs/phone-dark-2.png, w320.png, w1024.png - the "Order total" row, the one thing the eye should reach in that card.
  - At 390 the numbers spread out with a long thin arrow until they almost touch "Order total". The design has a short arrow and compact numbers at the right.
  - At 320 and 1024 the row breaks into "10.01 →" over "10.02". By my calculation it also breaks at 360, a common Android width, and up to about 1260 on desktop.
  - Fix: use the drawn arrow icon instead of the font's arrow, the design's tighter spacing and slightly smaller text on the phone, and keep the numbers on one line. At 320 let the label wrap, not the numbers.

- [major] w1024.png - the desktop layout starts too early, so a tablet held sideways gets a shrunken page.
  - The flow drawing is scaled to about 0.71. Its small labels show at about 10.7 px and its lane names at about 11.4 px, too small for the picture that explains the product.
  - "GitHub Copilot CLI" breaks onto two lines inside its chip. The third chip has a fixed 88 px right margin that leaves it no room.
  - Fix: keep the list of steps and the stacked cards up to about 1200 px. Task 3b says 1024, so change that line too.

#### Minors

- [minor] pairs/desktop-light-1.png, pairs/phone-light-1.png (both themes) - the sentence under the main headline sits closer to it than drawn, by about 9 px on desktop and 5 px on the phone. `HomeHero.vue` asks for 30 and 24 px, but a stronger rule in `landing.css` (`.pp-section p.pp-lead`) sets 16. Fix: make the first screen's rule win, then compare again.
- [minor] pairs/phone-light-1.png, pairs/phone-dark-1.png - in the terminal, the refusal sits about 7 px closer to "Write(src/auth/otp.ts)" than drawn. The desktop margin of 4 px still applies on the phone. Fix: 12 px there.
- [minor] pairs/desktop-light-1.png, still-plan.png - "Plan review" ends about 6 px from the right edge of its box, with 12 px on the left. The design leaves about 11. Fix: tighten that label slightly or widen the box.
- [minor] pairs/desktop-light-1.png, pairs/phone-light-1.png (both themes) - the Pause icon is two thin lines. The design has two outlined bars, which are easier to recognise. Fix: draw the two bars.
- [minor] pairs/desktop-light-1.png, pairs/desktop-light-2.png (both themes) - "Pause" and "Open the sample report" sit about 11 px higher against the sentence beside them than drawn. Fix: move them down and keep the 44 px height.
- [minor] pairs/desktop-light-2.png, pairs/desktop-dark-2.png - the report picture starts about 14 px closer to its sentence, and the thin outline around it is missing. It shows most in dark. The flow drawing is also about 8 px closer to its sentence. Fix: add the space and a 1 px border.
- [minor] pairs/desktop-light-1.png - the theme icon stops about 12 px short of the right margin that the terminal and "Pause" line up with. Fix: pull the button right by 12 px.
- [minor] still-plan.png, phone-flow-plan-light.png, phone-flow-plan-dark.png - before approval, a closed padlock sits beside the words "Code open". The picture and the words disagree. Fix: fade that whole title until approval.
- [minor] w768.png, w1024.png - the first screen is a centred 640 px column while the logo and every other section start at the left margin. The gap is about 13 px at 768 and 124 px at 1024. Fix: start it at the left margin.
- [minor] w768.png - the two report pictures stack in a narrow column with the right half empty. Fix: put them side by side from about 740 px.
- [minor] pairs/phone-light-2.png, pairs/phone-light-4.png (both themes) - small spacing drift. The insides of the cards are inset about 24 px, drawn at 18. The numbered steps are indented 44 px, drawn at about 34. The footer sentence is 17 px, drawn at about 16. Fix: use the drawn values.
- [minor] pairs/phone-light-1.png, pairs/phone-dark-1.png - the dashed outlines of the two zones are finer than drawn. This is mostly how the browser draws dashes. Fix: note it in `progress.md`, or draw them as SVG like the desktop ones.
- [minor] refused.png - when copying fails, the error is clear and says what to do, but the headline and commands jump up about 16 px. Fix: keep space for the message, or align the column to the top.

### What holds

- **Words:** the copy matches the design and `screens.md`. Tool names and levels match `hosts.mjs`. The shell-writes limit and the Codex notes are the corrected versions from the earlier rounds. I found no false claim.
- **Rules at 1440 and 390:** body text is at least 17 px on desktop and 16 on the phone. Buttons are flat and solid, with no gradient or glow. Nothing is clipped or overlapping.
- **Tap targets:** 44 px or more in the code I read for the copy buttons, footer links, theme switch, menu button and the shared style behind the arrow links.
- **Contrast:** nothing looks unreadable in either theme, and the colour values are the design's. I estimated a few pairs and did not run a contrast tool.
- **"Copied" state:** matches the drawing and keeps the button's width.
- **Flow animation:** the marked step, the FAIL route and the change from locked to open are easy to follow in the four stills.
- **Page not found and link preview:** both match their exports apart from a few pixels.
- **Search button and regular-weight top bar links:** acceptable, as `progress.md` says.

### Not verified

- **Report pictures at 320, 768 and 1024.** They are blank in w320.png, w768.png and w1024.png. They load only when scrolled to and do appear at 390 and 1440, so I read this as a screenshot problem. Take those three again after scrolling down.
- **The Play state.** The code has it, but no picture shows it. Add one with reduced motion on.
- **The motion itself,** the keyboard focus order, and Safari and Firefox. I saw stills only and ran nothing.

### Checked

- **Pairs:** desktop-light-1 to 4, desktop-dark-1 to 4, phone-light-1 to 4, phone-dark-1 to 4. They were still being made when I started. I opened all 16 once they were ready.
- **Exports:** landing-desktop-light, landing-desktop-dark, landing-phone-light, landing-phone-dark, states-light, states-dark, not-found-light, link-preview
- **Built:** desktop-light, desktop-dark, phone-light, phone-dark, still-plan, still-approve, still-fail, still-go-live
- **Browser pictures:** 404-desktop-light, 404-desktop-dark, 404-phone-light, 404-phone-dark, menu-light, menu-dark, copied-desktop, copied-phone, refused, w320, w768, w1024, phone-flow-plan-light, phone-flow-plan-dark, phone-flow-approve-light, phone-flow-approve-dark
- **Site pictures:** og.png, report-light.png, report-phone-case-light.png
- **Files:** scope.md, screens.md, tasks.md, design-review.md, progress.md, the theme's CSS, the home page components except `ArrowLink.vue`, `commands.ts`, `flow/story.ts`, `hosts.json`, `scripts/lib/hosts.mjs`

## Round 4, the built page again

The page as built at `bb970db`, against the exports. After this report the small findings were fixed: the limits spacing, the footer size, the Pause icon, the links in the top bar, where "Play" ends, the touch height of the Codex guide link, the three links that did not line up, the doubled line break in the Codex block, and the flow heading below 1200. Left as they are: below about 1430 pixels the first install command takes two lines, and at 320 a long path breaks inside a word.

VERDICT: PASS

No blockers and no majors; 9 minors. At 1440 and 390, light and dark, the built page looks like the Pencil design on a normal look. All four round 3 majors are fixed. Of the 13 round 3 minors, 12 are fixed and one (the Pause icon) is partly fixed.

Picture names are relative to `_launch/phase14-images/`. Code names are relative to `website/.vitepress/theme/`. Sizes marked "about" are measured from the pictures; the others are read from the code.

### Findings

**At 1440 and 390**

- [minor] pairs/desktop-light-3.png, pairs/desktop-dark-3.png - "What it will not do". The first line sits about 9 px closer to the heading than drawn. The rows and "Read the full list of limits" then run about 10 px higher. The table in `progress.md` hides this because it lists only section tops. Fix: `margin-top` of about 45 px instead of 36 on the list in `components/HomeLimits.vue`.
- [minor] pairs/desktop-light-4.png, pairs/desktop-dark-4.png - the footer sentence is 17 px and about 6% wider than drawn, which fits 16. Round 3 fixed this on the phone only. Fix: 16 px on desktop too, in `components/HomeFooter.vue`.
- [minor] pairs/desktop-light-1.png, pairs/phone-light-1.png (both themes) - the Pause icon now has two outlined bars, but they are slightly narrower than drawn. `components/PpIcon.vue` draws them 4 by 16; the drawing looks nearer 5 by 18. Fix: use the current lucide "pause" shape the brief names.
- [minor] pairs/desktop-light-1.png, pairs/desktop-dark-1.png - the four top bar links sit about 8 to 10 px further right than drawn, so GitHub is closer to the theme icon. Fix: about 8 px more space before the icon.
- [minor] built/play-desktop-light.png, built/play-desktop-dark.png - "Play" stops about 16 px short of the right margin that "Pause" lines up with. This comes from keeping the button's width the same. Fix: align the icon and word to the right on desktop and keep the width.
- [minor] pairs/phone-light-4.png, pairs/phone-dark-4.png - "The Codex guide" is an inline link with a line height of about 24 px. `screens.md` asks for 44 for anything a finger uses. "The same phase in Codex" below it opens the same page at full size, so nobody is stuck. Fix: add vertical padding, or note the exception in `screens.md`.

**At other widths**

- [minor] built/w1200.png, built/w1280.png - the first install command wraps, so the box has three lines instead of two. 1280 is a common laptop width. Also, the three "Any model / Any tool / Proof" links do not line up, because one text is a line longer or shorter. Fix: slightly smaller command text there, and push the links to the bottom of their columns.
- [minor] built/w1199.png, built/w1200.png, built/w320.png - code lines break badly in the Codex block. A lone "\" sits on its own line, and at 320 `phaseproof.mjs` looks split before its last letter. The Copy button is unaffected, because it copies the original text. Fix: hide the written "\" wherever the clone line wraps, as the phone already does.
- [minor] built/w1024.png, built/w1199.png - the first three sections use a 640 px column with the right side empty, while later sections use the full width. "Play" sits far to the right of the list it controls. This follows from the decision to stack until 1200, so I am not reopening it. Cheap fix: end the flow heading row at the same 640 px.

### Round 3 findings, one by one

**Majors**

| Finding | Now |
|---|---|
| Phone text smaller than the design | Fixed. 34, 18 and 23 px; headings break at the drawn words |
| Phone top bar and open menu out of line | Fixed. Logo and links start at 20, rows are 56, links 18 medium, close icon in ink, theme icon under it |
| "Order total" row | Fixed. Drawn arrow, numbers on one line at every width shown; at 320 only the label wraps |
| Desktop layout starting too early | Fixed. The full drawing starts at 1200, and the "GitHub Copilot CLI" chip stays on one line |

**Minors**

| Finding | Now |
|---|---|
| Sentence too close to the main headline | Fixed |
| Phone terminal, refusal too close to the write | Fixed |
| "Plan review" near its box edge | Fixed, about 12 px on both sides |
| Pause icon | Partly fixed, see above |
| "Pause" and "Open the sample report" too high | Fixed |
| Report picture spacing and outline | Fixed. The outline is there in both themes |
| Theme icon short of the right margin | Fixed |
| Closed padlock beside "Code open" | Fixed as decided. The whole title is dimmed until approval |
| First screen centred at 768 and 1024 | Fixed, starts at the left margin |
| Report pictures stacked at 768 | Fixed, side by side |
| Phone spacing drift | Fixed for cards, steps and footer |
| Phone dashed outlines too fine | Fixed, they match the drawing |
| Headline jumping on a refused copy | Fixed. Headline and commands stay; only what is below moves |

Two gaps from round 3 are also closed: the report pictures now show at 320, 768 and 1024, and the Play state has pictures.

### Differences listed in progress.md

All eight are acceptable:
- **The flow moves:** the owner asked for it, and at rest it matches the drawing.
- **Search button kept:** already decided, and it looks quiet.
- **Theme switch in the "..." menu from 768 to 1279:** acceptable, no size there is drawn.
- **Smaller headline below 390, and the wraps at 320:** acceptable, the headline stays on two lines and stays readable.
- **Headline about 2% wider:** acceptable, it uses the 72 px from the Pencil file.
- **Closer numbers below 1380:** acceptable, it keeps the row on one line.
- **JetBrains Mono 500 loaded:** acceptable, it makes the wordmark match.
- **"Return to top" hidden:** acceptable, it is not in the design.

Add these to that list if they are not fixed: the limits spacing, footer size, Pause icon size, top bar link position and the underlined Codex guide link.

### Words
I found no false claim. The new "No Claude?" note matches `docs/guide/other-tools.md`, which shows how to name another first reviewer. Tool names and levels match `scripts/lib/hosts.mjs`.

### Could not verify
- **"Copied" state:** no built picture this round. The code keeps the fixed width, soft fill and accent text as drawn, and round 3 saw it match.
- **Page not found:** no built picture this round. It shares the changed top bar, so take one new picture before release.
- **Other widths up close:** I saw 320 to 1920 scaled down to about 30 to 45%. I can vouch for layout and wrapping there, not for fine clipping.
- **Contrast:** nothing looks unreadable. My rough sums put the dimmed "Code open" title above 4.5 to 1 in both themes, but I ran no contrast tool.
- **Behaviour:** the motion itself, keyboard focus order, Safari, Firefox and a screen reader. I saw stills and ran nothing.
- **The commit:** I read the files on disk and did not confirm they are at `bb970db`.

### Checked
- **pairs/:** all 16
- **exports/:** landing-desktop-light, landing-desktop-dark, landing-phone-light, landing-phone-dark, not-found-light
- **docs/design/exports/website/:** states-light, states-dark
- **built/:** all 24: desktop, phone, menu, play and plan-phone in both themes; refused-desktop, refused-phone; still-plan, still-approve, still-fail, still-go-live; w320, w360, w768, w1024, w1199, w1200, w1280, w1920
- **Not opened:** link-preview.png, which I did not re-check this round
- **Files:** the five documents you named, `docs/guide/other-tools.md`, `scripts/lib/hosts.mjs`, and in the theme `landing.css`, `nav.css`, `custom.css`, `commands.ts`, `copier.ts` and the components CopyButton, CommandBlock, HomeHero, HomeFlow, HomeThree, HomeProof, HomeLimits, HomeStart, HomeFooter, NotFound, PpIcon
