# Phase 06 - example apps

**Goal:** Two small, real systems live in the repo for the simulation phases to run against and for readers to try: an orders service with a database, a queue and an outside API, and a chat page with a realtime server.

**Done when:** In `examples/orders`, `docker compose up -d --wait` brings up the service, a three-member MongoDB replica set, a broker and Redis, and one `POST /orders` returns 201, stores the order, publishes one `order.placed` message and makes one charge call; with the payments stub set to fail, the same request returns 202 and the order reads "held for retry"; in `examples/chat`, a message sent by one connected client reaches a second within 2 seconds; and `node tests/e2e/prepare-example.mjs orders` prints the path of a temp copy that is a git repository with phaseproof turned on and one approved phase.

## Who this is for

The builders of phases 07 to 11, who need real behaviour to simulate, compare and break. And the reader of the 1.0 README, who wants to run something before pointing phaseproof at their own system.

## In scope

| Item | Notes |
|---|---|
| `examples/orders` | An Express service: `POST /orders`, `GET /orders/:id`, a health endpoint. Orders in MongoDB, an idempotency key in Redis, a charge through an outside payments API over HTTP with a 2 second timeout, an `order.placed` message to a Kafka-compatible broker |
| Behaviour on a bad day | When the payments API fails or times out, the order is saved as "held for retry" and retried in the background up to 3 times. Publishing is retried until the broker accepts it |
| Its compose file | A three-member MongoDB replica set started by a one-shot init container, one broker, Redis, and a tiny payments stub for running the app by hand |
| A contract | An OpenAPI file for the payments API, with example responses |
| `examples/chat` | A static page with a message list and a composer, and a small Node server that serves it and speaks WebSocket. One compose file |
| Planted changes | `examples/orders/planted/rounding.patch` changes how the order total is rounded. `examples/chat/planted/moved-button.patch` moves the send button a visible distance. Neither is applied by default |
| Unit tests | In each example, run with `node --test` from inside it |
| `tests/e2e/prepare-example.mjs` | Copies an example to a temp folder, makes it a git repository with one commit, turns phaseproof on, writes a one-screen phase, and approves it as the owner would. Options to apply a planted patch as a second commit, and to add `**Proof:** required` once phase 08 exists. Every later Check that says "a prepared copy" means this |
| The root test command | Changed so it runs phaseproof's own tests and none of the examples', in a form that behaves the same on Node 20 and Node 22 |

## Out of scope

- Any `sim/` folder. Phase 07 writes the first one, for `examples/orders`.
- Production quality. These are demos: no auth, no migrations, one file per concern.
- A Python or Java example. The scan fixtures of phase 05 cover other languages for the stack map; the runnable examples are Node, like the plugin.

**Removes tests:** none

**Locked tests:** examples/orders/test/orders.test.mjs, examples/chat/test/chat.test.mjs

**Gate runs:** node --test examples/orders/test/orders.test.mjs examples/chat/test/chat.test.mjs

**Budget:** 1,800 lines, 45 files, not counting the two examples' lockfiles (code and tests together, as phaseproof counts them; re-set when the phase started, because tests have run about twice the code in phases 01 to 05; `measure()` counts the lockfiles too, so they are reported separately)

## Decisions

- The examples are separate from the scan fixtures in `tests/fixtures/stacks/`. The fixtures are frozen inputs with a locked count of planted dependencies; the examples will grow a `sim/` folder, scenarios and patches over the next five phases.
- The examples may use npm packages (an HTTP framework, database and broker clients). The no-dependency rule is for phaseproof's own code. Each example has its own `package.json` and lockfile, and nothing in `scripts/` imports from them.
- The examples do not carry their own `.phaseproof/` folder in the repo. A project inside a project would confuse the root-finding rule from 0.7.1. The prepare script makes a standalone copy whenever a check needs phaseproof state, a base commit or an approval.
- The orders app really holds and retries, and really loses nothing on a broker restart, because phase 09's failure scenarios assert exactly that. An example that only pretends would make those scenarios pass for no reason.
- This phase ships no release. It changes nothing a user of the plugin sees, and it is merged on its own so the simulation phases start from a reviewed app.
