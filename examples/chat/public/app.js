const list = document.getElementById('messages');
const status = document.getElementById('status');
const form = document.getElementById('composer');
const input = document.getElementById('text');
const send = document.getElementById('send');
let socket;

function show({ name, text }) {
  const li = document.createElement('li');
  const who = document.createElement('b');
  who.textContent = name;
  li.append(who, document.createTextNode(text));
  list.append(li);
  list.scrollTop = list.scrollHeight;
}

function connect() {
  socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  socket.onopen = () => {
    status.textContent = 'Connected';
    send.disabled = false;
  };
  socket.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.type === 'history') {
      list.replaceChildren();
      data.messages.forEach(show);
    } else if (data.type === 'message') show(data.message);
    else if (data.type === 'error') status.textContent = data.error;
  };
  socket.onclose = () => {
    status.textContent = 'Disconnected, retrying...';
    send.disabled = true;
    setTimeout(connect, 1000);
  };
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = input.value.trim();
  if (!text || socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify({ text }));
  input.value = '';
});

send.disabled = true;
connect();
