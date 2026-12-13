import { randomUUID } from 'node:crypto';
import { STATUS } from './orders.mjs';

const out = (doc) => (doc ? { id: doc._id, ...Object.fromEntries(Object.entries(doc).filter(([k]) => k !== '_id')) } : null);

// markPaid needs a transaction, which is why the compose file runs a replica set and not one mongod.
export function mongoStore({ client, db }) {
  const orders = db.collection('orders');
  const outbox = db.collection('outbox');
  const after = { returnDocument: 'after' };
  return {
    async insert({ id, ...rest }) {
      try {
        await orders.insertOne({ _id: id, ...rest });
        return true;
      } catch (e) {
        if (e?.code === 11000) return false;
        throw e;
      }
    },
    get: async (id) => out(await orders.findOne({ _id: id })),
    update: async (id, patch) =>
      out((await orders.findOneAndUpdate({ _id: id, status: { $ne: STATUS.paid } }, { $set: patch }, after)) ?? (await orders.findOne({ _id: id }))),
    due: async (now, staleBefore) =>
      (await orders.find({ $or: [{ status: STATUS.held, nextAttemptAt: { $lte: now } }, { status: STATUS.pending, createdAt: { $lte: staleBefore } }] }).limit(50).toArray()).map(out),
    async markPaid(id, message) {
      const session = client.startSession();
      try {
        let paid;
        await session.withTransaction(async () => {
          paid = await orders.findOneAndUpdate({ _id: id, status: { $ne: STATUS.paid } }, { $set: { status: STATUS.paid }, $unset: { reason: '', nextAttemptAt: '' } }, { ...after, session });
          if (!paid) return;
          await outbox.insertOne({ _id: randomUUID(), message, createdAt: Date.now(), sentAt: null }, { session });
        });
        return out(paid ?? (await orders.findOne({ _id: id })));
      } finally {
        await session.endSession();
      }
    },
    pendingOutbox: async () => (await outbox.find({ sentAt: null }).sort({ createdAt: 1 }).limit(100).toArray()).map(out),
    markSent: (id) => outbox.updateOne({ _id: id }, { $set: { sentAt: Date.now() } }),
  };
}
