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
- 4: an env key alone is never an entry; it confirms an existing one or goes to `candidates` (shown under "Not sure about"). An outside API with no spec, SDK or compose service (tax, giphy) is still found because a line of code that makes an HTTP call uses its key: that call line counts as evidence. Framework prefixes are stripped.
- 5: `import a, redis`, parenthesised from-imports and Rails `Bundler.require` count; Gemfile test and development groups do not.
- 6: the skill forbids opening any env file in every step.
- 7 to 11: multi-line quoted env values, duplicate and complex YAML keys, doctor's damaged, deleted and other-host wording, one file read at a time (`stats.peakHeld` is 1 over 20,001 files), and "skipped a link".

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
