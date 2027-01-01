---
title: What the gate cannot stop
description: "The limits of the gate, the reviews and the simulation, in plain words."
order: 7
---

# What the gate cannot stop

You want to know what you can rely on before you trust it.

It is a guardrail against drift, not a security boundary. What it reliably stops is the common failure: an agent that skips the plan, skips the review, or calls a phase done with red tests. For real prevention, use an OS-level sandbox.

## What the gate does

It only acts in a project that has `.phaseproof/state.json`. There, before the agent's file tools write (`Write`, `Edit`, `MultiEdit`, `NotebookEdit` on Claude Code), it:

- refuses code until the phase is approved, and again after its gate passes
- closes code again when `scope.md`, `tasks.md` or `screens.md` change. Ticking a box and line endings are not a change. Approving a full phase again needs a fresh docs review
- closes code when a phase is blocked after two failed code reviews
- refuses writes to locked tests
- refuses an edit outside the `**Touches:**` line, when the approved scope has one
- allows Markdown, `docs/`, `phases/` and `design/`
- refuses writes to the script's records

Only you can make a phase quick, with `approve --quick`; nothing in `scope.md` can. Each phase number may have one folder.

If the hook gets input it cannot parse, it allows the call rather than locking your session.

## Locked tests

Files listed under `**Locked tests:**` are approved with the plan. Before the first approval they may be written only if they look like test files, are not committed yet and have no symlink in their path. After approval every one is closed to file tools, through any spelling or symlink, even inside `docs/` or `phases/`, and even if it is later taken off the list. Paths are matched without regard to case, so two tests that differ only in case count as one. Their contents are part of what you approved, line endings aside: a shell edit or deletion closes code and the gate until you approve again, and the message names the file.

Approval refuses a locked test that is missing, outside the project, absolute, behind a symlink, cased differently from the file on disk, or not a test. To add one to an approved phase, write it, list it and approve again.

What locking cannot do:

- Code that special-cases those tests to pass is not stopped. The reviewer is told to treat that as a blocker, which is a model's judgement, not a guarantee.
- A change to the test script or runner config can stop the tests running. Jest or vitest with `passWithNoTests` and an ignore pattern, or a pytest conftest that skips, can make the same command run nothing and pass.
- Fixtures and mocks the tests use cannot be locked.

Name the locked tests in `**Gate runs:**`, which runs at every `check` and `gate`, so a changed test script cannot drop them. Prefer runner flags that fail when no test runs, and give commands that reach a server a timeout (`curl -m 10`). `scope.md` is read as plain text: only ``` fences and HTML comments hide a line.

`approve` prints every gate command and every test the scope allows removing. Read that line before you sign.

## Changed settings

When the checks or doc paths in `.phaseproof/config.json` change after approval, code closes and the gate refuses. Until you approve again, only the default doc paths count, so widening them opens nothing.

`approve` prints the commands it binds and any doc paths that differ from the default, so you see what you sign. It binds the command's text, not what it runs. An edited `npm test` script, or a runner config that excludes a file, changes what runs. Approvals from before 0.5 have no record of the config and are not checked.

## The shell guard

While code is closed, phaseproof records `git status` before every shell command and compares after it. If the command changed, committed or wiped code, your own uncommitted changes included, the agent is told which files and asked to stop, and you are told too. phaseproof never modifies or deletes a file, and never tells the agent to run a destructive fix.

It detects after the fact. It does not prevent or undo, and it only sees what `git status` sees. These are out of its reach:

- gitignored or excluded paths, and files marked assume-unchanged
- changes inside nested repos, and files outside the project
- background and detached processes, and commands interrupted before they finish
- a command that deletes `.git` or the guard's own records
- network calls

Files over 1 MB, and runs with more than 2000 changed files, are compared by size and time only, so a same-size rewrite that keeps the timestamp goes unnoticed. It cannot tell who made a change, so a file you save in your editor during a command is reported too.

## Owner-only commands

`approve`, `allow`, `install` and `uninstall` are refused from the agent's shell, by the script's path, the short name or a package runner. It is a text match. It stops an agent that runs them by habit, not one that hides the words.

For the script path, a command is refused wherever `phaseproof.mjs`, an optional quote, space and the action appear. It is also refused when one part of it (split at `;`, `&&`, `||` and new lines) has `xargs`, the script's file name and the action as a word.

For the short name and package runners, the command is read as words with quotes respected. It is refused when an unquoted word is `phaseproof` (or a path or address ending in it) and a later word is one of the four, including inside `sh -c` and `eval`, and with `xargs` anywhere in the pipeline. It also reads `#ref` and `.git` endings, `phaseproof.cmd`, `.js`, `.mjs` and `.exe`, `bash -c --` and `$'...'` strings, a quoted string piped into `sh`, `bash` or `zsh`, and the words inside `$(...)` and backticks. `"phase""proof"` and `$(echo phaseproof) approve` are caught, and so are `node $(echo /p/scripts/phaseproof.mjs) approve`, a quoted action word and a backslash before a new line.

Missed:

- a name or action built from a variable (`p=phaseproof; $p approve`, `node $p.mjs approve`)
- a program that fakes a terminal
- anything that does not name the tool
- a command piped into a shell from a heredoc, because heredoc bodies are not read as commands

Refused by mistake:

- anything quoting the script form (`grep "phaseproof.mjs approve" notes.md`)
- `echo approve | xargs grep "phaseproof.mjs"`
- an unquoted `echo phaseproof approve`, or another script given those two words as arguments
- `grep -l phaseproof *.md | xargs grep approve`
- `pnpm --filter phaseproof install`
- `echo $(phaseproof status) approve`

