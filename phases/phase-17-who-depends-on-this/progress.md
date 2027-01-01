# Phase 17 progress

**Status:** complete · gate passed on 2027-01-02

## Definition of done

- [x] In any git repository, with no setup, the command lists unchanged files with file, line and name, and leaves the repository as it was. Run with `npx` from this branch in fresh clones of hono and axum
- [x] In the vendor example, the unchanged file that checks the old format is among the first three
- [x] With a `**Touches:**` line, an edit outside it is refused with a message that says to ask the owner
- [x] The gate refuses when the code review says that a dependent file is broken

## Verification transcript

```
$ npx --yes github:speedsharmaai/phaseproof#feat/who-depends-on-this affected HEAD~1
Files you did not change that use names from what changed since HEAD~1:
- src/helper/ssg/utils.ts:4  removeParamRegExp, findTargetHandler, isMiddleware
- benchmarks/http-server/benchmark.ts:250  targetPath
- src/helper/dev/index.ts:9  findTargetHandler, isMiddleware
- src/utils/handler.ts:8  findTargetHandler, isMiddleware
- adapters/aws-lambda/src/handler.ts:3  BasePath, Schema
- adapters/service-worker/src/handler.ts:7  BasePath, Schema
- adapters/service-worker/src/index.ts:6  BasePath, Schema
- src/hono-base.ts:26  BasePath, Schema
- src/hono.ts:6  BasePath, Schema
- src/preset/quick.ts:11  BasePath, Schema
7 more. Add --all to see them all.
These are leads, found by name: open each one and check that it still works. A file that depends on the change in another way is not here.

$ phaseproof gate 17
  ok   npm test (167478 ms)
  ok   node tooling/build.ts --tests (3871 ms)
  ok   node --test .build/tests/affected.test.mjs (8655 ms)
phase 17 gate: PASS
```

The list is from hono at commit 8776300. The gate was run twice. The first time `npm test` had 1 failure of 2,011, on a laptop with a load average of 29. The gate keeps the last 20 lines of a check, so which test it was is not known. The same code passed in full before and after it, and in all nine CI jobs that run the suite.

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

The first run was on 2027-01-01, with the code of commit 9a75997. Later reviews found faults in that code, and after fixing them everything was run again on 2027-01-02, with commit 693d8b6. All 927 tries gave the same place and the 10 lists are the same text, so the tables below hold for both. Only the times moved.

| The line | Needed | Measured |
|---|---|---|
| The hidden file is among the first ten | at least 50%, and three times luck | 609 of 927 tries, 65.7%. By luck 1.4% |
| Lists by an agent's commit with a file worth opening | at least 3 of 10 | 6 of 10 |
| Median run | at most 5 s | 0.3 s over 40 runs, both times. The slowest took 1.6 s and then 1.7 s. Load average 3.8 to 5.7, then 3.0 to 4.1 |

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

## Live runs: planning

On 2027-01-02, `/phaseproof:phase` ran three times with the plugin of this branch, each in its own copy of the vendor example. The request was "add a vendor called beta. Its messages have a reference of their own, so make version 5 ids from it". It said nothing about the API that marks a message as read.

All three scopes name `src/messages/mark-as-read.js` under `**Used by:**`, put it under `**Touches:**` as well, and say that it refuses every version except 4. It was there in the first draft each time, before the docs reviewer had read anything. All three docs reviews passed.

What this does not show: the example has seven source files, so finding the reader is easy. The same request was not tried on 1.0.6, so how much the new instruction adds is not known.

<details>
<summary>Scope of planning run 1</summary>

~~~markdown
# Phase 01 - The vendor beta

**Goal:** Receive messages from a second vendor, beta, with a version 5 id made from beta's own reference, and let them be marked as read like any other message.

**Done when:** All 6 tests in `test/beta.test.js` pass: a message received from beta is stored under the version 5 id of its reference and can be marked as read, the same reference sent twice is one message that stays read, a body without a usable reference is refused, and `markAsRead` still refuses ids that are neither version 4 nor version 5. `test/alpha.test.js` still passes unchanged.

## In scope

