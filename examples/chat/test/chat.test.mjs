import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRoom, HISTORY_LIMIT, MAX_TEXT } from '../src/relay.mjs';

// The committed page has the send button to the right of the field.
// planted/moved-button.patch moves it below; the browser checks of phase 10 are what notice.

const client = () => {
  const got = [];
  return { got, send: (s) => got.push(JSON.parse(s)) };
};
const say = (room, from, text, name) => room.receive(from, JSON.stringify({ text, name }));

test('a message from one client reaches every client, the sender included', () => {
  const room = createRoom();
  const [a, b, c] = [client(), client(), client()];
  [a, b, c].forEach((x) => room.join(x));
  say(room, a, 'hello', 'amy');
  for (const x of [a, b, c]) {
    const last = x.got.at(-1);
    assert.equal(last.type, 'message');
    assert.equal(last.message.text, 'hello');
    assert.equal(last.message.name, 'amy');
  }
});

test('a new client gets the history first', () => {
  const room = createRoom();
  const a = client();
  room.join(a);
  say(room, a, 'one');
  say(room, a, 'two');
  const late = client();
  room.join(late);
  assert.equal(late.got[0].type, 'history');
  assert.deepEqual(late.got[0].messages.map((m) => m.text), ['one', 'two']);
});

test('only the last 50 messages are kept', () => {
  assert.equal(HISTORY_LIMIT, 50);
  const room = createRoom();
  const a = client();
  room.join(a);
  for (let i = 1; i <= 60; i++) say(room, a, `m${i}`);
  const h = room.history();
  assert.equal(h.length, 50);
  assert.equal(h[0].text, 'm11');
  assert.equal(h.at(-1).text, 'm60');
  const late = client();
  room.join(late);
  assert.equal(late.got[0].messages.length, 50);
});

test('a client that left gets nothing more', () => {
  const room = createRoom();
  const [a, b] = [client(), client()];
  room.join(a);
  room.join(b);
  room.leave(b);
  const before = b.got.length;
  say(room, a, 'hi');
  assert.equal(b.got.length, before);
  assert.equal(room.size(), 1);
});

test('empty, blank and non-JSON messages are refused to the sender only', () => {
  const room = createRoom();
  const [a, b] = [client(), client()];
  room.join(a);
  room.join(b);
  room.receive(a, 'not json');
  say(room, a, '   ');
  room.receive(a, JSON.stringify({ text: 5 }));
  room.receive(a, 'null');
  assert.deepEqual(a.got.slice(1).map((m) => m.type), ['error', 'error', 'error', 'error']);
  assert.equal(b.got.length, 1);
  assert.equal(room.history().length, 0);
});

test('long text is cut, names default to guest and are trimmed', () => {
  const room = createRoom();
  const a = client();
  room.join(a);
  say(room, a, 'x'.repeat(MAX_TEXT + 100), '  ' + 'n'.repeat(40));
  say(room, a, 'hi');
  const [first, second] = room.history();
  assert.equal(first.text.length, MAX_TEXT);
  assert.equal(first.name.length, 24);
  assert.equal(second.name, 'guest');
});

test('a client whose send throws is dropped and the others still get the message', () => {
  const room = createRoom();
  const broken = { send() { throw new Error('socket closed'); } };
  const ok = client();
  room.join(ok);
  room.join(broken);
  say(room, ok, 'still here');
  assert.equal(ok.got.at(-1).message.text, 'still here');
  assert.equal(room.size(), 1);
});

test('ids go up and the clock is injectable', () => {
  const room = createRoom({ now: () => 42 });
  const a = client();
  room.join(a);
  say(room, a, 'a');
  say(room, a, 'b');
  assert.deepEqual(room.history().map((m) => [m.id, m.at]), [[1, 42], [2, 42]]);
});
