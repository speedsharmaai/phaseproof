# Phase 14 screens

Drawn in `phaseproof.pen`, in its existing colours and typefaces. Each row is exported to `docs/design/exports/website/`.

| # | Frame | Size | Themes |
|---|---|---|---|
| 1 | Landing page, desktop | 1440 wide, full length | light, dark |
| 2 | Landing page, phone | 390 wide, full length | light, dark |
| 3 | Page not found | 1440 by 900 | light; dark follows the theme's colours without a drawing |
| 4 | Link preview image | 1200 by 630 | one version |
| 5 | States: the copy button just pressed, desktop and phone; the phone menu open | 1100 wide | light, dark |

## Sections of the landing page, top to bottom

| Section | What a visitor must get from it | Elements | States |
|---|---|---|---|
| Top bar | Where they are and where the docs are | Logo and name; Guide, Reference, Changelog; GitHub; theme switch | Phone: links fold into a menu button |
| First screen | What phaseproof is, in one sentence, and proof that it really refuses a write | Headline; one sentence; terminal showing the refused write, the approval, the allowed write; install command with a copy button; a quiet second link to the guide | Copy button: resting, copied |
| How a phase flows | Who does what, and where code is locked | Three lanes (you, the builder, independent checks); locked zone and open zone; the loop back on a failed review | The running step; at rest as drawn. Below 1200 pixels: the list of steps and stacked cards |
| Pause and Play, in the flow section | That the moving drawing can be stopped | A quiet text button with an icon, in the accent colour, placed and styled like "Open the sample report": right of the heading on desktop, under the sentence on a phone. At least 44 pixels high, the same width with either word | Pause while it plays; Play when stopped, or when the system asks for less motion |
| Three things it does | Any model, any tool, proof you can watch | Three blocks, each with a small picture, a heading, three lines and a link to its guide | Phone: stacked |
| The proof report | That the proof is something you can open and watch | A real screenshot of the sample report with one case open; on the phone, the part of the same report that shows what changed; "Open the sample report" | none |
| Which tools | Which agents it runs in, without overclaiming | Names in three groups: tested live, built from the docs, advisory; one line on what each level means. Tools "not supported yet" are not shown | none |
| What it will not do | That the makers are straight about limits | Three short limits in plain words; link to the full list | none |
| Start | Exactly what to type | Two install blocks (Claude Code; other tools, from a clone, because a hook installed through `npx` can lose its files), with a line about trusting the hooks in Codex; Node.js 20; the four commands of a first phase with one line each; links to start a project and to add it to one you have | Copy buttons as above |
| Footer | Licence and where to go next | MIT; GitHub; changelog; privacy; "a guardrail against drift, not a sandbox" | none |

## Rules

- One thing the eye reaches first in each section: the terminal, the lock, the changed row in the report.
- Headline of at most eight words. No sentence on the page needs a second reading.
- Buttons are flat and solid: no gradient, no glow, no shadow that pretends to be light.
- No black-and-neon "AI tool" look. The ground is phaseproof's paper tone in light and its near-black warm tone in dark; the one accent is the green.
- Nothing cramped: body text at 17 pixels or more on desktop and 16 on phone, lines no longer than about 70 characters.
- Text contrast of at least 4.5 to 1, and tap targets of at least 44 pixels on the phone frames.
- Every word in a frame is the real word that will ship.
- The terminal and the report are the real ones. No drawn stand-ins.
- The top bar is VitePress's own, styled to match, and it keeps its search button. The exports do not show search, and that is not a difference to fix.
- Links and buttons a finger uses are at least 44 pixels high even where the drawing cannot show it.
