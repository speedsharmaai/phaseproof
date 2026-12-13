import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createRoom } from './relay.mjs';

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
};

export function start({ port = Number(process.env.PORT ?? 3100), room = createRoom() } = {}) {
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://chat').pathname;
    if (path === '/health') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
    const file = FILES[path];
    if (!file) return res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
    try {
      const body = await readFile(fileURLToPath(new URL(`../public/${file[0]}`, import.meta.url)));
      res.writeHead(200, { 'content-type': file[1] }).end(body);
    } catch {
      res.writeHead(500, { 'content-type': 'text/plain' }).end('could not read the page');
    }
  });
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
  wss.on('connection', (socket) => {
    const client = { send: (text) => socket.send(text) };
    room.join(client);
    socket.on('message', (raw) => room.receive(client, raw));
    socket.on('close', () => room.leave(client));
    socket.on('error', () => room.leave(client));
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  start().then((s) => console.log(`chat listening on ${s.address().port}`));
}
