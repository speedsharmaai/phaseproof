---
title: Lines phaseproof reads
description: "The lines the script reads in scope.md, tasks.md and the fact files."
order: 3
---

# Lines phaseproof reads

A phase is two Markdown files in `phases/phase-NN-name/`: `scope.md` and `tasks.md`, plus `screens.md` when there is UI. Most of them is for people. The script reads only the lines below.

```markdown
**Goal:** a runner signs in with a six digit code.

**Done when:** a code older than 5 minutes is refused.

**Locked tests:** test/otp.test.js

**Gate runs:** node --test test/otp.test.js

**Budget:** 80 lines, 3 files
```

It reads the file as plain text. Only ``` fences and HTML comments hide a line from it, so a `**Gate runs:**` line inside a `~~~` block or an indented example counts.

## Lines in scope.md

Stability: stable in 1.x.

| Line | What phaseproof does with it |
|---|---|
| **Goal:** | Shown to the agent at the start of a session and in the proof report. `doctor` warns when it is missing |
| **Done when:** | The same. It should be something you can see on the running system |
| **Locked tests:** | Test files approved with the plan and closed to edits afterwards |
| **Removes tests:** | Tests this phase may delete. A path ending in `/` covers a folder |
| **Gate runs:** | Commands the gate runs next to your checks, part of what you approve |
| **Budget:** | A rough ceiling such as `300 lines, 8 files`, `1,200 lines` or `2k LOC`. The gate warns when the diff outgrows it |
| **Proof:** | `required` or `none`. `required` makes the gate ask for a passing proof report |
| **Changes behaviour:** | The scenarios you expect to change. Any other change fails the compare |

`Locked tests`, `Removes tests` and `Changes behaviour` take paths or names separated by commas, or a bullet list under the line. `Gate runs` takes one command on the line, or one per bullet. `none` means nothing.

## Lines in tasks.md

Stability: stable in 1.x.

| Line | What phaseproof does with it |
|---|---|
| `## Section name` | Names the section the next open task is in |
| `- [ ] a task` | The first unticked one is shown to the agent while a phase is building |

Ticking a box (`- [ ]` to `- [x]`) is not a change to the approved scope. Any other edit is, and closes code.

Each section also ends in a **Check:** line, which you can run. The script does not read it; the builder and the reviewers do.

## Lines that bind a fact to files

Stability: stable in 1.x.

In `docs/learnings.md`, a line ending in `(applies to: src/auth/**, src/otp.ts)`. In a decision record under `docs/decisions/`, a line starting `**Applies to:**`. See [facts bound to files](bound-facts.md).
