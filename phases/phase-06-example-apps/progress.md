# Phase 06 progress

**Status:** built on `feat/example-apps`, not pushed · verified 2026-12-13

## Definition of done

- [x] `docker compose up -d --wait` in `examples/orders`: replica set, broker, Redis, stub, app; POST 201, GET "paid", one `order.placed` message; stub fail switch gives 202 "held for retry"
- [x] Chat: a message from one client reaches a second in well under 2 s
- [x] `node tests/e2e/prepare-example.mjs orders` prints a temp git repo with phaseproof on and one approved phase

## Verification transcript

Docker on this Mac hangs on `docker pull` and `docker manifest inspect` because the `desktop` credential helper stalls. Every Docker run used `DOCKER_CONFIG=/tmp/pp-dockercfg` (an empty config plus a link to the compose plugin); `~/.docker` was not touched. Compose project names `pp-orders-b1` and `pp-chat-b1`, both taken down with `down -v` (0 containers, volumes and networks left).

```
images (arm64 and amd64 confirmed from the registry API): mongo:7.0.25, redis:7.4.12-alpine, redpandadata/redpanda:v24.3.18, node:22.23.4-alpine
docker compose pull (orders, only redis cached): 1:08.8
docker compose -p pp-orders-b1 up -d --wait   (images pulled, app built): 45 s, exit 0; mongo-init Exited (0), log "primary elected"
POST /orders (3 lines at 3.335, key a1):  HTTP/1.1 201 Created ... "totalCents":1001,"status":"paid"
GET /orders/<id>:                         "status":"paid"
POST again, same key:                     HTTP/1.1 200 OK, same id, one charge
rpk topic consume order.placed -n 1 (inside redpanda): 0 c5d05452-... {"orderId":"c5d05452-...","totalCents":1001,...}; high watermark 1
stub fail on (POST :14010/admin/fail?on=1), new order: HTTP/1.1 202 Accepted ... "status":"held for retry" ... "reason":"payments answered 503"
stub fail off: same order read "held for retry" for 4 s, "paid" at t+5 s (retry delay 5 s)
broker stopped, order placed: 201 paid; broker started: high watermark went 2 -> 3 within 4 s, third message is that order's id
memory (docker stats): app 46 MiB, mongo 87-102 MiB each, redpanda 69 MiB, redis 4 MiB
chat: docker compose -p pp-chat-b1 up -d --wait: 11 s; /, /style.css 200, /package.json 404
node check/two-clients.mjs ws://localhost:13100/ws: message reached the second client in 49 ms
```

Unit tests and the rest (Node 22.23.4):

```
node --test examples/orders/test/orders.test.mjs examples/chat/test/chat.test.mjs (3 runs): 29 tests (21 + 8), 29 pass each, nothing installed in examples/chat
node --test tests/*.test.mjs (3 runs): 615 pass, 0 fail each (604 before this phase, +10 prepare-example, +1 run)
npm test on Node 20.19.0 and Node 22.23.4: 615 of 615 on both
git apply --check orders planted/rounding.patch and chat planted/moved-button.patch, in a prepared copy: ok
rounding patch applied: test/orders.test.mjs 21 tests, 20 pass, 1 fail ("the total of 3 lines at 3.335 rounds the sum once: 10.01")

node tests/e2e/prepare-example.mjs orders --patch planted/rounding.patch
  /private/var/folders/.../phaseproof-example-rhYzBb
  git log --oneline:  24524a2 planted: rounding.patch / fc0221b example: orders
  phaseproof status:  phase 01 (phase-01-demo), docs review pass, approved yes, gate open, locked tests test/orders.test.mjs
  approvals/phase-01.json base = head = fc0221b (the first commit)
```

Fresh clone of `feat/example-apps` into a temp folder, nothing installed, no `node_modules` anywhere:

```
node --test examples/orders/test/orders.test.mjs examples/chat/test/chat.test.mjs: 29 tests, 29 pass
npm test on Node 22.23.4: 615 of 615; on Node 20.19.0: 615 of 615
node tests/e2e/prepare-example.mjs orders --patch planted/rounding.patch: ok
```