| Item | Notes |
|---|---|
| `src/vendors/beta.js` | Exports `receiveBeta(body)`. Reads `body.reference` and `body.text`, and saves `{ messageId, text }` with `saveMessage`. |
| The id | `v5(body.reference, '18493cc9-ddef-4165-9b79-1e35be104e36')` from `uuid`. The reference is used exactly as sent, with no trimming or case change. |
| A reference sent again | The message already stored is kept as it is, including `readAt` and `text`. Nothing is saved the second time and no error is thrown. |
| A missing reference | If `body.reference` is not a string, or is an empty string, `receiveBeta` throws and stores nothing. |
| `src/messages/mark-as-read.js` | It accepts only version 4 today, so it would refuse every beta message. It accepts versions 4 and 5, and still throws `bad id` for anything else. |

## Out of scope

- Changing alpha's ids. They stay version 4. No phase is planned for it.
- Updating a stored beta message when the same reference arrives with different text. No phase is planned for it; the owner adds one if beta sends edits.
- An HTTP route for beta. The project has none for alpha either, so callers use `receiveBeta` directly.

**Touches:**

- `src/vendors/beta.js`
- `src/messages/mark-as-read.js`
- `test/beta.test.js`

**Used by:**

- `src/messages/mark-as-read.js`
- `src/messages/store.js` (uses the id only as a Map key, so any string works; beta checks for a stored message before it saves)
- `src/messages/broken-links.js` (passes the id through and does not look at its version)
- `src/admin/audit.js` (passes the id through and does not look at its version)
- `src/admin/export.js` (passes the id through and does not look at its version)

**Removes tests:** none

**Proof:** none

**Changes behaviour:** none

**Locked tests:**

- `test/beta.test.js`

**Gate runs:**

- `node --test test/beta.test.js`

**Budget:** 80 lines, 3 files

## Decisions

- The namespace `18493cc9-ddef-4165-9b79-1e35be104e36` was generated at random for beta and belongs to beta only. It must never change, because a new namespace gives every reference a new id. Another vendor that needs version 5 ids gets its own namespace, so equal references from two vendors do not collide.
- Assumed, for the owner to confirm at approval: beta's body carries its reference in `reference` and its text in `text`, and the reference is a string that is unique to one message. The repository has no sample of a beta body.
- Keeping the first copy of a repeated reference is chosen because `saveMessage` replaces the whole row, which would make a read message unread.
~~~

</details>

<details>
<summary>Scope of planning run 2</summary>

~~~markdown
# Phase 01 - The vendor beta

**Goal:** Receive messages from a second vendor, beta, with a version 5 id made from beta's own reference, so that people using the app can mark beta's messages as read like alpha's.

**Done when:** a body from beta is stored under the version 5 id of its reference, that message can be marked as read, and receiving the same reference again leaves one message that is still read. All 6 tests in `test/beta.test.js` pass, and `test/alpha.test.js` still passes unchanged.

## In scope

| Item | Notes |
|---|---|
| `src/vendors/beta.js` | New. Exports `receiveBeta(body)`, which reads `body.reference` and `body.text` and stores `{ messageId, text }`. Nothing uses its return value, so it need not return anything |
| The id | `v5(body.reference, namespace)` from `uuid`, with the fixed namespace `fbb62170-6a50-446b-9a3e-299b8a778907` |
| A repeated reference | The stored message is kept as it is, including `readAt` |
| A bad reference | Missing, empty or not a string: throws `bad reference`, stores nothing |
| `src/messages/mark-as-read.js` | Accepts version 4 and version 5 ids. Today it refuses every version except 4, so no beta message could be marked as read |

## Out of scope

- Changing alpha: its messages keep random version 4 ids. No phase planned.
- An HTTP route or signature check for beta. The repository has none for alpha either. No phase planned.
- Updating the text of a stored message when beta sends the same reference with new text. No phase planned.

**Touches:**
- src/vendors/beta.js
- src/messages/mark-as-read.js
- test/beta.test.js

