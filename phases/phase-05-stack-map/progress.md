# Phase 05 progress

**Status:** complete, fix round 1 of code review done · verified 2026-12-13

## Definition of done

- [x] On the three fixture projects, `phaseproof stack` lists every planted dependency (21 of 21) and nothing else as a dependency
- [x] The one unused package per fixture is listed separately as "installed, not used" (mysql2, pymongo, amqplib)
- [x] Every `file:line` printed points at a line that exists (checked for stdout, `stack.json` evidence, operations and unused rows)

## Verification transcript

```
Section 1: ls tests/fixtures/stacks/*/expected.json
  tests/fixtures/stacks/next-chat/expected.json
  tests/fixtures/stacks/node-orders/expected.json
  tests/fixtures/stacks/py-billing/expected.json
  entries: node-orders 6, py-billing 8, next-chat 7, total 21

Section 2: node --test tests/stack.test.mjs (8 runs): 41 tests, 41 pass, 0 fail each time
  "21 of 21 planted entries found" test passes; fake secrets (6 values) absent from stdout, stderr and everything under .phaseproof/
node --test tests/*.test.mjs (3 runs): 550 tests, 550 pass, 0 fail each time (509 before this phase)

Section 3: headless, one attempt, in a temp copy of node-orders with .env written from env.fixture:
  claude -p "/phaseproof:stack" --plugin-dir <this tree> --model haiku --permission-mode acceptEdits --allowedTools Bash Write Edit Read Agent Task Glob Grep
  exit 0; docs/stack.md written. Outside APIs: payments, Contract openapi/payments.yaml, POST /v1/charges src/payments.js:6, GET /v1/charges/{id} src/payments.js:7.
  Installed, not used: mysql2 package.json:11. No secret in docs/stack.md or the final message.

Section 4: temp project (py-billing, init, stack, touch docker-compose.yml):
  warn .phaseproof/stack.json is older than docker-compose.yml, so the stack map may be out of date. Run /phaseproof:stack to refresh it
  (one line; before the touch doctor prints none)

After fix round 1: node --test tests/*.test.mjs (3 runs): 567 of 567 each; tests/stack.test.mjs (5 runs): 58 of 58 each
measure() against origin/main (8289d4b): 1,981 lines in 33 files (budget 2,200 and 40)
```

## What the checks caught

- First fixture run: nothing wrong. The decoys, the own-service rule and the AsyncAPI channels worked first time; the doctor test failed once because the test reset no mtimes after a second `stack`.
- Running `phaseproof stack` from this repository writes `.phaseproof/` into it. I did that once by hand and removed it.

## Fix round 1 (code review: 2 blockers, 5 majors, 5 minors)

- 1: every "could not read" reason is the line number and a fixed sentence; no text of the file reaches stdout or `stack.json` (tests plant secrets in compose, Kubernetes and Helm forms, and a `user:pass@host` URL).
- 2: a package's line is found by walking the JSON with its own braces, inside `dependencies` (or `optionalDependencies`, `require`); fallback is the section's own line. Pom, Gradle, Gemfile and pyproject only count their real dependency sections. `expected.json` now lists the exact `file:line` for every entry and the test compares it.
- 3: oversized, binary, bad-`---`-document and partly unreadable files each give a note; UTF-16 and UTF-8 BOM are decoded; every YAML document is read.
- 4: an env key alone is never an entry; it confirms an existing one or goes to `candidates` (shown under "Not sure about"). (Round 2 removed the HTTP-call rule that round 1 added here: an outside API with no spec, SDK or compose service, tax and giphy, is a candidate.) Framework prefixes are stripped.
- 5: `import a, redis`, parenthesised from-imports and Rails `Bundler.require` count; Gemfile test and development groups do not.
- 6: the skill forbids opening any env file in every step.
- 7 to 11: multi-line quoted env values, duplicate and complex YAML keys, doctor's damaged, deleted and other-host wording, one file read at a time (`stats.peakHeld` is 1 over 20,001 files), and "skipped a link".

## Fix round 2 (second code review: 1 blocker, 3 majors, 3 minors)

