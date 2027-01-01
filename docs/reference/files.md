---
title: Files in your project
description: "What phaseproof writes in your project, which files to commit and which stay local."
order: 5
---

# Files in your project

`/phaseproof:kickoff` and the skills write ordinary documents. The script keeps its records in `.phaseproof/`.

```
your-project/
├── README.md                     one number, rules, phases table
├── WORKLIST.md                   now, next, waiting on the owner
├── docs/
│   ├── stack.md                  what the project talks to, written by /phaseproof:stack
│   ├── decisions/0001-stack.md   decision records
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
    ├── config.json               check commands, and roles if you set any
    ├── state.json                current phase
    ├── stack.json                the stack map: names, kinds and file:line only
    ├── reviews/                  reviewer reports, word for word
    ├── approvals/                your sign-offs, allowed providers, installed hosts
    ├── runs/                     check results, review history, what the reviews saw
    ├── blocks/                   phases stopped after two failed reviews
    ├── gates/                    closed phases, with check results and review hashes
    ├── proof/                    proof reports, kept out of git
    ├── cache/                    per-session state and what sim runs saw, kept out of git
    ├── .gitignore                keeps cache/ and proof/ out of git
    └── .gitattributes            union merge for the review history
```

Commit `.phaseproof/` with the code, except `cache/` and `proof/`. The approvals and gates are the audit trail.

After one phase that used no roles and no simulation, this is all that is in it:

```
$ find .phaseproof -type f | sort
.phaseproof/.gitattributes
.phaseproof/.gitignore
.phaseproof/approvals/phase-01.json
.phaseproof/config.json
.phaseproof/gates/phase-01.json
.phaseproof/reviews/phase-01-code.md
.phaseproof/runs/facts.json
.phaseproof/runs/phase-01-checks.json
.phaseproof/state.json
```

## Committed records

Stability: stable in 1.x.

| Record | What it holds |
|---|---|
| `approvals/phase-NN.json` | What you signed: scope, locked tests, checks, roles. From 1.1.0 also `touches` (the paths of `**Touches:**`, or `any`) and `usedBy` (a `path` and a `reason` for each file of `**Used by:**`), each only when the scope has that line |
| `approvals/providers.json` | The outside reviewers you allowed, and their settings |
| `approvals/hosts.json` | The other tools installed in this project |
| `gates/phase-NN.json` | The closed phase, its check results and review hashes |
| `reviews/phase-NN-*.md` | Reviewer reports as they were written |
| `runs/reviews.jsonl` | One line per saved review |
| `runs/outside-reviews.jsonl` | Each call to an outside reviewer, chained by hash |
| `runs/roles-applied.jsonl` | Which model each agent was started on |

The agent's file tools cannot write `approvals/`, `gates/`, `runs/`, `blocks/` or `proof/`.

## Simulation and proof records

Stability: may still change in 1.x.

These are committed too:

| Record | What it holds |
|---|---|
| `runs/phase-NN-sim.json` | What the seal check found when the simulation started |
| `runs/sim/*.json` | One small record per simulation run |
| `runs/phase-NN-compare.json` | The last finished compare, whether it held or not |
| `runs/phase-NN-proof.json` | The proof record the gate reads |

The one file it keeps in your git directory is `.git/phaseproof/outside-rounds.json`, once you have allowed an outside reviewer. It counts review rounds and is not committed.

## The proof report folder

Stability: may still change in 1.x.

```
.phaseproof/proof/phase-01/
├── index.html     the report, opens from disk
└── assets/        screenshots and videos
```

`--zip` also writes `proof-phase-01.zip` beside it. See [read a proof report](../guide/read-a-proof-report.md).

## Files written for other tools

`phaseproof install codex` writes these, outside `.phaseproof/`, and `uninstall codex` takes them back:

- `.codex/hooks.json`: two hook entries, added to whatever is there
- `.agents/skills/phaseproof-<name>/SKILL.md`: the skills in Codex's format (build, design, doctor, kickoff, phase, quick, report, ship, status)
- `AGENTS.md`: a short section between `<!-- phaseproof:begin -->` and `<!-- phaseproof:end -->`, created if the file is missing

For `copilot`, `gemini` or `antigravity` it writes one file each: `.github/hooks/phaseproof.json`, `.gemini/settings.json` (its entry added to your settings) or `.agents/hooks.json`.
