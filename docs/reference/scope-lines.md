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

**Touches:** src/auth/

**Used by:** src/admin/users.js (only shows the name)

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
| **Touches:** | The files and folders this phase may change. An edit outside them is refused. `any`, or no line, means no limit |
| **Used by:** | The files that depend on what this phase changes. The code reviewer has to say whether each still works |
| **Locked tests:** | Test files approved with the plan and closed to edits afterwards |
| **Removes tests:** | Tests this phase may delete. A path ending in `/` covers a folder |
| **Gate runs:** | Commands the gate runs next to your checks, part of what you approve |
| **Budget:** | A rough ceiling such as `300 lines, 8 files`, `1,200 lines` or `2k LOC`. The gate warns when the diff outgrows it |
| **Proof:** | `required` or `none`. `required` makes the gate ask for a passing proof report |
| **Changes behaviour:** | The scenarios you expect to change. Any other change fails the compare |

`Locked tests`, `Removes tests` and `Changes behaviour` take paths or names separated by commas, or a bullet list under the line. `Gate runs` takes one command on the line, or one per bullet. `none` means nothing.

### The files a phase may change

`**Touches:**` takes paths, folders ending in `/`, and patterns with `*` and `**`, the same as [facts bound to files](bound-facts.md). `approve` prints what it signs. A pattern that ends in `/` is signed as every file below it: `packages/*/src/` becomes `packages/*/src/**`. A link, or a path through one, is signed as the path a write really reaches, and a name is spelled as the disk has it. A path outside the project is refused. Docs stay open, and so do tests with what they keep beside them: everything under `test/`, `tests/` or `__tests__/`, and every `fixtures/`, `fixture/`, `__fixtures__/`, `__snapshots__/`, `testdata/` and `__mocks__/` folder. `package.json` is not open, because a new dependency is a decision. When an edit is refused, the message says what to do:

```
phaseproof: src/app.js is not covered by the **Touches:** line in the scope of
phase 01, so it is not changed. If this file depends on the change, or the change
cannot work without it, stop and tell the owner, who adds it to scope.md and gets
the docs reviewed again, then runs /phaseproof:approve 01.
```

`**Used by:**` names one file per entry, never a folder or a pattern. Each is covered by `**Touches:**`, or has the reason it can stay as it is in brackets. Write `none` only when you looked and found nobody.

```markdown
**Touches:** src/vendors/, src/messages/

**Used by:**
- src/messages/mark-as-read.js
- src/admin/export.js (only prints the id, whatever it is)
```

On both lines, with more than one path give each its own bullet, one line each and with no blank line between them, or separate them with commas after the heading. Both lines start at the start of their own line: `approve` refuses `- **Touches:** src/` or `**Touches**: src/` when no line of that name is read. `approve` refuses a list it could not read to the end, an empty line, a file that does not exist, and a file that is neither covered nor has a reason. It prints both lists, and they become part of what you approve.

`approve` does not check that a reason is true. The reviewers are told to.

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
