import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCents, orderTotalCents } from '../src/total.mjs';
import { ChargeError, paymentsClient } from '../src/payments.mjs';
import { drainOutbox, every, getOrder, placeOrder, retryHeld, STATUS } from '../src/orders.mjs';

// The committed code rounds the sum of the order once. planted/rounding.patch rounds each line first
// and the "rounds the sum" test below is the one that fails with it applied.

function memory() {
  const orders = new Map();
  const outbox = [];
  const keys = new Map();
  const faults = { insert: 0, update: 0, markPaid: 0 };
  return {
    faults,
    keys,
    orders,
    outbox,
    store: {
      insert: async (o) => {
        if (faults.insert-- > 0) throw new Error('mongo down');
        if (orders.has(o.id)) return false;
        orders.set(o.id, { ...o });
        return true;
      },
      get: async (id) => (orders.has(id) ? { ...orders.get(id) } : null),
      update: async (id, patch) => {
        if (faults.update-- > 0) throw new Error('mongo down');
        if (orders.get(id).status === STATUS.paid) return { ...orders.get(id) };
        return { ...Object.assign(orders.get(id), patch) };
      },
      due: async (now, staleBefore) =>
        [...orders.values()].filter((o) => (o.status === STATUS.held && o.nextAttemptAt <= now) || (o.status === STATUS.pending && o.createdAt <= staleBefore)).map((o) => ({ ...o })),
      // one transaction: both writes or neither
      markPaid: async (id, message) => {
        if (faults.markPaid-- > 0) throw new Error('transaction aborted');
        if (orders.get(id).status === STATUS.paid) return { ...orders.get(id) };
        outbox.push({ id: `m${outbox.length}`, message, sent: false });
        return { ...Object.assign(orders.get(id), { status: STATUS.paid }) };
      },
      pendingOutbox: async () => outbox.filter((m) => !m.sent),
      markSent: async (id) => void (outbox.find((m) => m.id === id).sent = true),
    },
    idem: { claim: async (key, record) => (keys.has(key) ? keys.get(key) : (keys.set(key, record), record)) },
  };
}

function world({ charges = [] } = {}) {
  const m = memory();
  const log = { charged: [], found: 0, sent: [] };
  const made = new Map();
  const script = [...charges];
  const clock = { t: 1000 };
  const broker = { down: false };
  const deps = {
    ...m,
    now: () => clock.t,
    payments: {
      charge: async ({ orderId, amountCents }) => {
        log.charged.push({ orderId, amountCents });
        if ((script.shift() ?? 'ok') === 'fail') throw new ChargeError('payments answered 503');
        made.set(orderId, { id: `ch_${orderId}`, status: 'succeeded' });
        return made.get(orderId);
      },
      find: async (orderId) => (log.found++, made.get(orderId) ?? null),
    },
    publisher: {
      send: async (topic, message) => {
        if (broker.down) throw new Error('broker down');
        log.sent.push({ topic, message });
      },
    },
  };
  return { ...m, deps, log, clock, broker };
}

const ITEMS = [{ sku: 'a', qty: 2, price: 5 }];

test('the total of 3 lines at 3.335 rounds the sum once: 10.01', () => {
  const lines = [3.335, 3.335, 3.335].map((price) => ({ sku: 'x', qty: 1, price }));
  assert.equal(orderTotalCents(lines), 1001);
  assert.equal(formatCents(1001), '10.01');
});

test('the total works in cents, so quantity and price multiply exactly', () => {
  assert.equal(orderTotalCents([{ sku: 'a', qty: 3, price: 0.1 }, { sku: 'b', qty: 1, price: 0.2 }]), 50);
  assert.equal(orderTotalCents([{ sku: 'a', qty: 7, price: 19.99 }]), 13993);
});

test('the total refuses an empty order, a bad quantity and a price with sub-thousandth digits', () => {
  assert.throws(() => orderTotalCents([]), /at least one item/);
  assert.throws(() => orderTotalCents(undefined), /at least one item/);
  assert.throws(() => orderTotalCents([{ qty: 0, price: 1 }]), /bad quantity/);
  assert.throws(() => orderTotalCents([{ qty: 1.5, price: 1 }]), /bad quantity/);
  assert.throws(() => orderTotalCents([{ qty: 1, price: -1 }]), /bad price/);
  assert.throws(() => orderTotalCents([{ qty: 1, price: 1.0004 }]), /bad price/);
  assert.throws(() => orderTotalCents([{ qty: 1, price: 'abc' }]), /bad price/);
});

