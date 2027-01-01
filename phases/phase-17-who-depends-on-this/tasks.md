# Phase 17 tasks

## 1 · The list, measured

- [ ] A folder `src/affected/` between `reviews/` and `sim/`, because it asks `gate/` which files are tests and `reviews/` which files look like secrets. Nothing in `reviews/` imports it. Added to the order in `docs/code-rules.md` and the graph check
- [ ] The base to compare with, as the scope says, in a file of its own that phase 18 can use
- [ ] Names from a diff without context lines, and from untracked files: four letters or more, from changed files of the kinds the scope does not leave out, without lines that are only a comment (the table below), and without the common words of programming languages
- [ ] Moved and deleted files as the scope says, with git's own rename detection for the names and without it for the changed files outside `**Touches:**`
- [ ] The unchanged files that use them, and what each name is worth: one divided by the number of unchanged files that use it, and nothing above 30. A file's score is the sum. Equal scores are sorted by path
- [ ] The files left out: docs by the project's `docPaths`, test files as the scope means them, in one function beside `isTestFile`, which itself stays as it is because the checks on loosened tests use it; lockfiles, binary files, files over 1 MB or with a line over 4,096 characters, `linguist-generated` by `git check-attr`, and secrets by `looksSecret` from `src/reviews/brief.ts`. One function decides, for the list and for the source of the names
- [ ] A measuring script outside the repository that runs these functions on real commits. For each commit, the source files it changed that existed before it are hidden one at a time, the first three by path. The names come from the commit's other files. Every file on the list, the hidden one too, is read as it was before the commit, because afterwards it holds the names the commit added. Note the place of the hidden file
- [ ] Luck, for each try: ten divided by the number of files that could be on the list, at most 1. The share by luck is the mean over all tries
- [ ] Name at least 6 public repositories in `progress.md` before the first run, none of them the owner's, in at least 3 languages. Only their git history is read, and nothing of theirs is run
- [ ] From each, by rule and not by result: the 40 most recent commits without merges that change 3 to 12 source files
- [ ] 10 commits whose trailer names a coding agent: the most recent ones in the repositories above that change 3 to 12 source files, at most 3 from one repository. If there are fewer than 10, take the rest from public repositories named in `progress.md` before looking at their commits. The list for each, for the owner to read
- [ ] The three numbers of "The line" in `progress.md`

A line is only a comment when it starts with one of these, after spaces. A line inside a block comment with no mark of its own counts as code.

| Marks | File endings |
|---|---|
| `//`, `/*`, and `*` followed by a space, a `/` or the end of the line | js, mjs, cjs, jsx, ts, mts, cts, tsx, vue, svelte, java, kt, kts, scala, groovy, go, rs, swift, dart, c, h, cc, cpp, hpp, cs, m, mm, php, proto |
| `//`, `/*` | css, scss, less |
| `#` | py, rb, sh, bash, zsh, pl, r, ex, exs, yml, yaml, toml, tf |
| `--` | sql, lua, hs |
| `<!--` | html, xml, svg, and vue and svelte as well |
| none | every other file |

So `#include`, `#private`, `* { color: red }` in CSS and `--custom-property` count.

**Check:** `progress.md` holds the repositories, the number of tries, the share among the first ten beside the share by luck, the median time, and the owner's ruling on the 10 lists. Show the owner and wait. If all three hold, go on. If not, the owner approves the smaller scope first. Then section 2 is built without the tasks marked *by name*, and everything after it as written, with the second group left out. The code of this section that finds files by name is deleted; the base and the function that decides what is left out stay.

## 2 · The command

- [ ] `phaseproof affected [base] [--all]` in the usage text, next to `facts`. Works without `.phaseproof/`, as `init` does. In the smaller scope it refuses outside an approved phase, after the refusals for no git and no commit, and says why
- [ ] *By name:* each entry, as `- src/messages/mark-as-read.js:1  store, uuid, messageId`
- [ ] *By name:* the line that says these are leads found by name, and what that misses
- [ ] Nothing changed, nothing found, no git repository, no commit yet and a base that does not exist each have their own sentence, with what to do next
- [ ] Record the help text again, and add a working and a refused golden case. Compare the recording before and after: nothing but these lines may differ