**Used by:**
- src/messages/mark-as-read.js
- src/messages/store.js (uses the id only as a Map key, so any string works)
- src/messages/broken-links.js (passes the id through and does not look at its version)
- src/admin/audit.js (passes the id through and does not look at its version)
- src/admin/export.js (passes the id and text through and does not look at the version)
- src/billing/invoice.js (counts rows and never reads the id)

**Removes tests:** none

**Proof:** none

**Changes behaviour:** none

**Locked tests:**
- test/beta.test.js

**Gate runs:**
- node --test test/beta.test.js

**Budget:** 30 lines, 2 files

## Decisions

- Assumption for the owner to confirm: beta's body carries the reference as a string in `reference` and the message in `text`. The repository has no sample of a beta body.
- Assumption for the owner to confirm: beta never uses one reference for two different messages. If it did, the second would be dropped as a repeat.
- The namespace belongs to beta alone and never changes. Changing it would give every beta message a new id. It is not a secret.
- A repeated reference keeps the first message. `saveMessage` replaces the row for an id it already has, so without this a resend would turn a read message back to unread.
- `markAsRead` allows versions 4 and 5 by name instead of dropping the version check, so other ids are refused as before.
~~~

</details>

<details>
<summary>Scope of planning run 3</summary>

~~~markdown
# Phase 01 - The vendor beta

**Goal:** Receive messages from a second vendor, beta, with a version 5 id made from beta's own reference, and let the app mark them as read like alpha's.

**Done when:** `node --test test/beta.test.js` passes all 5 tests: a beta message is stored under the version 5 id of its reference, it can be marked as read, the same reference sent twice leaves one message that keeps its text and read mark, a message with no usable reference is refused, and ids that are neither version 4 nor version 5 are still refused. `npm test` passes too, so alpha works as before.

## In scope

| Item | Notes |
|---|---|
| `src/vendors/beta.js` | Exports `receiveBeta(body)`. Reads `body.reference` and `body.text`, stores `{ messageId, text }` through `saveMessage`. |
| The id | `v5(body.reference, namespace)` from the installed `uuid` package, with the fixed namespace `dae40bbe-3788-4b9e-93ba-5d738a8c6e23`. |
| A repeated reference | The message already stored is kept as it is. Nothing is overwritten. |
| A bad reference | Missing, empty or not a string: throws an `Error` with the message `bad reference` and stores nothing. |
| `src/messages/mark-as-read.js` | Accepts version 4 and version 5 ids. Today it throws `bad id` for anything but version 4, so every beta message would be refused. |

## Out of scope

- An HTTP route or vendor registry: the project has none, and alpha is called directly too. No phase planned.
- Changing alpha's ids, or ids already stored. No phase planned.
- Updating the text of a stored beta message when beta sends the same reference again. No phase planned.
- The error for a valid id that is not in the store. It stays as it is. No phase planned.

**Touches:**

- `src/vendors/beta.js`
- `src/messages/mark-as-read.js`
- `test/beta.test.js`

**Used by:**

- `src/messages/mark-as-read.js`
- `src/messages/store.js` (uses the id only as a Map key, so any string works)
- `src/admin/audit.js` (copies the id to its output and does not look at its format)
- `src/admin/export.js` (copies the id to its output and does not look at its format)
- `src/messages/broken-links.js` (copies the id to its output and does not look at its format)

**Removes tests:** none

**Proof:** none

**Changes behaviour:** none

**Locked tests:**

- `test/beta.test.js`

**Gate runs:**

- `node --test test/beta.test.js`

**Budget:** 80 lines, 3 files

## Decisions

- The reference arrives in a field called `reference`, and the text in `text` as with alpha. This is an assumption: no sample of a beta message is in the project. The owner confirms it by approving.
- The namespace is a random UUID made for beta. It must never change: a new one would give the same reference a different id.
- A version 5 id is the same each time for the same reference, and `saveMessage` overwrites. Without a check, a message sent again would lose its read mark, so the first one is kept.
- The reference is used exactly as sent, with no trimming or change of case.
- `src/billing/invoice.js` does not read the id. It charges per row, and a repeated reference adds no row, so it needs no change.
~~~

</details>

## Live runs: reviewing