Past 64 KB a command is not read word by word: it is refused if it holds `phaseproof` and an owner-only word anywhere, and allowed if it does not.

## The script's records

Writes to `.phaseproof/gates`, `approvals`, `runs`, `blocks` and `proof` are refused, by file tools or shell. The agent's shell also refuses any command that names those folders or `.phaseproof/state.json`, reads included (`cat`, `git diff`, `git log -p` on them). Ask it to use its Read tool to look. Paths are matched under every spelling the file system treats as `.phaseproof`, including letter case, trailing dots and the Windows short name.

## The code review and the gate

Saving the code review with the session's file tool records the code as it is: the paths that differ from the approval's base, with a hash of each. Afterwards, a recorded file that was changed, reverted or deleted, or a tracked file that newly differs, refuses the gate. A new untracked file only warns. Staging or committing is not a change, but a pre-commit hook or a check that rewrites tracked files is, so commit or ignore that output first.

- A review saved another way, or a git call that failed at that moment, gets a warning instead of a comparison.
- If the review was recorded but the code cannot be read now, or git times out, the gate refuses.
- Files marked assume-unchanged or skip-worktree are invisible to it, and it warns when there are any.
- It trusts that whoever saves the review just ran it. Saving an old PASS again after changing code makes the gate accept that code.
- Commits inside a submodule are not compared.

A review report is model output like any other.

## Files that depend on a change

`phaseproof affected` finds files by the names they share with your change. It does not understand the code. It cannot find:

- a reader in another repository. Write it under "Decisions" in the scope
- code that depends on a format nobody gave a name, such as "the id is always 36 characters"
- code whose only shared name is everywhere. A name more than 30 files use counts for nothing. When that leaves the list empty, the command prints those names
- code that is reached through a name made up at run time
- a name that is only on a line starting with `* `, such as the second line of a long multiplication. In languages with `/* */` comments such a line is read as part of a comment

Much of what is on the list is nothing, so the list alone never refuses the gate. What refuses it is the code reviewer calling a file broken, and a reviewer can be wrong both ways. That is why the plan asks "who reads this?" as well, under `**Used by:**`, before any code is written.

Only reviews made inside the session get the list. Where the script fetches the code review, as on Codex, there are no rulings, and the gate warns about every file by name instead of refusing.

`**Touches:**` holds the file tools. A shell command can still write outside it, and so can a write to a hard link inside it that leads to a file outside. The list then shows that file, and the gate warns until the reviewer has said why it belongs.

## Warnings about tests and size

The gate compares test files with the first approval and warns, without blocking, about tests that look deleted and about new skip or focus markers (`.skip`, `.only`, `xit`, `@pytest.mark.skip`, `#[ignore]` and the like). A rename that is committed, staged or unchanged is recognised. A test moved and edited without staging shows as a possible deletion until you `git add` it. List tests you mean to delete under `**Removes tests:**`.

Tests in submodules, outside a sparse checkout, in ignored files or behind a git clean filter are not compared reliably, and each git call gives up after 20 seconds with a warning. These warn and do not block because git has too many ways to move a file.

The gate warns when the change outgrows the phase's `**Budget:**`. Docs, binary files and untracked files over 1 MB are not counted. A move git sees as a rename counts as one file; one neither staged nor committed counts as a delete and an add. `status` shows how much of the budget is used.

## Without git

Without git, or before the first commit, the shell guard, the test comparison, the budget and the "changed after review" check are off. `approve` says so.

## Reminders, not enforcement

When Claude is about to finish while a phase is building and the last check failed with no code change since, it is asked once to fix it or say plainly that the checks are red. It does not run the checks, asks once per failed run, and stays quiet while background tasks run, after a block and after the gate.

At the start of a session, and after `/compact`, `/clear`, a resume or a fork, the current phase and its goal go back into context. While building it adds up to three blockers from the last review, the failing commands and the next open task, under 1,000 characters in all, clipped and labelled as data from the phase records. Blockers and a failed run are marked as old when code was edited with the file tools after them; shell edits are not counted. It adds nothing while the phase is blocked or its approval is stale.

## Outside reviewers see your diff

An outside reviewer you allow is sent the phase docs and the diff. A command reviewer can also read every file in the project. See [models and reviewers](models-and-reviewers.md#what-outside-review-cannot-do) for what it cannot be trusted with.

## Hosts that fail open

Claude Code, Codex, Copilot and Gemini let a call through in some failures: a hook that times out, errors or cannot start, depending on the tool. phaseproof refuses a call it could not judge in 7 seconds, so its own work does not reach the tool's limit. A file written by an MCP tool is not seen on Codex, Copilot, Gemini or Antigravity, and on those last three a shell write is not seen at all. Where hooks are disabled there is no gate. [Other tools](other-tools.md) lists each case.

## The simulation and proof

The seal check reads how Docker created the containers, at the start and end of a run. It does not cover image pulls and builds, a change made and undone in between, or a replaced `docker` program. See [what the seal cannot see](simulate-a-system.md#what-the-seal-cannot-see).

A simulation also cannot tell you how production behaves. Mocks answer what you wrote into them, scenarios check what you listed, and data, load and a vendor's real behaviour are not there. A passing report means those cases passed. See [read a proof report](read-a-proof-report.md#what-a-proof-record-cannot-rule-out).
