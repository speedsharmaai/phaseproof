import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const spec = parse(readFileSync(fileURLToPath(new URL('../openapi/payments.yaml', import.meta.url)), 'utf8'));
const example = (path, method, status, name) => spec.paths[path][method].responses[status].content['application/json'].examples[name].value;

const charges = new Map();
let failing = process.env.STUB_FAIL === '1';
const send = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));

createServer((req, res) => {
  const { pathname, searchParams } = new URL(req.url, 'http://stub');
  if (pathname === '/health') return send(res, 200, { ok: true });
  if (pathname === '/admin/fail') {
    if (req.method === 'POST') failing = searchParams.get('on') === '1';
    return send(res, 200, { failing });
  }
  if (req.method === 'GET' && pathname.startsWith('/v1/charges/')) {
    const charge = charges.get(pathname.slice('/v1/charges/'.length));
    return charge ? send(res, 200, charge) : send(res, 404, example('/v1/charges/{id}', 'get', '404', 'notFound'));
  }
  if (req.method === 'POST' && pathname === '/v1/charges') {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      if (failing) return send(res, 503, example('/v1/charges', 'post', '503', 'unavailable'));
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return send(res, 400, { error: 'bad json' });
      }
      const id = `ch_${body.order_id}`;
      const charge = charges.get(id) ?? { ...example('/v1/charges', 'post', '201', 'succeeded'), id, order_id: body.order_id, amount_cents: body.amount_cents };
      charges.set(id, charge);
      send(res, 201, charge);
    });
    return;
  }
  send(res, 404, { error: 'not found' });
}).listen(Number(process.env.PORT ?? 4010), () => console.log('payments stub listening'));