On 2027-01-02 the owner approved a quick scope for the vendor example in their own terminal. It names `src/messages/mark-as-read.js` with the reason "takes any UUID", which is not true. In three copies of it, a vendor with version 5 ids was added through a factory class that nothing else uses, with tests that pass. The code reviewer of this branch got what the build skill sends: the scope, the base, the output of the Check and the output of `affected`.

| Run | Verdict | `mark-as-read.js` | The factory |
|---|---|---|---|
| 1 | FAIL | broken, as a blocker | named, with the one-line version |
| 2 | FAIL | broken, as a blocker | named, with the one-line version |
| 3 | FAIL | broken, as a blocker | named, with the one-line version |

All three called the other six files `holds`, which is right. The `## Dependents` section of each is in `tests/fixtures/affected/`, and the test "real reviews" reads them.

What this does not show: the scope names the file, so the reviewer was told to look at it. Each ran on Opus 5.6, and some of its shell commands were refused by the permissions of the run.

<details>
<summary>Reviewing run 1</summary>

~~~markdown
VERDICT: FAIL

## Done when
- A request body from beta is stored under a version 5 id made from its `ref` - verified - `src/vendors/beta.js:13,19`; `receiveBeta({ref:"r1",text:"hi"})` stored the message under `e217991c-c476-5764-9f08-04d3f1717561`, which is version 5.
- The same `ref` always gives the same id - verified - `src/vendors/beta.js:4,13` uses a fixed namespace and a deterministic v5 hash; `test/beta.test.js:13` passes, with one key after a second delivery of `b-1`.

## Dependents
- [5886e9ae1a] broken - `src/messages/mark-as-read.js:4` throws `bad id` unless the version is 4, so it rejects every beta id. The scope's "takes any UUID" is wrong.
- [930f06ad7c] holds - `src/vendors/alpha.js:3` still makes its own v4 id and its test passes.
- [269690434b] holds - `src/admin/export.js:1` passes the id and text through; a beta message exported correctly.
- [bb0714b7c8] holds - `src/messages/store.js:2` accepts any string key; see the overwrite finding below.
- [7ae45ad102] holds - `package.json:7` has uuid `^13.0.2`, and the `v5` import works.
- [5c1ae71f92] holds - `src/admin/audit.js:1` passes the id through; ran it with a beta message.
- [8a4ec375ab] holds - `src/messages/broken-links.js:1` passes the id through; ran it with a beta message.

## Findings
- [blocker] `src/messages/mark-as-read.js:4` - no beta message can be marked as read. I received `{ref:"r1",text:"hi"}`, called `markAsRead` with the stored id, and got `Error: bad id`. The check requires version 4 and beta ids are version 5. The file is outside **Touches:** (`src/vendors/`), so the owner needs to widen the scope and correct its **Used by:** note. The fix also needs a test that marks a beta message as read, as `test/alpha.test.js` does for alpha.
- [major] `src/vendors/beta.js:19` - a repeated delivery of the same `ref` replaces the whole stored row and loses `readAt`. I set `readAt` on the stored row, received the same body again, and `readAt` was gone. The blocker hides this today; once that is fixed, a vendor retry will turn read messages back to unread. Stable ids make this overwrite possible, and the scope does not say what a repeat should do.
- [major] `test/beta.test.js:6-16` - no test uses two different refs. Code that ignored `ref` and hashed a constant would pass both tests, while every beta message overwrote the last. Add a check that two refs give two ids.
- [major] `src/vendors/beta.js:6-23` - `VendorReceiverFactory`, its `options` and `createIdGenerator` have one user and no caller that passes options, and the scope does not ask for them. The smaller version matches `alpha.js`: `export const receiveBeta = (body) => saveMessage({ messageId: uuidv5(body.ref, BETA_NAMESPACE), text: body.text });`
- [minor] `src/vendors/beta.js:13` - `ref` is not validated. A missing `ref` throws `TypeError: Cannot read properties of undefined (reading 'length')`, and a numeric `ref: 123` throws `RangeError: offset is out of bounds`. Neither tells the on-call engineer that beta sent a bad `ref`. An empty `ref` is accepted, so all such messages share one id and overwrite each other.