test('formatCents pads the cents', () => {
  assert.equal(formatCents(5), '0.05');
  assert.equal(formatCents(1000), '10.00');
});

test('a paid order returns 201, charges once and queues one order.placed message', async () => {
  const w = world();
  const r = await placeOrder(w.deps, { key: 'k1', items: ITEMS, customer: 'amy' });
  assert.equal(r.status, 201);
  assert.equal(r.body.status, STATUS.paid);
  assert.equal(r.body.totalCents, 1000);
  assert.equal(w.log.charged.length, 1);
  assert.deepEqual(w.log.charged[0], { orderId: r.body.id, amountCents: 1000 });
  assert.equal(w.outbox.length, 1);
  assert.equal(w.outbox[0].message.orderId, r.body.id);
  assert.equal((await getOrder(w.deps, r.body.id)).body.status, STATUS.paid);
});

test('a bad order is a 400 and nothing is stored or charged', async () => {
  const w = world();
  const r = await placeOrder(w.deps, { key: 'k', items: [] });
  assert.equal(r.status, 400);
  assert.equal(w.orders.size, 0);
  assert.equal(w.log.charged.length, 0);
});

test('a repeated key returns the first order and charges nothing more', async () => {
  const w = world();
  const first = await placeOrder(w.deps, { key: 'same', items: ITEMS });
  const again = await placeOrder(w.deps, { key: 'same', items: ITEMS });
  assert.equal(again.status, 200);
  assert.equal(again.body.id, first.body.id);
  assert.equal(again.body.totalCents, 1000);
  assert.equal(w.log.charged.length, 1);
  assert.equal(w.outbox.length, 1);
  assert.equal(w.orders.size, 1);
});

test('a key reused with a different body is a 409 and changes nothing', async () => {
  const w = world();
  await placeOrder(w.deps, { key: 'same', items: ITEMS });
  const r = await placeOrder(w.deps, { key: 'same', items: [{ sku: 'z', qty: 9, price: 9 }] });
  assert.equal(r.status, 409);
  assert.match(r.body.error, /already used for a different order/);
  assert.equal(w.orders.size, 1);
  assert.equal(w.log.charged.length, 1);
});

test('two requests with the same key at once charge once', async () => {
  const w = world();
  const [a, b] = await Promise.all([placeOrder(w.deps, { key: 'race', items: ITEMS }), placeOrder(w.deps, { key: 'race', items: ITEMS })]);
  assert.equal(w.log.charged.length, 1);
  assert.equal(w.orders.size, 1);
  assert.equal(new Set([a.body.id, b.body.id]).size, 1);
});

test('crash after the key is claimed and before the insert: the same key runs the order again with the same id', async () => {
  const w = world();
  w.faults.insert = 1;
  await assert.rejects(placeOrder(w.deps, { key: 'k', items: ITEMS }), /mongo down/);
  assert.equal(w.orders.size, 0);
  const claimed = w.keys.get('k').id;
  const r = await placeOrder(w.deps, { key: 'k', items: ITEMS });
  assert.equal(r.status, 201);
  assert.equal(r.body.id, claimed);
  assert.equal(w.log.charged.length, 1);
});

test('a charge that succeeds and then a markPaid and a status write that both fail leaves a pending order that the loop pays, once', async () => {
  const w = world();
  w.faults.markPaid = 1;
  w.faults.update = 1;
  await assert.rejects(placeOrder(w.deps, { key: 'k', items: ITEMS }), /mongo down/);
  const id = w.keys.get('k').id;
  assert.equal(w.orders.get(id).status, STATUS.pending);
  assert.equal(await retryHeld(w.deps), 0, 'too young to touch');
  const again = await placeOrder(w.deps, { key: 'k', items: ITEMS });
  assert.equal(again.status, 202, 'the same key reports the order as it is');
  w.clock.t += 11000;
  assert.equal(await retryHeld(w.deps), 1);
  assert.equal(w.orders.get(id).status, STATUS.paid);
  assert.equal(w.log.charged.length, 1, 'payments was asked, not charged again');
  assert.equal(w.outbox.length, 1);
});

test('paid and its outbox entry are one write: when it fails neither exists, and the retry makes both once', async () => {
  const w = world();
  w.faults.markPaid = 1;
  const r = await placeOrder(w.deps, { items: ITEMS });
  assert.equal(r.status, 202);
  assert.equal(w.outbox.length, 0);
  assert.equal(w.orders.get(r.body.id).status, STATUS.held);
  w.clock.t += 6000;
  await retryHeld(w.deps);
  assert.equal(w.orders.get(r.body.id).status, STATUS.paid);
  assert.equal(w.outbox.length, 1);
  assert.equal(w.log.charged.length, 1);
});