- Blocker: the env-key HTTP-call rule is gone; no route turns an env key into an entry. A key confirms an entry found elsewhere, and an OpenAPI file whose title matches a key name is the one place a key and a spec agree on an entry (payments, pay). Tax and giphy are candidates. The five reviewer lines (own-host fetch, static file, log, message, comment) are a test that produces no entry.
- 1: every manifest of the deepest folder is searched for imports. 2: poetry groups other than main, `[project.optional-dependencies]`, `[dependency-groups]` and `requirements-dev*`, `requirements-test*`, `dev-requirements*`, `test-requirements*` are not runtime (those files are not read at all). 3: a package with no import adds evidence only to an entry of its own folder, and a dev gem is never pending. 4: brackets are counted outside quotes. 5: `require: false` gems are not loaded by Bundler.require. 6: backtick env values are tracked. `url` joined the generic env stems.
- Changed expected values in this phase's own files: every `expected.json` gained `candidates` (node-orders none, py-billing tax at `.env.production:6` and `app/tax.py:11`, next-chat giphy at `.env.local:7` and `src/services.js:7`) and lost entries `tax` and `giphy`, so the planted things are 19 entries and 2 candidates (21). In `tests/stack.test.mjs` the 21-of-21 test counts both, the Gemfile reader test expects `noRequire`, the Rails test expects no unused test gem, and the "env key confirms" test expects tax as a candidate.
- After round 2: node --test tests/*.test.mjs (3 runs): 574 of 574 each; tests/stack.test.mjs (5 runs): 65 of 65 each; measure() against origin/main: 2,086 lines in 33 files.

## Fix round 3 (third code review: 5 majors, minors)

- Three general rules: when unsure a dependency is not runtime; evidence stays in the entry's own folder (compose, Kubernetes and Helm files that name the service excepted); anything skipped or not understood gives a "could not read" note.
- 1: env and source evidence and specs attach only to an entry whose folder holds the file. 2: any requirements file with dev, test, tests, testing, lint, docs, ci or local in its name is not read. 3: any Gemfile `group`/`groups` key or block that does not include `default` makes a gem non-runtime. 4: a source file over 1 MB or unreadable is named and the packages only it could import are "not checked" (`notChecked` in `stack.json`); an unreadable folder is named. 5: Python imports are parsed as statements (strings and comments blanked, `;` splits, `from a.b import c` is `a`).
- Minors: Gradle block comments, poetry `optional = true` and `extra ==` markers, a poetry dependency table, a compose `services` list, an array `dependencies` and an unterminated pom.xml.
- After round 3: node --test tests/*.test.mjs (3 runs): 581 of 581 each; tests/stack.test.mjs (5 runs): 72 of 72 each; measure() against origin/main: 2,280 lines in 33 files, 80 lines over the 2,200 budget (tests are most of it).
- scope.md "Done when" now says each of the 21 is found, 19 as dependencies and 2 as candidates.
- Changed expected values: in `tests/stack.test.mjs` the python imports test no longer counts `from messaging import (pika)`; no fixture file changed.

## Fix round 4 (fourth code review: 3 majors)

- Rule A is an allowlist per manifest type (table in scope.md "Runtime sections" and the README). Changed on the way: `optionalDependencies` and `tool.poetry.group.main.dependencies` no longer count; pom dependencies must sit directly under `<project><dependencies>` (not `<profiles>`, `<build>`, `<dependencyManagement>`), with scope compile or runtime and not optional; Gradle counts implementation, api, runtimeOnly, compile and runtime only; composer drops `php` and `ext-*`.
- Rule B is one function, `add()`, which refuses any evidence whose file is outside the entry's folder unless it is a compose, Kubernetes, Helm or broker line naming the service; an env key is "confirmed" only when `add()` took its env line. The spec-plus-env entry is made only when no entry of that name exists anywhere. `related()` is called only by `find()`.
- Rule C: `-r` includes are followed (`-c` constraint files are not, because they add no dependencies; that is my reading, please check it), `libs.*` gives "version catalog not read", an unparseable line inside an allowed pyproject, Go or pom section gives a note, `setup.py` and `setup.cfg` are "manifest not recognised", compose `${VAR:-image}` is read, and skipped folders are printed (except `.git` and `.phaseproof`).
- After round 4: node --test tests/*.test.mjs (3 runs): 588 of 588 each; tests/stack.test.mjs (5 runs): 79 of 79 each; measure() against origin/main: 2,467 lines in 33 files, 67 over the 2,400 budget (tests and readers).
- Kept as before: a gem with `require: false` still counts when something imports it elsewhere (the round-2 rule), so it is not dropped by the allowlist line.
- Changed expected values in `tests/stack.test.mjs`: the composer reader no longer returns `php`; the Java pom case wraps its dependency in `<dependencies>`; the dev-sections test no longer expects `kafka-python` from `[tool.poetry.group.main.dependencies]`.

## Fix round 5 (fifth code review: 4 majors)

- Gradle: only a top-level `dependencies { }` (or one inside `allprojects` or `subprojects`) counts, found by tracking the block names; `constraints` inside it does not; `"implementation"("g:a:v")` is read.
- pip includes: each requirements file is a root that walks its own includes with its own seen set, nothing is skipped because another folder included it, and package evidence from an included file is kept for the root's folder (`root` field). A package that only an outside include declares is not reported "installed, not used" in that folder.
- URL, VCS and editable lines: `#egg=` or `name @` gives the name, anything else is the note "a URL or path requirement"; no URL text is printed (a test plants tokens).
- Python strings: a backslash-continued string and a triple-quoted one hide their lines.
- Env key search is a Set lookup per identifier word (no RegExp from key names), and the YAML duplicate-key check is a Set, so 20,000 keys over 400,000 lines and a 20,000-service compose file take about 5 seconds together.
- Changed expected values in `tests/stack.test.mjs`: the readers test passes a problems array to `readRequirements` because the `https://` line is now a note instead of dropped silently.

- After round 5: node --test tests/*.test.mjs (3 runs): 593 of 593 each; tests/stack.test.mjs (5 runs): 84 of 84 each; measure() against origin/main: 2,594 lines in 33 files, 94 over the 2,500 budget. Every problem a reader finds in a file is now printed, not only the first.

## Fix round 6 (sixth code review: 2 majors, 2 minors)

After round 6: full suite 596 of 596 (3 runs), tests/stack.test.mjs 87 of 87 (5 runs), measure() against origin/main 2,704 lines in 33 files (4 over the 2,700 budget).

- Gradle is one linear pass over the text: block names come from a bounded scan back from each brace (no regex over the prefix), comments and strings are skipped as they are met, so a one-line `dependencies { implementation 'g:a:v' }` and a brace on the next line both count. A one-line `allprojects { dependencies { ... } }` counts now too (a round-5 test expected it not to; changed).
- Notes are de-duplicated with a Set and capped at 20 per file plus "and N more problems in <file>" (`more` in `stack.json`). A 1 MB file of a million braces and a 1 MB requirements file of 249,000 bad lines each finish the run in well under 5 seconds (one test, both inputs).
- A `-r` or `-c` include that names an env-file pattern gets the note "include points at an env file, not read" and is never opened. `-c` files that are not env files are still not followed.

## Fix round 7 (seventh code review: 3 majors, a sweep)

- Swept every function in `scripts/lib/stack*.mjs` for the same three mistakes. No call spreads an array whose size the input sets (`push(...)` and `Math.max(...)` are loops now). No `some`, `find`, `includes` or `indexOf` runs inside a loop over input items on a list that grows: package names, evidence, seen keys, env keys and entries by name use a Set or Map; pom lines come from a binary search over newline offsets and the pom no longer compares a megabyte string once per dependency; Gemfile groups are counted, not searched; owners of a source file are looked up by folder. Env keys are de-duplicated per file, pending packages per manifest.
- The output is capped: 40 rows per list, 12 evidence per row, with "and N more" lines (everything stays in `stack.json`).
- An internal failure is reported as "stack scan failed: an unexpected internal error" (or "too large or too deeply nested" for a RangeError); only the project folder itself being unreadable says "cannot read the project folder".
- One table-driven test builds 21 hostile inputs near 1 MB (package.json, pyproject, go.mod, pom, Gradle, composer, Gemfile twice, env twice, compose twice, k8s, Helm, OpenAPI, AsyncAPI, requirements three ways, Python and JS source). Each run must finish in under 5 seconds with under 200 lines of output; the slowest (the include flood) took 1 to 2 seconds. After round 7: full suite 598 of 598 (3 runs), tests/stack.test.mjs 89 of 89 (5 runs), measure() against origin/main 2,848 lines in 33 files (98 over the 2,750 budget).
- The env-file check is case-insensitive (`-r .ENV`).
- Changed expected values in `tests/stack.test.mjs`: the choke-point test expects the new `find` line.

## Fix round 8 (eighth code review: regex backtracking)

- Cap: a line over 4,096 characters is blanked before any line-based reader (requirements, pyproject, go.mod, Gradle, Gemfile, env, YAML, Python and JS source, includes) sees it, with one note per file, "lines over 4,096 characters not read". The JSON readers (package.json, composer.json) and the pom scanner are exempt.
- Regexes audited in `scripts/lib/stack*.mjs`; changed, and why:
  - `PIP_NAME` (adjacent `\s*` around an optional group) became the hand scan `pipName`.
  - pyproject table head `^\[+\s*([^\]]+?)\s*\]+$` (lazy group between two `\s*`) became `tableHead`.
  - pyproject quoted-string regex (an unterminated quote rescanned from every later quote) became `quotedStrings`, one pass.
  - Gemfile `group` regex (`\s*\(?\s*(.*?)\s*\)?\s*do`) and `gem` regex (`\s*\(?\s*`) became `groupNames` and `gemLine`, string scans.
  - pom: all of the `[\s\S]*?` regexes, the tag-count check and the line counting became one tag scanner with a stack of element names (comments skipped with a forward `indexOf`); closers before openers and unclosed elements are errors.
  - JS import pattern `import\s*\(?\s*` became `import\s*(?:\(\s*)?`.
  - Python `from` regex `[A-Za-z_]\w*[\w.]*` (two overlapping runs) became `[A-Za-z_]\w*(?:\.[\w.]*)?`.
  - `canon` trimmed dashes with `^-+|-+$`; it splits and joins now.
  - The whole-file `/m` tests for `openapi:`, `services:`, `apiVersion:` and `kind:` used `\s*`, which crosses newlines; they use `[ \t]*`.
  - Checked and left: the env, requirements `-r`, `-c`, `-e`, URL and egg regexes, go.mod regexes, the Gradle bounded slices (300 characters), the YAML key and comment regexes, `SUFFIX`, `ENV_KEY`, `IS_TEST`, the file-name patterns. Each has one quantifier per run, or is anchored, or runs on a bounded string.
- Tests: the hostile table now has three families (a run of spaces in a construct, a run of identifier characters, closers before openers) for requirements, pyproject, go.mod, Gradle, Gemfile, env, Python, JS and compose, each as one 990,000-character line and as 240 lines of 3,900 characters, plus seven pom shapes in two layouts. A 4,096-character line is read, a 4,097 one is not. The pom scanner has its own test. The test that was named for the "stack scan failed" branch is renamed to what it tests (a missing folder); the branch itself has no injection point and I did not add a hook to production code for it.
- Changed expected values in `tests/stack.test.mjs`: the million-braces test now allows 22 notes in `stack.json` (the Gradle line-length note joined them).

- After round 8: full suite 601 of 601 (3 runs), tests/stack.test.mjs 92 of 92 (5 runs), slowest hostile case 0.15 s (the 4,000-character-line Python import shape); measure() against 8289d4b: 3,061 lines in 33 files, 161 over the 2,900 budget.

## Fix round 9 (ninth code review: one major)

- `pythonImports` is one pass: an opened `from X import (` consumes lines up to the `)` or 200 lines and the scan continues after them, so no line is read twice; names inside the parentheses are not collected (only X matters); imported names are kept in a Map, so repeats add nothing. The three reviewer inputs are rows in the hostile table, and the `imports` shape uses `;` and `,`.
- Minors: a pom leaf skips comments and reads CDATA; a PEP 508 name followed by a space and `(` gives the name; the million-braces Gradle test is now 260 lines of `){` under 4,096 characters so it reaches the Gradle reader.
- After round 9: full suite 603 of 603 (3 runs), tests/stack.test.mjs 94 of 94 (5 runs), slowest case under 1 s; measure() against 8289d4b: {"lines":3087,"files":33}.

## Differences from the scope

- The scope named 4, 3 and 2 planted dependencies. By the coordinator's decision the fixtures hold 6, 8 and 7 (21): AsyncAPI channels count as entries, and I added Elasticsearch and an own service (node-orders), Redis, an own service and the OpenAI SDK (py-billing), Postgres, Redis, NATS and SendGrid (next-chat). tasks.md says so.
- Each fixture stores its env file as `env.fixture` (the `.env*` names are denied to the agent). The test writes `.env`, `.env.production` or `.env.local` into a temp copy. The scanner never reads `env.fixture` (tested). Three `.env*` files I made before knowing of the rule remain, untracked and gitignored, for the owner to delete: `tests/fixtures/stacks/.env`, `.env.production` and `node-orders/.env`.
- `stack` is in `NO_SKILL` in `scripts/lib/install.mjs`, so no Codex skill is generated and `tests/install.test.mjs` stays unedited. Codex users run `phaseproof stack`; the generated kickoff skill says that in place of `/phaseproof:stack`.
- A spec that matches no dependency (it may describe the project's own API) is listed apart, not as a dependency. A JSON spec is "could not read". `doctor` checks the files the map was built from, so a compose file added after the scan is not noticed until the next `stack`.
- The explorer, in the headless run, grepped the copy and printed one line of `env.fixture` inside its own session (it did not repeat it). The skill now tells it not to open any file holding secrets. A real project has no `env.fixture`.

## Notes for later phases

- Phase 07 reads `.phaseproof/stack.json`: `entries[]` with kind, name, folder, strength, evidence, `service` (compose or Kubernetes name, image, ports), `operations` for specs and `contract` for outside APIs; also `built[]` (compose services built from the repo, with `app` true for the project itself).
- The env key that points at an API is in each entry's evidence with type `env` and `note` set to the key name.
- Known packages live in `scripts/lib/stack-packages.json`.