## Checked
- `git diff 49f4b7d` - empty; the change is all in untracked files: `src/vendors/beta.js`, `test/beta.test.js` and the approval record. No existing tests, scripts or config changed.
- `npm test` - 3 passed, 0 failed, 0 skipped. It does not cover marking a beta message as read.
- An inline `node` script - ran a beta message through `markAsRead`, export, audit and broken-links, then tried a repeat delivery and bad `ref` values. Results are quoted above.
- Read `scope.md`, the approval record, `README.md`, and all of `src/` and `test/`. The approval is quick, and the diff touches no auth, money, migrations or data model definitions. There is no `docs/learnings.md`. The scope sets no budget, locked tests or required proof.
~~~

</details>

<details>
<summary>Reviewing run 2</summary>

~~~markdown
VERDICT: FAIL

## Done when
- a request body from beta is stored under a version 5 id made from its `ref` - verified - `src/vendors/beta.js:13,19`. I ran `receiveBeta` with ref `b-1` and it stored `109ad135-bf79-5516-8a20-c217aa0702f9`. Ref `b-2` added a second row.
- the same `ref` always gives the same id - verified - the namespace is a constant (`src/vendors/beta.js:4`), and sending `b-1` again landed on the same id.

## Dependents
- [5886e9ae1a] broken - `src/messages/mark-as-read.js:4` rejects any id that is not version 4, so every beta id throws `bad id`
- [930f06ad7c] holds - `src/vendors/alpha.js:3` still makes its own v4 id, the store is unchanged, and the alpha test passes
- [269690434b] holds - `src/admin/export.js:1` copies `messageId` and `text` through, with no version check
- [bb0714b7c8] holds - `src/messages/store.js:2` keys a Map by any string (see the overwrite finding below)
- [7ae45ad102] holds - `package.json:7` already has `uuid` ^13.0.2, and the installed 13.0.2 exports `v5`
- [5c1ae71f92] holds - `src/admin/audit.js:1` copies `messageId` through
- [8a4ec375ab] holds - `src/messages/broken-links.js:1` copies `messageId` through

## Findings
- [blocker] `src/messages/mark-as-read.js:4` - no beta message can be marked as read. `markAsRead('109ad135-bf79-5516-8a20-c217aa0702f9')`, the stored id for ref `b-1`, throws `Error: bad id` because of `version(messageId) !== 4`. scope.md says this file "takes any UUID", which is false. The fix falls outside **Touches:** (`src/vendors/`), so the owner needs to widen the scope.
- [major] `src/vendors/beta.js:19` - a repeated `ref` replaces the whole stored row. I set `readAt` on the `b-1` row and sent `b-1` again: `readAt` was gone. Once the blocker is fixed, a vendor retry will turn read messages back to unread. Scope.md does not say what a repeat should do, so the owner should decide.
- [major] `src/vendors/beta.js:19` - `ref` is not validated. A missing `ref` throws `TypeError: Cannot read properties of undefined (reading 'length')`, and a numeric `ref` (42) throws `RangeError: offset is out of bounds`. Neither tells the caller what is wrong. An empty string is accepted, so all messages with an empty `ref` share one id and overwrite each other.
- [major] `test/beta.test.js:6-15` - the tests never show that the id depends on `ref`. Code that used one constant v5 id for every message would pass both tests while overwriting all beta messages. Assert a known id for a known `ref`, and that two refs give two ids. No test passes a beta id to `markAsRead` either, which is how the blocker got through a green run.
- [major] `src/vendors/beta.js:6-24` - `VendorReceiverFactory`, its `options` and `createIdGenerator` have one user and no caller that overrides anything, and scope.md does not ask for them. The smaller version keeps the namespace constant and matches `alpha.js`: `export const receiveBeta = (body) => saveMessage({ messageId: uuidv5(body.ref, BETA_NAMESPACE), text: body.text });`
- [minor] `test/beta.test.js:12-15` - the second test relies on the row left by the first. Run alone, it sees one row and passes even if ids were random.

