# Phase 14 screens

Drawn in `phaseproof.pen`, in its existing colours and typefaces. Each row is exported to `docs/design/exports/website/`.

| # | Frame | Size | Themes |
|---|---|---|---|
| 1 | Landing page, desktop | 1440 wide, full length | light, dark |
| 2 | Landing page, phone | 390 wide, full length | light, dark |
| 3 | Page not found | 1440 by 900 | light |
| 4 | Link preview image | 1200 by 630 | one version |

## Sections of the landing page, top to bottom

| Section | What a visitor must get from it | Elements | States |
|---|---|---|---|
| Top bar | Where they are and where the docs are | Logo and name; Guide, Reference, Changelog; GitHub; theme switch | Phone: links fold into a menu button |
| First screen | What phaseproof is, in one sentence, and proof that it really refuses a write | Headline; one sentence; terminal showing the refused write, the approval, the allowed write; install command with a copy button; a quiet second link to the guide | Copy button: resting, copied |
| How a phase flows | Who does what, and where code is locked | Three lanes (you, the builder, independent checks); locked zone and open zone; the loop back on a failed review | none |
| Three things it does | Any model, any tool, proof you can watch | Three blocks, each with a small picture, a heading, three lines and a link to its guide | Phone: stacked |
| The proof report | That the proof is something you can open and watch | A real screenshot of the sample report with one case open; "Open the sample report" | none |
| Which tools | Which agents it runs in, without overclaiming | Names in three groups: tested live, built from the docs, advisory; one line on what each level means | none |
| What it will not do | That the makers are straight about limits | Three short limits in plain words; link to the full list | none |
| Start | Exactly what to type | Two install blocks (Claude Code, other tools); the four commands of a first phase with one line each | Copy buttons as above |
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
