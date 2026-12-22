# Files

## What it writes in your project

```
your-project/
├── README.md                     one number, rules, phases table
├── WORKLIST.md                   now, next, waiting on the owner
├── docs/
│   ├── stack.md                  what the project talks to, written by /phaseproof:stack
│   ├── decisions/0001-stack.md   ADRs
│   ├── learnings.md              what earlier phases taught, read before planning and review
│   └── design/                   screens table, tokens, exports/
├── phases/
│   ├── README.md                 order and the kill line
│   └── phase-01-auth/
│       ├── scope.md              Goal, Done when, in and out of scope
│       ├── tasks.md              sections, each ending in a Check
│       ├── screens.md            if the phase has UI
│       ├── progress.md           verification transcript
│       └── gate.md               criteria table and the call
└── .phaseproof/
    ├── config.json               the check commands, and the roles if you set any
    ├── state.json                current phase
    ├── stack.json                the stack map: names, kinds and file:line positions only, safe to commit
    ├── reviews/                  reviewer reports, verbatim, and outside reviews the script saved
    ├── approvals/                owner sign-offs, providers.json (the providers the owner allowed) and hosts.json (the other tools installed)
    ├── runs/                     last check results, what code the review saw, review history, outside reviews, facts checked at gates
    ├── blocks/                   phases stopped after two failed reviews
    ├── gates/                    closed phases, with check results and review hashes
    ├── proof/                    proof reports with their pictures and videos, gitignored
    ├── cache/                    per-session state (facts shown, time of the last code edit) and what sim runs saw, gitignored
    ├── .gitignore                keeps cache/ and proof/ out of git
    └── .gitattributes            union merge for the review history
```

Commit `.phaseproof/` with the code, except `cache/` and `proof/`. The approvals and gates are the audit trail.

`phaseproof install codex` writes these files outside `.phaseproof/`, and `uninstall codex` takes them back:

- `.codex/hooks.json`: phaseproof's PreToolUse and PostToolUse entries, added to whatever is already there
- `.agents/skills/phaseproof-<name>/SKILL.md`: the skills in Codex's format, one folder each (build, design, doctor, kickoff, phase, quick, report, ship, status)
- `AGENTS.md`: a short section between `<!-- phaseproof:begin -->` and `<!-- phaseproof:end -->`, created if the file is missing

`phaseproof install copilot`, `gemini` or `antigravity` writes one file each and `uninstall` takes it back: `.github/hooks/phaseproof.json` (Copilot CLI), `.gemini/settings.json` (Gemini CLI, phaseproof's entry added to the settings already there) or `.agents/hooks.json` (Antigravity CLI).