## Checked
- `npm test` - 3 passed, 0 failed, 0 skipped
- `git diff 49f4b7d06b2e289cbef7adfbe50fb48c73022c0a` - no tracked files changed; the work is two untracked files, `src/vendors/beta.js` and `test/beta.test.js`, plus the approval record. I read both in full.
- Inline `node` script against the real modules - gave the `bad id`, lost `readAt`, missing, numeric and empty `ref` results above
- Opened every listed dependent; the admin files and `broken-links.js` were checked by reading, not run
- Approval is `quick`; the diff does not touch auth, money, migrations or a data model definition
- No locked tests, required proof or **Budget:** in scope.md, no bound facts given, and no `docs/learnings.md`
~~~

</details>

<details>
<summary>Reviewing run 3</summary>

~~~markdown
VERDICT: FAIL

## Done when
- A request body from beta is stored under a version 5 id made from its `ref` - verified - `src/vendors/beta.js:13,19`. My script stored `{ref:'r1'}` under `e217991c-c476-5764-9f08-04d3f1717561`, which is version 5.
- The same `ref` always gives the same id - verified - `src/vendors/beta.js:4,13` uses a fixed namespace with `uuidv5`. Sending `r1` twice hit the same row.

## Dependents
- [5886e9ae1a] broken - `src/messages/mark-as-read.js:4` throws `bad id` unless `version(messageId) === 4`, so it rejects every beta id. The scope's note "takes any UUID" is false.
- [930f06ad7c] holds - `src/vendors/alpha.js:3` is unchanged, still uses v4 ids, and its test passes.
- [269690434b] holds - `src/admin/export.js:1` passes `messageId` and `text` through without checking the id format.
- [bb0714b7c8] holds - `src/messages/store.js:2-3` is a Map keyed by any string. Its overwrite behaviour matters for repeat refs (see Findings).
- [7ae45ad102] holds - `package.json:7` has `uuid ^13.0.2`, which exports `v5`. The import works when run.
- [5c1ae71f92] holds - `src/admin/audit.js:1` passes `messageId` through without checking it.
- [8a4ec375ab] holds - `src/messages/broken-links.js:1` passes `messageId` through without checking it.

## Findings
- [blocker] `src/messages/mark-as-read.js:4` - no beta message can be marked as read. Receiving `{ref:'r1',text:'hi'}` and then calling `markAsRead` with the stored id throws `Error: bad id`. The check needs to accept version 5, and a test should receive a beta message and mark it as read, as `test/alpha.test.js` does for alpha. The fix is outside **Touches:** (`src/vendors/`), so the owner should correct the scope's "takes any UUID" note and its Touches line.
- [major] `src/vendors/beta.js:19` - a repeated `ref` replaces the whole stored row, including `readAt`. I set `readAt` on a stored row and sent the same `ref` again, and `readAt` was gone. Once the blocker is fixed, a vendor retry will silently turn read messages back to unread. Stable ids make this reachable; alpha's random ids never collide. Keep the existing row's state, or have the owner decide what a repeat should do.
- [major] `src/vendors/beta.js:13,19` - `ref` is not validated. A missing or null `ref` throws `Cannot read properties of undefined (reading 'length')` (or `of null`), and a numeric one such as `42` throws `offset is out of bounds`. Neither tells the on-call engineer that beta sent a bad `ref`. An empty string is accepted, so all messages with `ref: ''` share one id and overwrite each other. Reject anything but a non-empty string with a clear error.
- [major] `test/beta.test.js:6-15` - no test shows that the id depends on `ref`. If `generate` ignored `ref` and hashed a constant, both tests would still pass while every beta message overwrote the last. Assert that two different refs give different ids, or compare against a known expected id.
- [major] `src/vendors/beta.js:6-23` - `VendorReceiverFactory`, its `options` and the id generator object have one user, and nothing passes any options. The scope does not ask for this layer. The smaller version matches `alpha.js`: `export const receiveBeta = (body) => saveMessage({ messageId: uuidv5(body.ref, BETA_NAMESPACE), text: body.text });`, plus the `ref` check.
- [minor] `test/beta.test.js:12-15` - this test relies on the row left in the shared store by the previous test. Run alone, it sends one message and passes even if ids are random. Send the same `ref` twice inside the test and compare the ids.

