import { randomUUID } from 'node:crypto';
import { orderTotalCents } from './total.mjs';

export const STATUS = { paid: 'paid', held: 'held for retry', failed: 'failed' };
export const MAX_RETRIES = 3;
export const RETRY_DELAY_MS = 5000;
export const TOPIC = 'order.placed';

const placedMessage = (order) => ({ orderId: order.id, totalCents: order.totalCents, items: order.items, customer: order.customer });

// deps: store (orders + outbox, one transaction for "paid and queued"), idem, payments, now
async function settle({ store, payments, now }, order) {
  try {
    // A held order may have been charged by an attempt that timed out, so look before charging again.
    const earlier = order.status === STATUS.held ? await payments.find(order.id) : null;
    const charge = earlier ?? (await payments.charge({ orderId: order.id, amountCents: order.totalCents }));
    if (charge.status !== 'succeeded') throw new Error(`charge ${charge.status}`);
    return await store.markPaid(order.id, placedMessage(order));
  } catch (e) {
    const failedRetries = order.retries + (order.status === STATUS.held ? 1 : 0);
    const status = failedRetries >= MAX_RETRIES ? STATUS.failed : STATUS.held;
    return store.update(order.id, { status, retries: failedRetries, reason: e.message, nextAttemptAt: now() + RETRY_DELAY_MS });
  }
}

export async function placeOrder(deps, { key, items, customer }) {
  let totalCents;
  try {
    totalCents = orderTotalCents(items);
  } catch (e) {
    return { status: 400, body: { error: e.message } };
  }
  const id = randomUUID();
  const owner = key ? await deps.idem.claim(key, id) : id;
  if (owner !== id) {
    const first = await deps.store.get(owner);
    return { status: first?.status === STATUS.paid ? 200 : 202, body: first ?? { id: owner, status: 'pending' } };
  }
  const order = { id, items, customer: customer ?? null, totalCents, status: 'pending', retries: 0, createdAt: deps.now() };
  await deps.store.insert(order);
  const settled = await settle(deps, order);
  return { status: settled.status === STATUS.paid ? 201 : 202, body: settled };
}

export async function getOrder({ store }, id) {
  const order = await store.get(id);
  return order ? { status: 200, body: order } : { status: 404, body: { error: 'no such order' } };
}

export async function retryHeld(deps) {
  const due = await deps.store.dueHeld(deps.now());
  for (const order of due) await settle(deps, order);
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