Tasks section 6, "orders answering in under 5 minutes, images not yet pulled": node image pull 19 s, compose pull 1:09 (redis was cached), `up -d --wait` with the build 45 s, so about 2 minutes 15 s. Met.

The Docker workaround (`DOCKER_CONFIG`) is a fault of this machine, not of the repo: the README commands as written would hang here on the credential helper. The temp config and scratch files were removed afterwards.

After a review of the first commit, the `every()` test waits up to 5 s for the second run instead of a fixed 400 ms window; 29 of 29 three times, and the rounding patch still fails exactly the one total test.

## Notes

- Bare `node --test` ran 659 tests before the change; 604 of them are `tests/*.test.mjs` and 55 are the local-only `_launch/reel` tests (excluded from git on this machine, absent on CI). The root `test` script is now `node tests/run.mjs`, which names the top-level `tests/*.test.mjs` files, so it behaves the same on Node 20 and 22 and in sh, cmd and pwsh.
- CI was not run (nothing is pushed). The Node 20 and 22 check was local.
- `--proof` writes `**Proof:** required` into the prepared scope; no phaseproof code reads that line yet.
- Orders retries wait 5 s between attempts. A retry first asks the payments API whether the earlier attempt charged, so a timeout that went through is not charged twice.
- Not unit tested, checked on Docker only: `mongo-store.mjs`, the Kafka publisher, the Express wiring, the stub and the chat server's file serving (all need npm packages).

## Fix round 1 (code review: 2 majors, 4 minors)

- Major 1: the key's Redis value is now `{id, hash}`; the order id is fixed at the claim, `insert` is idempotent on `_id`, a repeat of a key with no order yet runs insert and charge again with the same id, and `retryHeld` also takes `pending` orders older than 10 s, asks payments by order id (charged becomes paid, else held for retry). `markPaid` is one transaction and skips an already paid order. Unit tests (orders file now 26 tests) cover: insert throws after the claim, charge ok with markPaid and the status write both failing, markPaid atomic with the outbox, a stale pending order with no charge. Docker (`pp-orders-b2`): stop mongo2 and mongo3, POST key `rv9` gave 503 after 9 s; after starting them, POST `rv9` again gave `HTTP/1.1 200 OK ... "status":"paid"`, not a pending answer.
- Major 2: mongo-init waits for `db.hello().primary`. Docker: stop mongo1, mongo2 became primary, start mongo1, `up -d --wait` exit 0 in 1.9 s; mongo-init log `primary: mongo2:27017`, exit code 0.
- Minors: README says at-least-once and the demo order is three lines at 3.335; malformed JSON gives 400 (checked live); same key with another body gives 409 (live); redis, node, mongo and redpanda images confirmed amd64 and arm64 from the registry API earlier (above).
- Tests: examples 34 of 34 and `npm test` 615 of 615, three runs each; rounding patch still fails exactly 1 test. `measure()` 2,256 lines in 35 files; without lockfiles (799) 1,457 lines in 33 files. Temp Docker config and project removed (`down -v`, 0 containers left).

## Second review: PASS, and two minors fixed after it

- A failed charge's status write no longer applies to an order that is already paid (the Mongo filter is `status: { $ne: "paid" }`), so the loop paying an order while the first request's charge fails cannot turn it back to "held for retry" and queue a second message. Test: the race, which fails when the guard is taken out of the fake.
- The body hash reads keys in sorted order, so the same body with its keys in another order is the same order, not a 409.
- Examples 36 of 36, `npm test` 615 of 615, both patches pass `git apply --check`, and the rounding patch still fails exactly 1 test.

## CI on PR #40

- Windows with Node 20 failed one phase 05 test: the hostile "include flood" (about 83,000 `-r` lines naming missing files) took 6.0 s against the 5 s limit, because each include is a file-system call and those are slow on the Windows runner. Real requirements files have a handful of includes, so the scanner now follows at most 50 per file and notes the rest ("more than 50 includes, the rest not followed"). README and the phase 05 table say so, and a new test checks the note and that include 51 is not read. The flood now takes milliseconds; the slowest hostile case locally is about 1 s. This change goes in the 0.15.0 changelog with phase 07.
