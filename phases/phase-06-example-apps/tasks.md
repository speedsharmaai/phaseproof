# Phase 06 tasks

## 1 · The orders service

- [x] `examples/orders/src/`: the three endpoints; the order total worked out in one small function; the payments client with a 2 second timeout; the publisher
- [x] Idempotency: a repeated `POST /orders` with the same key returns the first order and charges nothing
- [x] Hold and retry: a failed or timed-out charge stores the order as "held for retry" and returns 202; a background loop retries up to 3 times, then marks it "failed"
- [x] Publish with retry: `order.placed` is kept in an outbox collection until the broker accepts it
- [x] `examples/orders/test/orders.test.mjs`: the total, the idempotency rule, the hold-and-retry rule and the outbox, with the database and broker faked in memory

**Check:** `node --test examples/orders/test/orders.test.mjs` passes at least 12 tests, including: a total of 3 items at 3.335 each, a repeated key charging once, and an order moving from "held for retry" to "paid" on the second attempt.

## 2 · Its infrastructure

- [x] `examples/orders/docker-compose.yml`: three MongoDB members that find each other by name, a one-shot container that initiates the replica set and waits for a primary, one broker, Redis, the app, and a payments stub
- [x] Health checks on every service, so `--wait` means ready
- [x] `examples/orders/openapi/payments.yaml`: the two calls the app makes, with example responses for success and failure
- [x] The stub answers from the examples in that file, and has a switch to fail
- [x] Images pinned by version, each with an arm64 and an amd64 build

**Check:** On a machine with Docker, in `examples/orders`: `docker compose up -d --wait` exits 0 within 3 minutes with images already pulled; `POST /orders` returns 201; `GET /orders/:id` shows "paid"; one message is on the `order.placed` topic; with the stub's fail switch on, a new order returns 202 and reads "held for retry". `docker compose down -v` leaves nothing.

## 3 · The chat page

- [x] `examples/chat/public/`: one HTML page, one stylesheet, one script. A message list, a text field, a send button. System fonts only, nothing loaded from another site
- [x] `examples/chat/src/server.mjs`: serves the page and relays messages over WebSocket to every connected client; keeps the last 50 in memory
- [x] `examples/chat/test/chat.test.mjs`: the relay and the 50-message limit
- [x] `examples/chat/docker-compose.yml`: the one service, with a health check

**Check:** `node --test examples/chat/test/chat.test.mjs` passes. On a machine with Docker, with the app up, a small script that opens two WebSocket clients sees a message sent by one arrive at the other within 2 seconds.

## 4 · Planted changes

- [x] `examples/orders/planted/rounding.patch`: round each line before summing instead of rounding the sum, so 3 items at 3.335 give 10.02 instead of 10.01
- [x] `examples/chat/planted/moved-button.patch`: move the send button from the right of the field to below it
- [x] Each applies cleanly to the committed example, and each example's unit tests say which side of the patch they describe

**Check:** For each patch: `git apply --check` passes against a clean checkout; with the rounding patch applied, exactly 1 test in `orders.test.mjs` fails, the one about the total.

## 5 · Prepared copies

- [x] `tests/e2e/prepare-example.mjs <name> [--patch <file>] [--proof]`: copy the example to a temp folder, `git init`, commit, run `init` with the example's test command as the check, write `phases/phase-01-demo/scope.md` and `tasks.md`, save a passing docs review, and approve by calling the script's `approve` the way the owner's skill does
- [x] With `--patch`, apply it and commit after the approval, so the approval's base is the code before the patch
- [x] It prints the temp path and removes nothing; `--clean <path>` removes one
- [x] `.github/workflows/ci.yml` runs the root `test` script instead of a bare `node --test`, so CI and a developer run the same set
- [x] `package.json`: the `test` script names phaseproof's own test files. Node 20 and Node 22 treat a folder argument and a pattern differently, so the form is chosen by running it on both in CI

**Check:** `node tests/e2e/prepare-example.mjs orders --patch planted/rounding.patch` prints a path where `git log --oneline` shows 2 commits, `phaseproof status` shows phase 01 approved, and the approval's base is the first commit. The root `test` script runs every test phaseproof had before this phase plus this phase's, and none from `examples/`, on Node 20 and Node 22.

## 6 · Readme for the examples

- [x] `examples/README.md`: what each example is, how to start it by hand in three commands, and that they are demos
- [x] A line in the root README's layout pointing at `examples/`

**Check:** A person following `examples/README.md` on a machine with Docker has the orders app answering in under 5 minutes, images not yet pulled.

## Traps in this phase

- A MongoDB replica set initiated with `localhost` addresses works on one machine and nowhere else. Members use their service names, and the app's connection string names all three.
- An init container that exits before a primary is elected makes the app crash on its first write. It waits for a primary, then exits 0.
- "Published one message" is only true if the outbox drains. Test the case where the broker is down at the moment the order is placed.
- The rounding example has to differ at a visible amount. Pick prices where the two rules give different cents, and pin them in the test.
- The examples' `node_modules` must never be committed, and the root `.gitignore` covers them.
- The prepare script approves a phase. It calls the script by its path, as the test suite already does; it is test tooling for throwaway copies and must refuse to run on a folder that is not under the system temp directory.