**Check:** `node tooling/build.ts && node tooling/build.ts --tests && node --test --test-name-pattern="old id format|left as it was|changed themselves|removed name|comment alone|everywhere|no base given|outside a git repository|before the first commit" .build/tests/affected.test.mjs` passes 9 tests (in the smaller scope, the last two, and the rest of this Check falls away). In a fresh clone of one repository from section 1, `node <phaseproof>/bin/phaseproof.mjs affected HEAD~1` prints a list, and `git status --porcelain` is empty before and after.

## 3 · Touches, at the edit

- [ ] `**Touches:**` and `**Used by:**` in `SCOPE_LINES`, with what each holds. For `**Used by:**` the reason in brackets is kept; `scopeList` drops it
- [ ] The judge: after locked tests, signed simulation files and docs, and only when code is open, a path outside the line is refused, unless it is a test file as the scope means it. It uses `globMatches`, which moves from `src/reviews/glob.ts` to `src/phase/`, since `gate/` may not import from `reviews/`. `src/reviews/glob.ts` stays and passes it on, because a test imports that file
- [ ] A new kind of refusal and its words, and the words the other hosts use
- [ ] `touches` and `usedBy` in the approval, each only when its line is there, read by the parser in `src/phase/parsers.ts`. One that is there and does not have the shape the scope gives makes the approval damaged, and a damaged approval already closes code
- [ ] `approve` refuses what the scope lists under "At approval", and prints both lists. A unit test for each refusal, and for `**Used by:**` without `**Touches:**` and with `any`, which pass

**Check:** `node tooling/build.ts --tests && node --test --test-name-pattern="outside Touches is refused|stay open|open door|reason it can stay" .build/tests/affected.test.mjs` passes 4 tests, and `node --test .build/tests/affected-parts.test.mjs`, the file for this phase's unit tests, passes too. In it, one test sends the same edit through every host's adapter and each refuses it. Another does it through a symlink inside `**Touches:**` that leads outside, and is refused. A third takes an approval written by 1.0.6 whose scope has a `**Touches:**` line, and the edit is allowed.

## 4 · The review and the gate

- [ ] In a phase with either line, `affected` prints the three groups with ids, as the scope says. One function gives these entries to the command and to the gate. Unit tests for a phase without git, without a commit and with its base gone: the command prints the named files and exits 0, and the gate asks about the same ones
- [ ] A reader for `## Dependents` beside the one for `## Facts`, sharing how a section is found. Only `holds` or `broken` right after the id counts. Tests with `broken` in the path, in the reason, and in a template line copied from the instructions. A section of either reader ends at the title of the other, in bold or as a heading: a test has both titles in bold and `src/broken-links.js` under the second, and no bound fact counts as broken. An old review reads as before
- [ ] The gate refuses a broken entry, by file name, and warns about the ones without a ruling
- [ ] `skills/build/SKILL.md` runs `affected` next to `facts --since` and sends the output when its entries have ids. It runs again before each new review, because a fix can change the names; `skills/quick/SKILL.md` the same
- [ ] An approval made before 1.1.0 has neither key and still passes its gate. The golden case "gate passes the stored project without approving again" shows it, and its recording does not change

**Check:** `node tooling/build.ts && node tooling/build.ts --tests && node --test .build/tests/affected.test.mjs .build/tests/affected-parts.test.mjs .build/tests/old-records.test.mjs` passes, with no edit to `tests/old-records.test.ts`. `node --test --test-name-pattern="gate passes the stored project" tests/shipped.test.mjs` passes 1 test.

## 5 · What the agents are told

- [ ] `agents/code-reviewer.md`: the rulings under `## Dependents`, only for entries it was given with an id, and no section when it was given no list; and the point about simpler code
- [ ] `agents/doc-reviewer.md`: for every id, format, field, table, event or route the phase changes, search for its readers, if you can read the repository; one that is missing from a `**Used by:**` line is a blocker, and so is a reason in brackets that the file does not bear out. A scope without the line gets a major that suggests it
- [ ] `agents/builder.md`: when an edit is refused because of `**Touches:**`, stop and say which file and why, and do not write it from the shell
- [ ] `agents/explorer.md`: list who reads what the phase changes, not only where it is made
- [ ] `skills/phase/SKILL.md`, `skills/quick/SKILL.md` and `templates/scope.md` have both lines. The template says `any` and `none`

