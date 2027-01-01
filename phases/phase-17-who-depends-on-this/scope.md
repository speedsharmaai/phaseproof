# Phase 17 - who depends on this

**Goal:** A change can no longer break code nobody looked at without someone having been told. One command lists the files that use what was changed and were not changed themselves. In a phase, the plan names which files may change and which files depend on them, and phaseproof holds the build to both.

**Done when:** In any git repository, with no setup, `npx github:speedsharmaai/phaseproof affected` lists unchanged files that use names from the changed lines, with file, line and name, and leaves the repository as it was; in a small project where a new vendor starts to make message ids in another format, the unchanged file that checks the old format is among the first three; in a phase whose scope has a `**Touches:**` line, an edit to a file outside it is refused with a message that says to ask the owner; and the gate refuses when the code review says that a dependent file is broken.

## Who this is for

Someone who asks a coding agent for one thing and ships what it did. The agent says it is done and the tests pass. The code that broke is in a file the agent never opened, so it is not in the diff and no reviewer sees it.

Most of these people do not use phaseproof. That is why the list is a command that works without it.

## Why

Two opposite things go wrong, and phaseproof stops neither by script today.

**The agent changes too little.** A team added a vendor to a system whose messages had version 4 UUIDs as ids. The agent made version 5 ids for the new vendor. The API that marks a message as read had been written for version 4 and was not changed. Nobody looked at it, and it went down in production. A reviewer who reads the diff has nothing to find: the file is not there. In a benchmark of 203 dependency upgrades, [stopping halfway](https://arxiv.org/abs/2608.30300) was the most common failure of every agent tested.

**The agent changes too much.** Once a phase is approved, all code is open. "Stay inside In scope" is a line in the builder's instructions, and the budget counts files without knowing which ones. In [a study of 20,574 real sessions](https://arxiv.org/abs/2605.29442), going past what was asked is one of seven recurring failures, in about 10% of the cases found.

A limit on files alone would make the first problem worse: an agent held to `src/vendors/` is refused when it tries to fix the API. So the two lines belong to one plan.

## The line

The list is built from names, not from an understanding of the code, so it has to be measured before it is trusted. On 2027-01-01 a rough script made 270 tries on real commits from six local repositories. It hid one changed file of a commit and looked for it with the names in the rest of that commit. The hidden file was among the first ten in about 55% of the tries, and in 47% to 70% depending on the repository. Files that change together are only a stand-in for files that depend on each other, so this is a rough measure. Picking ten files by luck finds it in 0% to 15%.

Section 1 repeats this with the real code on public repositories it has not seen. The list ships only if all three hold:

1. Over all tries together, the hidden file is among the first ten in at least 50%, and at least three times as often as by luck.
2. For 10 commits that carry a coding agent's name, the owner reads the lists. At least 3 hold a file worth opening.
3. The median run takes at most 5 seconds.

The work waits for the owner's answer either way. If one fails, finding files by name is dropped. The phase then ships `**Touches:**` and `**Used by:**`, which do not need it, and `affected` works only inside a phase, where it prints the files named in the scope and the changed files outside `**Touches:**`. Outside an approved phase it refuses, after the refusals for no git and no commit, and in an approved phase with neither line it says that the scope has neither and exits 0. The owner approves that smaller scope, without the seven locked tests of the command outside a phase and without "gate: it asks for a ruling on what the reviewer was shown", which counts files found by name. The code that finds files by name is deleted. Its "Done when" is the last two parts of the one above: the refused edit, and the gate that refuses a broken dependent file. tasks.md marks what falls away.

## In scope

| Item | Notes |
|---|---|
| `phaseproof affected [base]` | Works with or without `.phaseproof/`, in any language. Reads files and runs git, and writes nothing. Exit code 0 when it ran, whatever it found; 1 when it refused |
| The base | The one given; else the approval's base in an approved phase; else the commit where the branch left the default branch. That branch is the first of `origin/HEAD`, `origin/main`, `origin/master`, `main` and `master` that exists, and with none of them the base is `HEAD`. Uncommitted and untracked files count. With nothing changed since, it says so, suggests `HEAD~1` and exits 0 |
| Without a base | In an approved phase with either line, when there is no git, no commit, or the approval's base is gone: it prints the files named in `**Used by:**`, says that the changed files were not compared, and exits 0. Everywhere else it refuses: first when this is not a git repository, then when there is no commit yet, where it says to commit once, and then when the base it was given or the approval's base does not exist, where it says to name another |
| The names | Words of four letters or more on added and removed lines of the changed files, a new or deleted file included. Changed files of the kinds under "Left out" give no names, or a rebuilt bundle or a lockfile would flood the list. Left out as well: lines that are only a comment, common words of programming languages, and names that more than 30 unchanged files use |
| Moved and deleted files | A move git recognises gives the names on its changed lines. A move it does not recognise is a deleted file and a new one. The old file's base name, split into words, gives names too, moved or deleted, so that files which still import the old path can be found. The four letters and the other limits above hold for these too |
| Test files | What phaseproof already calls a test file, and what tests keep beside them: every file under `test/`, `tests/` or `__tests__/`, and every file under `fixtures/`, `fixture/`, `__fixtures__/`, `__snapshots__/`, `testdata/` or `__mocks__/` wherever that folder is. This one meaning holds for the whole phase |
| The list | Unchanged files that use those names, the ones with the rarest names first. Ten are shown, then how many more there are; `--all` shows them all. Each entry found by name has `file:line`, where the line is the first one that uses any of the names, and up to five names, the rarest first and equally rare ones by alphabet |
| Left out | Docs, tests, lockfiles, binary files, files over 1 MB, files with a line over 4,096 characters, files git marks as `linguist-generated`, files that look like secrets by the rule for outside reviewers (`.env*`, keys, credentials), and everything under `.phaseproof/`. This holds for the files on the list and for the files that give the names |
| What it says about itself | One line: these are leads, found by name, and a file that depends on the change in another way is not here |
| `**Touches:**` in scope.md | The files this phase may change: paths, folders and patterns in the language of bound facts. At approval a path that is an existing folder is signed as that folder, with its slash. One that does not exist is signed as it is written, and the approval says that it will be read as one file unless it ends in a slash. `any` means no limit. No line means no limit, as today |
| At an edit | In an approved phase, a write outside the line is refused. Docs and test files stay open, and locked tests stay closed. `sim/` keeps its own rule in a phase that asks for proof, and is ordinary code in any other. The path judged is the one the write would really reach. Every host refuses, because all of them ask the same judge |
| The refusal | Names the file and the line, and says: if this file depends on the change, or the change cannot work without it, stop and tell the owner, who adds it to scope.md and approves again. In a full phase the docs are reviewed again before that, and the message says so |
| `**Used by:**` in scope.md | The files that depend on what this phase changes, found while planning. Each entry is one file, not a folder or a pattern. It is covered by `**Touches:**`, or has the reason it can stay as it is in brackets: `src/export.js (only prints the id)`. Without a `**Touches:**` line, or with `any`, every file is covered. `none` means the planner looked and found nobody |
| At approval | Refuses a `**Touches:**` line that is empty or says `none`, a `**Used by:**` line that is empty, a `**Used by:**` file that exists neither now nor in the commit the phase is compared with (so a phase that moved one can be approved again), one that is a folder or a pattern, and one that is neither covered by `**Touches:**` nor has a reason. Prints both lists with the rest of what is being approved, and writes them into the approval as `touches` and `usedBy`, each only when its line is there. `touches` is the list of paths, or the word `any`; `usedBy` is a list of `{ path, reason }`, where the reason can be `null`, and is empty for `none`. The hook and the gate read them from the approval and never from scope.md. So an approval made before 1.1.0 stays what it was, whatever its scope says |
| In a phase with either line | `affected` prints three groups, each entry with an id: every file named in `**Used by:**`; the first ten found by name that are not already named; and every changed file outside `**Touches:**`, which a shell command can still write. Docs, test files and everything under `.phaseproof/` are never in the last group, because they are open to edits anyway; lockfiles and generated files are. A moved file counts with both its paths. An entry of the first group that uses none of the names has its path and no line, and an entry of the last has its path and `new`, `changed` or `deleted`. A file that belongs to the first group and the last is printed once, in the last. `--all` adds the rest of the second group without ids |
| In a phase with neither | It prints what it prints outside a phase, without ids, and the reviewer is sent nothing |
| The code reviewer | Gets that output, made again before every review, and rules on every entry under `## Dependents`: `holds` or `broken`, with the line that shows it. As with a bound fact, `broken` goes with a `[blocker]` line, so the verdict is FAIL. The gate reads the ruling too, in case the verdict says something else. For a file outside `**Touches:**`, `holds` needs both: that it still works, and the reason it belongs, such as a merge or a generated file. It rules only on entries it was given, and without a list it leaves the section out |
| Reviews a script fetches | An outside reviewer is not sent the list. So where the script fetches the code review itself, as on Codex, the review has no rulings, and the gate warns about every entry by file name. The gate reads rulings only from the phase's code review, never from an additional outside one. The limits page says so |
| The gate | Works out the same entries, the ones with an id and no others, and reads the rulings. A `broken` entry refuses the gate. An entry without a ruling is a warning that names the file. Without git, without a commit, or when the base commit is gone, only the files named in the scope are asked about, and one warning says that the changed files were not compared. It always uses the approval's base, whatever base the command was given. With neither line in the approval the gate says nothing about any of this |
| Planning | The phase and quick skills fill in both lines. For every id, format, field, table, event or route that changes, the planner searches for who reads it. The doc reviewer repeats that search when it can read the repository; one that works from text only leaves it out. A reader that is missing from a `**Used by:**` line is a blocker. A scope without the line, such as one planned on 1.0.6, gets a major that suggests it, and never a blocker |
| Simpler code | One point in the code reviewer's list: a new dependency, a layer or an option with one user, or a copy of a function that exists, when the scope does not ask for it. It names the smaller version. A major, never a blocker |
| Docs | The README, the pages for commands, scope lines, bound facts, limits and what it runs, the first guide, the changelog. No new page |
| Release 1.1.0 | A new command and two optional lines, all additions under ADR 0008 |

## Out of scope

- Reading code as code: call graphs, types, imports. Names work in every language and need no dependency. Other tools build graphs, and a graph would not link a route in one service to its caller in another either.
- Other repositories. A reader in another repository goes into `**Used by:**` only as a sentence in "Decisions". The limits page says so.
- Blocking on the list alone. About half of what is on it is nothing. Only a reviewer's ruling refuses the gate.
- Undoing an edit outside `**Touches:**`. phaseproof reports and refuses, and does not change the project's files.
- Reporting a shell command that writes outside `**Touches:**` at the moment it runs. The list and the gate show it later.
- Sending the list to outside reviewers. Many of them work from text only and cannot open the files on it, so their rulings would be guesses, and a guessed `holds` would silence the gate's warning. It would also send names and paths of files that are not in the diff.
- Whether the tests would notice. That is phase 18.

**Touches:** src/, tooling/, scripts/, bin/, templates/, agents/, skills/, tests/, website/, README.md, PRIVACY.md, CHANGELOG.md, package.json, .claude-plugin/

**Used by:**
- src/cli/io/commands/block.ts
- src/cli/io/commands/facts.ts
- src/cli/io/commands/status.ts
- src/cli/io/session.ts
- src/closing/io/approve.ts
- src/closing/io/checks.ts
- src/closing/io/gate.ts
- src/closing/io/require.ts
- src/closing/io/signable.ts
- src/gate/io/closed.ts
- src/gate/io/locked.ts
- src/gate/io/review-records.ts
- src/install/io/doctor-phase.ts
- src/phase/io/config-hash.ts
- src/phase/io/locks.ts
- src/phase/io/records.ts
- src/phase/io/roles/applied.ts
- src/phase/io/scope.ts
- src/phase/io/sim.ts
- src/phase/parsers.ts
- src/proof/choose.ts
- src/proof/io/command.ts
- src/proof/io/read.ts
- src/proof/io/record.ts
- src/reviews/facts.ts
- src/reviews/io/facts.ts
- src/reviews/io/brief.ts (sends the two reviewers' instructions to outside reviewers; the new text says what to do without a list)
- src/reviews/io/run.ts
- src/sim/io/compare/compare.ts
- src/sim/io/scenarios/run-plan.ts
- tests/docs.test.ts (wants every scope line documented, which section 6 does)
- tests/old-records.test.ts (reads approvals of older versions, which have neither new key)
- tests/reviews-parts.test.ts (imports `src/reviews/glob`, which stays as a file that passes the function on)

**Removes tests:** none

**Proof:** none

**Changes behaviour:** none

**Locked tests:** tests/affected.test.ts

**Gate runs:**
- node tooling/build.ts --tests
- node --test .build/tests/affected.test.mjs

**Budget:** 3,300 lines, 50 files (as phaseproof counts them: about 600 of source, 1,300 of tests and recordings, the source again in each of the two built files that hold every command, and the part the hook needs in its own)

## Decisions

- **Names, not a graph.** In the vendor example the new file and the API share three words, `messageId`, `uuid` and the name of the store both use, and neither imports the other. A call graph has no edge between them.
- **We do not claim it would have caught that outage.** The example is ours. In a real system the two files may share no rare name. What would have caught it is the question "who reads this id?" asked while planning, which is why `**Used by:**` exists and why the doc reviewer repeats the search.
- **The hook refuses, the gate asks the reviewer.** Before an edit, refusing costs nothing. At the gate, a file outside the line can be there for a good reason: a merge, a formatter, a lockfile. Telling these apart by script failed in earlier phases, where every guard that blocked on a diff had a false refusal. So the script names the file, and the reviewer has to say why it belongs.
- **Test files stay open, with their fixtures and snapshots.** A new test outside the line does no harm, and the gate already warns about tests that were deleted, skipped or loosened. A test that may be written while its fixture is refused would stop half the phases for nothing. `spec/` and `mocks/` are not open as whole folders, because API descriptions and mock servers that a project ships live there.
- **`package.json` is not open.** A new dependency is a decision, so a phase that needs one lists the file.
- **Signed in the approval, not read from the scope.** scope.md is signed as a whole already, so either would be safe. Reading the approval keeps an old approval valid under ADR 0008 even if its scope happens to have such a line.
- **The same words as bound facts.** The rulings use `holds` and `broken` and an id of ten characters, so the review has one format. One thing differs: a bound fact counts as broken when the word stands anywhere on its line, and here every line has a path, so `src/broken-links.js` would refuse the gate. Under `## Dependents` only the word right after the id counts, and a line with an id and neither word there is no ruling. The id comes from the file's path. The gate already refuses a review of older code, so an id cannot outlive what was reviewed.
- **No record.** The gate works the list out again from the same code. A stored list would be one more file to trust.
- **"Simpler code" is here because the owner asked for it with the rest.** It is the second half of changing too much: not other files, but more code than the task needs. It is one point in a list the reviewer already works through, and section 5 checks it on a planted example.
- **Before phase 18.** This one comes from a real outage. It also settles the base to compare with and the command that works without setup, and phase 18 uses both.
- **Earlier tests change in named places only.** The recorded help text in `tests/shipped.test.mjs` gets the new command, and its golden cases get two for it. Nothing else they expect changes. On 2027-01-01 a stand-in for this phase (the command, both lines, the reviewers' new text) was put in a copy of the repository: of 1,885 tests, the two recordings of the help failed, and four tests of the docs that pass once the command and the lines are documented. No test of the website failed. Rule 2 in `phases/README.md` gets this exception with this plan, so approving the phase approves it.
