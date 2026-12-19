# Examples

Two small systems to run phaseproof against. They are demos: no login, no migrations, one file per concern. They are not part of the plugin, and nothing in `scripts/` imports them.

## orders

An Express service that takes orders. Orders go in MongoDB (a three-member replica set), a repeated `Idempotency-Key` is remembered in Redis, the charge is a call to an outside payments API with a 2 second timeout, and each paid order sends an `order.placed` message to a Kafka-compatible broker (Redpanda).

On a bad day it does what a real one has to. When the charge fails or times out, the order is saved as "held for retry", the request gets a 202, and a background loop retries up to 3 times before marking it "failed". The `order.placed` message is written to an outbox collection in the same transaction that marks the order paid, and sent until the broker accepts it. That is at-least-once: a crash can make a message go out twice, and it is never lost. With a slow vendor the example can charge twice: the retry cannot see a charge the vendor finished after the app gave up. A real app needs an idempotency key on the charge. A repeated `Idempotency-Key` with the same body returns the first order; with a different body it is a 409.

```
cd examples/orders
docker compose up -d --wait
curl -s -XPOST localhost:3000/orders -H 'content-type: application/json' -H 'idempotency-key: a1' -d '{"items":[{"sku":"pen","qty":1,"price":3.335},{"sku":"pen","qty":1,"price":3.335},{"sku":"pen","qty":1,"price":3.335}]}'
```

The first run pulls the images and builds the app, a few minutes on a slow network. `GET /orders/<id>` shows the order. To make the payments stub fail, run `curl -XPOST 'localhost:4010/admin/fail?on=1'` (`on=0` turns it off), or start with `STUB_FAIL=1`. The stub answers from the examples in `openapi/payments.yaml`. `docker compose down -v` removes everything. Set `ORDERS_PORT` or `PAYMENTS_PORT` if 3000 or 4010 is taken.

## chat

A static page and a small Node server that serves it and relays messages over WebSocket to everyone connected, keeping the last 50.

```
cd examples/chat
docker compose up -d --wait
open http://localhost:3100
```

`node check/two-clients.mjs` (Node 22) opens two clients and fails unless a message from one reaches the other within 2 seconds.

## Tests, and planted changes

From the repository root, `node --test examples/orders/test/orders.test.mjs examples/chat/test/chat.test.mjs` needs nothing installed. The root `npm test` runs phaseproof's own tests and none of these.

Each example has a patch in `planted/` that is not applied: `orders/planted/rounding.patch` rounds each line before summing (three lines at 3.335 give 10.02, not 10.01, the order in the command above) and `chat/planted/moved-button.patch` moves the send button below the field. The orders test about the total fails with the patch on, and that is the point.

`node tests/e2e/prepare-example.mjs orders --patch planted/rounding.patch` copies an example to a temp folder as a git repository with phaseproof on and one phase approved, then applies the patch as a second commit. It prints the path; `--clean <path>` removes it. It is test tooling and refuses any folder outside the system temp directory.
