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