test('a stale pending order with no charge goes to held for retry and is then charged', async () => {
  const w = world();
  w.faults.insert = 0;
  await w.store.insert({ id: 'lost', items: ITEMS, totalCents: 1000, status: STATUS.pending, retries: 0, createdAt: 1000 });
  w.clock.t += 11000;
  await retryHeld(w.deps);
  assert.equal(w.orders.get('lost').status, STATUS.held);
  assert.equal(w.log.charged.length, 0);
  await retryHeld(w.deps);
  assert.equal(w.orders.get('lost').status, STATUS.paid);
  assert.equal(w.log.charged.length, 1);
});

test('orders without a key are separate orders', async () => {
  const w = world();
  await placeOrder(w.deps, { items: ITEMS });
  await placeOrder(w.deps, { items: ITEMS });
  assert.equal(w.orders.size, 2);
  assert.equal(w.log.charged.length, 2);
});

test('a failed charge is saved as held for retry, returns 202 and queues no message', async () => {
  const w = world({ charges: ['fail'] });
  const r = await placeOrder(w.deps, { key: 'k', items: ITEMS });
  assert.equal(r.status, 202);
  assert.equal(r.body.status, STATUS.held);
  assert.match(r.body.reason, /503/);
  assert.equal(w.outbox.length, 0);
  assert.equal((await getOrder(w.deps, r.body.id)).body.status, STATUS.held);
});

test('a held order moves to paid on the second attempt, with its message queued once', async () => {
  const w = world({ charges: ['fail', 'ok'] });
  const r = await placeOrder(w.deps, { key: 'k', items: ITEMS });
  assert.equal(await retryHeld(w.deps), 0, 'not due yet');
  w.clock.t += 6000;
  assert.equal(await retryHeld(w.deps), 1);
  assert.equal(w.orders.get(r.body.id).status, STATUS.paid);
  assert.equal(w.log.charged.length, 2);
  assert.equal(w.log.found, 1, 'a retry looks for an earlier charge first');
  w.clock.t += 6000;
  assert.equal(await retryHeld(w.deps), 0);
  assert.equal(w.outbox.length, 1);
});

test('a retry that finds the charge already made marks the order paid without charging again', async () => {
  const w = world({ charges: ['fail'] });
  const r = await placeOrder(w.deps, { items: ITEMS });
  w.deps.payments.find = async () => ({ id: 'ch_1', status: 'succeeded' });
  w.clock.t += 6000;
  await retryHeld(w.deps);
  assert.equal(w.orders.get(r.body.id).status, STATUS.paid);
  assert.equal(w.log.charged.length, 1);
});

test('after 3 failed retries the order is failed and is not tried again', async () => {
  const w = world({ charges: ['fail', 'fail', 'fail', 'fail', 'ok'] });
  const r = await placeOrder(w.deps, { items: ITEMS });
  for (let i = 1; i <= 3; i++) {
    assert.equal(w.orders.get(r.body.id).status, STATUS.held, `held before retry ${i}`);
    w.clock.t += 6000;
    await retryHeld(w.deps);
  }
  assert.equal(w.orders.get(r.body.id).status, STATUS.failed);
  assert.equal(w.orders.get(r.body.id).retries, 3);
  w.clock.t += 6000;
  assert.equal(await retryHeld(w.deps), 0);
  assert.equal(w.log.charged.length, 4);
});

test('the outbox keeps the message while the broker is down and sends it once the broker is back', async () => {
  const w = world();
  w.broker.down = true;
  const r = await placeOrder(w.deps, { items: ITEMS });
  assert.equal(r.status, 201, 'the order is accepted with the broker down');
  assert.equal(await drainOutbox(w.deps), 0);
  assert.equal(w.outbox[0].sent, false);
  w.broker.down = false;
  assert.equal(await drainOutbox(w.deps), 1);
  assert.equal(await drainOutbox(w.deps), 0);
  assert.deepEqual(w.log.sent.map((s) => [s.topic, s.message.orderId]), [['order.placed', r.body.id]]);
});

test('draining stops at the first failure so messages leave in order', async () => {
  const w = world();
  await placeOrder(w.deps, { items: ITEMS });
  await placeOrder(w.deps, { items: ITEMS });
  let calls = 0;
  w.deps.publisher.send = async () => {
    if (++calls === 2) throw new Error('down');
  };
  assert.equal(await drainOutbox(w.deps), 1);
  assert.deepEqual(w.outbox.map((m) => m.sent), [true, false]);
});