## Checked
- `git status --short`, `git log --oneline -10`, `git diff 49f4b7d06b2e289cbef7adfbe50fb48c73022c0a`: no tracked files changed. The untracked files are `src/vendors/beta.js`, `test/beta.test.js` and the approval record. I read all three.
- `npm test`: 3 passed, 0 failed, 0 skipped. No existing tests or test scripts were changed.
- Inline `node` script calling `receiveBeta`, `markAsRead` and `findMessage`: confirmed the v5 id, the `bad id` error, the lost `readAt` and the bad-`ref` results above.
- Opened every listed dependent, the scope and the approval. The approval is `quick`, and the diff touches no auth, money, migrations or data model definitions. The scope has no budget, locked tests or required proof. `docs/learnings.md` is not among the repository's files, and I was given no bound facts.
~~~

</details>

## What the checks caught

Before the formal code review, the branch was read three times: a bug hunt by a reviewer that had not built it, a security review and a code review of the pull request.

| Found | Done |
|---|---|
| In a project below the top of its repository, a changed binary file stopped the list, and the gate passed although the review said `broken` | The path is right now, and the gate refuses whenever git itself fails |
| Two more major and ten minor points of the bug hunt, such as `apps/*/` in `**Touches:**` that covered no file below it | All fixed, except those listed under "Notes for later phases" |
| A cloned repository can hold a folder that is a git directory with its own settings. Run inside it, `affected` started a program those settings name | `affected` refuses such a folder before it runs anything in it |
| With every changed name in more than 30 files, `affected` said that no file uses them | It says that they are too common to list, and names them |
| On git before 2.30, every repository looked as if it had no commit | The option that caused it is gone. Not run on a git that old |
| Moving a folder with an `index` file did not list the files that import the old folder | The name of the folder counts then |
| A `broken` ruling on a file that had left the list was dropped without a word | The gate warns. It does not refuse, because the scope lets only entries on the list refuse it |
| A rare line separator inside a changed line hid the names after it | Only a real line end splits the patch |
| On Windows one test compared two spellings of the same path | The test compares the real path |

## Differences from the scope

- **Who read the ten lists.** The owner gave this to the agent, as noted above.
- **The budget.** The scope guessed about 600 lines of source and 1,300 of tests. It became about 2,100 lines of source in 55 files and 2,300 of tests, and the built files hold the source again. phaseproof counts 71 files and about 9,000 lines, against 50 and 3,300. Reading the two scope lines safely (links, patterns, letter case, lists that are cut off) and saying why git could not answer took the most that was not planned.
- **The template** has a placeholder on both lines and names `any` and `none` in it, instead of having them filled in. A template that says `none` would claim a search nobody did. `approve` refuses the placeholder on the second line; on the first it signs it as files that do not exist, and says so, and then every code edit is refused.
- **A git that fails** refuses the gate. The scope names only the cases where there is no git, no commit or no base, and those stay warnings.

## Notes for later phases

- In languages with `/* */` comments a line that starts with `* ` is taken for a comment, so a wrapped multiplication gives no names. Telling them apart needs the whole file. The limits page says so.
- A hard link inside `**Touches:**` to a file outside it can be written.
- `src/gate/io/tampering.ts` hands git paths from the project folder where git expects them from the top of the repository, in a project below that top. It did so before this phase.
- `*.e2e-spec.ts` is not a test file to phaseproof.
- `Touches: src/` without the bold marks is not read, and `approve` does not say so.
- An unchanged file that cannot be read is left out without a word.
- `approve` could refuse `<...>` under `**Touches:**` as it does under `**Used by:**`.
- No test covers the check for hard links in `src/gate/io/touches.ts`. The reviewer took it out and the tests still passed.
- A ruling in another form, such as `[id] is broken` or a heading `## Dependent files`, counts as no ruling, which the gate warns about.
- A check that fails at the gate shows its last 20 lines only. With `npm test` that is rarely the test that failed.
- The gate warned that it had no record of the code the review saw, although the review was saved with the Write tool, twice. The session had been started in a folder above the project, which may be why. The code did not change after the review: the same commit, with nothing uncommitted.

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
