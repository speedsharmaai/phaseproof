// A reviewer reached over HTTP, on this machine. What it is sent goes into the same log as the calls to the fake programs.
import { appendFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { PASS } from './projects.mjs';

export const KEY = 'fake-review-key';
// The rest differ between Node versions.
const HEADERS = ['content-type', 'authorization', 'x-title'];

// The text of a message is written below the request, with its own lines.
export function sent(body) {
  const request = JSON.parse(body);
  const shape = { ...request, messages: request.messages.map((m) => ({ ...m, content: '(below)' })) };
  return [JSON.stringify(shape), ...request.messages.map((m) => m.content)].join('\n');
}

export async function httpReviewer(box) {
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const args = [req.url, ...HEADERS.filter((name) => req.headers[name]).map((name) => `${name}: ${req.headers[name].replaceAll(KEY, '(the key)')}`)];
    appendFileSync(join(box.calls, 'log.jsonl'), `${JSON.stringify({ program: req.method, args, stdin: sent(Buffer.concat(chunks).toString('utf8')) })}\n`);
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { content: PASS } }] }));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  box.closers.push(() => server.close());
  box.ports.push(server.address().port);
  return server.address().port;
}
