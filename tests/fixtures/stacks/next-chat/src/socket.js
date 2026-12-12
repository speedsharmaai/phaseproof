import { WebSocketServer } from 'ws';
import { connect } from 'nats';
import Redis from 'ioredis';
import pg from 'pg';

export const wss = new WebSocketServer({ port: Number(new URL(process.env.WS_URL).port) });
export const bus = connect({ servers: process.env.NATS_URL });
export const cache = new Redis(process.env.REDIS_URL);
export const db = new pg.Pool({ connectionString: process.env.POSTGRES_URL });
