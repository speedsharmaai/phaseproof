import express from 'express';
import { MongoClient } from 'mongodb';
import { createClient } from 'redis';
import { Kafka } from 'kafkajs';
import { fileURLToPath } from 'node:url';
import { drainOutbox, every, getOrder, placeOrder, retryHeld } from './orders.mjs';
import { mongoStore } from './mongo-store.mjs';
import { paymentsClient } from './payments.mjs';

const env = (name, fallback) => process.env[name] ?? fallback;
const IDEM_TTL_SECONDS = 24 * 60 * 60;

export function kafkaPublisher(kafka) {
  let producer = null;
  return {
    async send(topic, message, id) {
      try {
        producer ??= kafka.producer({ retry: { retries: 1 } });
        await producer.connect();
        await producer.send({ topic, messages: [{ key: message.orderId, value: JSON.stringify(message), headers: { 'outbox-id': id } }] });
      } catch (e) {
        await producer?.disconnect().catch(() => {});
        producer = null;
        throw e;
      }
    },
  };
}

export async function start() {
  const client = await MongoClient.connect(env('MONGO_URL', 'mongodb://mongo1:27017,mongo2:27017,mongo3:27017/orders?replicaSet=rs0'));
  const redis = await createClient({ url: env('REDIS_URL', 'redis://redis:6379') }).on('error', (e) => console.error(`redis: ${e.message}`)).connect();
  const kafka = new Kafka({ clientId: 'orders', brokers: [env('KAFKA_BROKER', 'redpanda:9092')], retry: { retries: 1 } });
  const deps = {
    store: mongoStore({ client, db: client.db() }),
    idem: {
      async claim(key, record) {
        const redisKey = `idem:${key}`;
        if (await redis.set(redisKey, JSON.stringify(record), { NX: true, EX: IDEM_TTL_SECONDS })) return record;
        const stored = await redis.get(redisKey);
        return stored ? JSON.parse(stored) : record;
      },
    },
    payments: paymentsClient({ baseUrl: env('PAYMENTS_URL', 'http://payments:4010') }),
    publisher: kafkaPublisher(kafka),
    now: Date.now,
  };

  const app = express();
  app.use(express.json());
  const reply = (res, { status, body }) => res.status(status).json(body);
  app.post('/orders', async (req, res) => reply(res, await placeOrder(deps, { key: req.get('idempotency-key'), items: req.body?.items, customer: req.body?.customer })));
  app.get('/orders/:id', async (req, res) => reply(res, await getOrder(deps, req.params.id)));
  app.get('/health', async (_req, res) => {
    await Promise.all([client.db().command({ ping: 1 }), redis.ping()]);
    res.json({ ok: true });
  });
  app.use((err, _req, res, _next) => {
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'bad request, is the body valid JSON?' });
    console.error(err);
    res.status(503).json({ error: 'temporarily unavailable, try again' });
  });

  every(() => retryHeld(deps), 1000);
  every(() => drainOutbox(deps), 1000);
  return app.listen(Number(env('PORT', '3000')), () => console.log('orders listening'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  start().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