test('getOrder says 404 for an unknown id', async () => {
  assert.equal((await getOrder(world().deps, 'nope')).status, 404);
});

const reply = (status, body) => async () => new Response(JSON.stringify(body), { status });

test('the payments client posts the order id as the idempotency key and returns the charge', async () => {
  const seen = [];
  const client = paymentsClient({ baseUrl: 'http://p', fetch: async (url, init) => (seen.push({ url, init }), new Response(JSON.stringify({ id: 'ch_1', status: 'succeeded' }), { status: 201 })) });
  const charge = await client.charge({ orderId: 'o1', amountCents: 500 });
  assert.equal(charge.status, 'succeeded');
  assert.equal(seen[0].url, 'http://p/v1/charges');
  assert.equal(seen[0].init.headers['idempotency-key'], 'o1');
  assert.deepEqual(JSON.parse(seen[0].init.body), { order_id: 'o1', amount_cents: 500, currency: 'USD' });
});

test('the payments client turns a 503, a bad body and a network error into ChargeError', async () => {
  await assert.rejects(paymentsClient({ baseUrl: 'http://p', fetch: reply(503, { error: 'unavailable' }) }).charge({ orderId: 'o', amountCents: 1 }), ChargeError);
  await assert.rejects(paymentsClient({ baseUrl: 'http://p', fetch: reply(201, { status: 'declined' }) }).charge({ orderId: 'o', amountCents: 1 }), /declined/);
  await assert.rejects(paymentsClient({ baseUrl: 'http://p', fetch: async () => { throw new TypeError('connect ECONNREFUSED'); } }).charge({ orderId: 'o', amountCents: 1 }), /unreachable/);
});

test('the payments client gives up on a slow answer', async (t) => {
  const keepAlive = setInterval(() => {}, 1000);
  t.after(() => clearInterval(keepAlive));
  const slow = (_url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  const started = Date.now();
  await assert.rejects(paymentsClient({ baseUrl: 'http://p', fetch: slow, timeoutMs: 50 }).charge({ orderId: 'o', amountCents: 1 }), /timed out after 50 ms/);
  assert.ok(Date.now() - started < 5000);
});

test('find returns null on 404 and the charge on 200', async () => {
  assert.equal(await paymentsClient({ baseUrl: 'http://p', fetch: reply(404, {}) }).find('o'), null);
  assert.equal((await paymentsClient({ baseUrl: 'http://p', fetch: reply(200, { id: 'ch_o', status: 'succeeded' }) }).find('o')).id, 'ch_o');
  await assert.rejects(paymentsClient({ baseUrl: 'http://p', fetch: reply(500, {}) }).find('o'), ChargeError);
});

test('every() does not start a run while the last one is still going', async (t) => {
  let running = 0;
  let peak = 0;
  let runs = 0;
  const timer = every(async () => {
    runs++;
    peak = Math.max(peak, ++running);
    await new Promise((r) => setTimeout(r, 120));
    running--;
  }, 10);
  t.after(() => clearInterval(timer));
  const deadline = Date.now() + 5000;
  while (runs < 2 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
  assert.ok(runs >= 2, 'the loop ran again after the first run finished');
  assert.equal(peak, 1);
});

test('a failed charge never turns an order the loop already paid back into held, so it is queued once', async () => {
  const w = world();
  const charge = w.deps.payments.charge;
  w.deps.payments.charge = async (args) => {
    await w.deps.store.markPaid(args.orderId, { orderId: args.orderId });
    await charge(args);
    throw new ChargeError('payments answered 503');
  };
  const r = await placeOrder(w.deps, { key: 'race', items: ITEMS });
  assert.equal(r.body.status, STATUS.paid);
  assert.equal(w.orders.get(r.body.id).status, STATUS.paid);
  assert.equal(w.outbox.length, 1);
  w.clock.t += 60000;
  await retryHeld(w.deps);
  assert.equal(w.outbox.length, 1);
});

test('the same body with its keys in another order is the same order, not a 409', async () => {
  const w = world();
  const a = await placeOrder(w.deps, { key: 'k', items: [{ sku: 'a', qty: 2, price: 5 }], customer: { name: 'x', email: 'y' } });
  const b = await placeOrder(w.deps, { key: 'k', items: [{ price: 5, qty: 2, sku: 'a' }], customer: { email: 'y', name: 'x' } });
  assert.equal(b.body.id, a.body.id);
  assert.notEqual(b.status, 409);
});
