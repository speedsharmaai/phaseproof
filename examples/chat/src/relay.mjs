export const HISTORY_LIMIT = 50;
export const MAX_TEXT = 500;

// A client is anything with send(string). The room never touches a socket.
export function createRoom({ limit = HISTORY_LIMIT, now = Date.now } = {}) {
  const clients = new Set();
  const history = [];
  let nextId = 1;

  const deliver = (client, payload) => {
    try {
      client.send(JSON.stringify(payload));
    } catch {
      clients.delete(client);
    }
  };

  return {
    history: () => history.slice(),
    size: () => clients.size,
    join(client) {
      clients.add(client);
      deliver(client, { type: 'history', messages: history });
    },
    leave: (client) => void clients.delete(client),
    receive(client, raw) {
      let data;
      try {
        data = JSON.parse(String(raw));
      } catch {
        return deliver(client, { type: 'error', error: 'messages are JSON like {"text":"hi"}' });
      }
      const text = typeof data?.text === 'string' ? data.text.trim() : '';
      if (!text) return deliver(client, { type: 'error', error: 'a message needs some text' });
      const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 24) : 'guest';
      const message = { id: nextId++, name, text: text.slice(0, MAX_TEXT), at: now() };
      history.push(message);
      if (history.length > limit) history.splice(0, history.length - limit);
      for (const c of [...clients]) deliver(c, { type: 'message', message });
      return message;
    },
  };
}
