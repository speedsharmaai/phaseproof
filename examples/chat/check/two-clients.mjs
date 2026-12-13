// node check/two-clients.mjs [ws://localhost:3100/ws]  (needs Node 22, which has WebSocket built in)
const url = process.argv[2] ?? 'ws://localhost:3100/ws';
const started = Date.now();
const open = (name) =>
  new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    socket.onerror = () => reject(new Error(`${name} could not connect to ${url}`));
    socket.onopen = () => resolve(socket);
  });

const [a, b] = await Promise.all([open('a'), open('b')]);
const text = `hello ${started}`;
const arrived = new Promise((resolve) => {
  b.onmessage = (e) => {
    const data = JSON.parse(e.data);
    if (data.type === 'message' && data.message.text === text) resolve();
  };
});
const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('no message at the second client within 2 seconds')), 2000));
a.send(JSON.stringify({ name: 'a', text }));
await Promise.race([arrived, timeout]);
console.log(`message reached the second client in ${Date.now() - started} ms`);
a.close();
b.close();
