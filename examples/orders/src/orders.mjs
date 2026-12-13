import { createHash, randomUUID } from 'node:crypto';
import { orderTotalCents } from './total.mjs';

export const STATUS = { pending: 'pending', paid: 'paid', held: 'held for retry', failed: 'failed' };
export const MAX_RETRIES = 3;
export const RETRY_DELAY_MS = 5000;
export const TOPIC = 'order.placed';

const placedMessage = (order) => ({ orderId: order.id, totalCents: order.totalCents, items: order.items, customer: order.customer });

export const STALE_PENDING_MS = 10000;
const stable = (v) => {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
};
const bodyHash = (items, customer) => createHash('sha256').update(stable({ items, customer: customer ?? null })).digest('hex');

// deps: store (orders + outbox, one transaction for "paid and queued"), idem, payments, now.
// Every step can crash. The order id is fixed when the key is claimed, the insert is idempotent on it,
// and an order left "pending" is picked up later by retryHeld, which asks payments before doing anything.
async function settle({ store, payments, now }, order, { lookFirst = order.status === STATUS.held } = {}) {
  try {
    const earlier = lookFirst ? await payments.find(order.id) : null;
    if (!earlier && order.status === STATUS.pending && lookFirst) {
      return await store.update(order.id, { status: STATUS.held, reason: 'recovered, no charge found', nextAttemptAt: now() });
    }
    const charge = earlier ?? (await payments.charge({ orderId: order.id, amountCents: order.totalCents }));
    if (charge.status !== 'succeeded') throw new Error(`charge ${charge.status}`);
    return await store.markPaid(order.id, placedMessage(order));
  } catch (e) {
    const failedRetries = order.retries + (order.status === STATUS.held ? 1 : 0);
    const status = failedRetries >= MAX_RETRIES ? STATUS.failed : STATUS.held;
    return store.update(order.id, { status, retries: failedRetries, reason: e.message, nextAttemptAt: now() + RETRY_DELAY_MS });
  }
}

const answer = (order) => ({ status: order.status === STATUS.paid ? 200 : 202, body: order });

export async function placeOrder(deps, { key, items, customer }) {
  let totalCents;
  try {
    totalCents = orderTotalCents(items);
  } catch (e) {
    return { status: 400, body: { error: e.message } };
  }
  const hash = bodyHash(items, customer);
  const mine = { id: randomUUID(), hash };
  const claim = key ? await deps.idem.claim(key, mine) : mine;
  if (claim.hash !== hash) return { status: 409, body: { error: 'idempotency key already used for a different order' } };
  const existing = await deps.store.get(claim.id);
  if (existing) return answer(existing);
  const order = { id: claim.id, items, customer: customer ?? null, totalCents, status: STATUS.pending, retries: 0, createdAt: deps.now() };
  if (!(await deps.store.insert(order))) return answer((await deps.store.get(claim.id)) ?? order);
  const settled = await settle(deps, order, { lookFirst: false });
  return { status: settled.status === STATUS.paid ? 201 : 202, body: settled };
}

export async function getOrder({ store }, id) {
  const order = await store.get(id);
  return order ? { status: 200, body: order } : { status: 404, body: { error: 'no such order' } };
}

export async function retryHeld(deps) {
  const due = await deps.store.due(deps.now(), deps.now() - STALE_PENDING_MS);
  for (const order of due) await settle(deps, order, { lookFirst: true });
  return due.length;
}

// Sends queued messages oldest first and stops at the first failure, so order is kept.
export async function drainOutbox({ store, publisher }) {
  let sent = 0;
  for (const entry of await store.pendingOutbox()) {
    try {
      await publisher.send(TOPIC, entry.message, entry.id);
    } catch {
      break;
    }
    await store.markSent(entry.id);
    sent += 1;
  }
  return sent;
}

export function every(fn, ms) {
  let running = false;
  return setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await fn();
    } catch (e) {
      console.error(`${fn.name || 'loop'}: ${e.message}`);
    } finally {
      running = false;
    }
  }, ms);
}
