# Phase 17 progress

**Status:** in progress

## How the list is measured

Written on 2027-01-01, before the first run. Nothing in this part, and no word list, limit or score, is changed after seeing a result. If a fault in the code is fixed, everything is run again and both results stay here.

**Repositories.** Public, none of them the owner's, none used in the rough measurement. Only their git history is read.

| Repository | Mostly | Commit it was read at |
|---|---|---|
| honojs/hono | TypeScript | 120a57190e7193187a0e8e40dba08894acedb98c |
| immich-app/immich | TypeScript, Svelte, Dart | 9fb8ce76f51f86d7d84e876dc7628e8fc3f00278 |
| pydantic/pydantic-ai | Python | 55fc495d1964e25a2723eea62ac49b9deceabb94 |
| cli/cli | Go | fea3a83c6647560cbab9245ac8c3056a7c78e646 |
| tokio-rs/axum | Rust | be2a18d3d539b269cabf1cedb867fd7b2bc24423 |
| square/okhttp | Kotlin | cbeed1e4405e739d24c487b76ed7aff3f5c2ca3b |
| mastodon/mastodon | Ruby, TypeScript | aa681189f3ef03f319cdb8674c3bdb623f6da4f1 |
| laravel/framework | PHP | 9956ba446f30ec93eea79912ab27cc3e41206486 |

**Commits.** From each, the 40 most recent commits without merges that change 3 to 12 source files. A source file is one the scope does not leave out. A repository with fewer than 40 such commits in its last 1,500 gives what it has.

**Tries.** In each commit, the source files it changed that existed before it, hidden one at a time, the first three by path. The names come from the commit's other files. Every file is read as it was before the commit. Luck is ten divided by the number of files that could be on the list, at most 1.

**Commits by an agent.** The 10 most recent in the repositories above with a co-author line that names Claude, Copilot, Cursor, Codex, Devin or Gemini and 3 to 12 source files changed, at most 3 from one repository. If there are fewer than 10, the rest come from these, in this order: modelcontextprotocol/typescript-sdk, modelcontextprotocol/python-sdk, simonw/llm, getsentry/sentry-javascript.

**A file worth opening.** An unchanged file that produces, reads, calls, stores or sends what the commit changed, so that it could be wrong if the commit is wrong or unfinished. A file that only shares a word, or only imports an unrelated part of the same module, is not. A list counts when one of its first ten is such a file.

**Time.** The whole run of one process, from start to the printed list: git, reading files and scoring. It runs in a working tree checked out at the commit, with the commit's parent as the base, for the 5 most recent of the commits above in each repository, so 40 runs. Machine: the owner's MacBook, macOS 26.5, Node 22 or later, with the load average noted beside the result.

**Who reads the 10 lists.** The plan gives this to the owner. On 2027-01-01 the owner told the agent to do it and to report at the end. The agent that read them did not write the code that made them.

## What was measured

One run on 2027-01-01, with the code of commit 9a75997. Nothing was changed after it.

| The line | Needed | Measured |
|---|---|---|
| The hidden file is among the first ten | at least 50%, and three times luck | 609 of 927 tries, 65.7%. By luck 1.4% |
| Lists by an agent's commit with a file worth opening | at least 3 of 10 | 6 of 10 |
| Median run | at most 5 s | 0.3 s over 40 runs. The slowest took 1.6 s. Load average 3.8 to 5.7 |

All three hold, so the whole scope is built.

| Repository | Tries | In the first ten | By luck |
|---|---|---|---|
| okhttp | 114 | 84.2% | 1.8% |
| cli | 106 | 77.4% | 1.3% |
| immich | 119 | 73.1% | 0.4% |
| axum | 119 | 68.9% | 3.8% |
| pydantic-ai | 118 | 65.3% | 0.4% |
| hono | 117 | 64.1% | 2.9% |
| mastodon | 118 | 50.8% | 0.1% |
| framework | 116 | 43.1% | 0.5% |

It is weakest in the PHP framework, below the 50% that all tries together had to reach.

### The ten lists

Read by the agent and not by the owner, as said above. Each yes was checked in the code of that commit. An unclear case counts as no.

| Commit | Worth opening | Why |
|---|---|---|
| framework 2ecbb1c439 | no | Only types in comments changed. The list is mostly `$collection` |
| framework a33a75aa4d | yes | `Foundation/Application.php` is what calls the new `bootConsole()`. First on the list |
| framework 8406cf0a42 | yes | `Fluent/Concerns/Matching.php` calls `containsStrict()` both ways. First on the list |
| pydantic-ai a2d26b9ed3 | yes | `_file_input.py` builds its set of known documents from the changed type. Second |
| pydantic-ai 12d3d83692 | yes | `planning/_toolset.py` registers a tag of the kind the change is about. Seventh |
| pydantic-ai b629d6c4e9 | yes | `sub_agents/_control.py` imports from the changed `_tasks.py`. First |
| cli c7b6376baa | no | `ghcmd/cmd.go` uses the changed interface only to print warnings |
| cli 1f32814ad9 | yes | `flock.go` makes the timeout error the change now acts on, and `gh.go` defines the status it returns. Second and third |
| cli f4d8bed4a1 | no | Only help text changed |
| immich 1b8cbaab97 | no | Only tests changed. Files named `*.e2e-spec.ts` are not test files to `isTestFile`, so they gave names and filled the list |

## Points the docs review left open

The last docs review passed with ten minor points. They are settled here, and the scope stays as it was approved.

| Point | Settled as |
|---|---|
| Unit tests start late | `tests/affected-parts.test.ts` starts in section 1 and is part of the Check of section 2 as well |
| An approval whose base is `null` | The same as a base that is gone: the command and the gate treat it as "without a base" |
| A blank line or a wrapped line between `**Used by:**` bullets drops what follows | `approve` refuses, and says to keep the bullets together, one line each. The shared reader of bullets does not change |
| "You only see the docs you are pointed at" in the doc reviewer | The search for readers is named there as the exception |
| A symlink that leads outside | Outside the line and still inside the project |
| What the 5 seconds include | Above |
| Splitting the old base name | The same way as the text, so `markAsRead` stays one name |
| `test/`, `tests/`, `__tests__/` | At any depth |
| Where printed paths start | At the top of the project, or of the repository when there is no project. Run from a folder below it, the output says so |
| Unknown options | Anything that starts with `-`, except `--all`, is refused with the usage line before it reaches git |
