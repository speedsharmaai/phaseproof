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