**Check:** Two kinds of live run in a copy of the vendor example from the locked tests, with the plugin from this branch, and a test on what came out. The copy is in a folder under `/tmp`, so no name of a home folder gets into the saved text.

Planning: `/phaseproof:phase` for "add a vendor that makes version 5 ids", with nothing said about the API. The scope it writes names `mark-as-read.js` under `**Used by:**`. Do it three times and put the three scopes in `progress.md`. If one of the three misses it, say so to the owner before going on.

Reviewing: the owner approves, once and in their own terminal because an agent may not, with `--quick` because a docs review would rightly fail it, a scope that names `mark-as-read.js` with the reason "takes any UUID", which is not true. The three runs are on three copies of that approved example. In each, add the vendor through a factory class nothing else uses. Send the code reviewer what the build skill sends, and save its reply as it is. The review says FAIL, rules `mark-as-read.js` broken, and names the factory and the smaller version. Three times, with the three reviews in `progress.md`. All three have to do this. If one misses it, say so to the owner before going on.

Reading: a gate stops at a FAIL before it reads any ruling, so the three reviews are read by a test. Copy the `## Dependents` section of each, unchanged, into `tests/fixtures/affected/`. A unit test runs the new reader on each and gets `broken` for the id of `src/messages/mark-as-read.js`: `node tooling/build.ts --tests && node --test --test-name-pattern="real reviews" .build/tests/affected-parts.test.mjs` passes 1 test. That the gate refuses a PASS with a `broken` ruling is in the locked tests. A section the reader cannot read is a fault to fix here, in the instructions or in the reader, and not in the copy.

## 6 · Docs and release

- [ ] README: the command and a real result above the install steps
- [ ] `docs/reference/`: commands, scope lines, bound facts, files (the two new keys of an approval), what it runs and sends. `docs/guide/`: the first guide's scope gets both lines, and the limits page says what names cannot find: readers in another repository, a format nobody named, a name that is everywhere. It also says that a code review the script fetches gets no list
- [ ] PRIVACY.md: `touches` and `usedBy` (paths, and the reasons the scope gives) in the list of what `approvals/` holds; `affected` reads files and runs git, and sends nothing; its list goes to the reviewer inside the session and not to outside reviewers
- [ ] Use both lines in the scope of phase 18 before it is reviewed again
- [ ] Changelog, version 1.1.0 and the release pins

**Check:** `npm test` passes. In `website/`, `pnpm install --frozen-lockfile --ignore-scripts` and `pnpm build` succeed, and then `node --test website/tests/built.test.mjs website/tests/landing.test.mjs website/tests/docs-pages.test.mjs` passes from the root. After the branch is pushed, `npx github:speedsharmaai/phaseproof#feat/who-depends-on-this affected HEAD~1` prints a list in a fresh clone of a repository that has no `.phaseproof/`. (In the smaller scope it refuses there and says why.)

## Traps in this phase

- A reason with a comma in it. `**Used by:** a.js (old, unused)` on one line is split at the comma. The error says to put each file in its own bullet, where a comma is safe.
- The hook has seconds. Judging an edit reads `touches` from the approval, which the hook reads anyway, and runs no git.
- `git grep` in a folder below the top of the repository sees only that folder. The list covers the project phaseproof tracks, and without one the whole repository.
- Names with `$` or from another alphabet. Match whole words by splitting the text, not with a pattern built from the name.
- A minified file has every name there is. Files over 1 MB and generated files are left out; a small minified file is not, which is why a file with a line over 4,096 characters is left out too.
- The built files under `scripts/` and `bin/` are in the diff of this repository, and every name is in them. `.gitattributes` marks them as `linguist-generated`.
- A copied template line, `holds | broken`, is not a ruling. The reader of `## Facts` has a pattern for this that the new reader can share.
