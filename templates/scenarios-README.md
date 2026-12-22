# Scenarios

A scenario is one JSON file in `sim/scenarios/`. `phaseproof sim run` plays it against the sealed simulation and records every step; `phaseproof sim compare` plays all of them against the image from before the change and the image after it, and says what moved. A scenario is data, not code: the script runs it, so it cannot skip itself, and a tester can read it without knowing a test framework. The file name is the scenario's name (`order-total.json` is `order-total`): lower-case letters, digits and "-".

Every scenario needs:

| Key | What it is |
|---|---|
| `title` | One line. |
| `why` | One line on why this behaviour matters to someone. |
| `manual` | The steps a person follows to check the same thing by hand, in plain words. |
| `steps` | The steps, at most 40, run in order. The first one that fails stops the scenario. |
| `cleanup` | Optional. Steps that always run last, whatever happened. |

Every step needs `kind` and `says`, one plain sentence a tester can read. Any step can also carry `timeout` (seconds) and `capture`.

## Captures

`"capture": {"name": "placed", "pick": {"id": "json.id", "httpStatus": "status"}}` keeps the named fields of what the step saw, under the name `placed`. Later steps use them as `{{placed.id}}` (in a path, a header, a body, an expected value, a command argument). A string that is only a reference keeps the value's type. Captures are what `sim compare` compares, so keep what you want compared and nothing else: no `pick`, no capture. A pick can also format whole cents as money: `{"path": "json.totalCents", "format": "cents"}` gives `"10.01"`.

What a step saw is saved under `.phaseproof/cache/sim/`, with secrets replaced, and is never committed. The run record in `.phaseproof/runs/sim/` holds a hash of it, never the content.

## The steps

**request** goes through the door: `method`, `path`, optional `door` (a service listed under `door` in `sim.json`, default the first), `headers`, `body` (JSON), and `expect` with `status` (a code or a list), `json` (dotted paths to values) and `headers` (lower-case name to text it must contain). Each request opens its own connection (`connection: close`) unless `headers` says otherwise. It sees `status`, `json` (or `text`) and the checked headers.

**run** executes a command inside one named service's container with `docker compose exec`: `service` (a service listed in `sim.json`, never a host command and never a container outside the project), `argv` (a list, one argument each; there is no shell unless you start one), `expect` with `exit` (default 0) and `output.contains`. This is how a scenario talks to any broker or database, using the tool that already ships in that container. If the tool is not in the image the step says so. It sees `exit` and `output`.

**send** puts one message on a Kafka-compatible topic with `rpk` inside the broker's container: `service`, `topic`, `message` (text, or one JSON object).

**receive** waits for a message on a topic and checks it: `service`, `topic`, `within` (seconds), `match` (dotted paths of the JSON message to values). Before the scenario's first step the runner notes where every partition of the topic ends; this step then reads each partition from there and keeps looking until `within` passes. A message from before the scenario began never counts, and a message published by an earlier step of the same scenario does. It sees `count` and `value` (the first match).

**called** checks the request journal of a mocked API: `api` (a key of `mocks` in `sim.json`), `method`, `path`, `count`, optional `body` (dotted paths into the JSON body the app sent) and optional `status` (count only the calls the mock answered with that code). The journal is emptied before each scenario. It sees `count`.

**fault** breaks something on purpose and is always undone. For a service: `action` is `stop` (the process is killed at once, a crashed machine), `start`, `pause` (the process freezes and keeps its connections, a hung one), `resume`, `disconnect` (off the sealed network) or `connect`, and `service` names a service of `sim.json`, or is a `{{reference}}` to a capture (how a scenario finds the current MongoDB primary, which the run decides). `start` undoes a `stop`, `resume` a `pause` and `connect` a `disconnect` of the same service, and nothing else is accepted. `connect` puts the service back with its name, and the run checks the seal again. For a mock: `api`, and `action` `slow` (`ms`, optional `status` and `json` for the late answer), `error` (`status`, 400 to 599) or `drop` (the connection is reset), each for `path` (every path that starts with it, optional `method`), then `restore` to remove them. Whatever is still active when the steps end, fail, throw or are interrupted is undone in reverse order before the `cleanup` steps run, and `sim status` lists a fault that was not. A fault does not run with the network on. A failure scenario's `title` is the one sentence saying what should still be true, and its `cleanup` checks the system is whole again.

**realtime** opens a WebSocket through the door (`door`, default the first) at `path`, sends `send` (text or one JSON object) and waits up to `within` seconds for a message whose JSON holds every dotted field of `match`. Frames that are not JSON or are over 256 KB are skipped, and more than 500 frames without a match fails. It sees `count` and the matching `value`. It uses Node's built-in WebSocket, so it needs Node 22: on Node 20 the step fails with "this step needs Node 22", and `doctor` says so.

**browser** runs one Playwright test file from `sim/browser/` (`test`, a name ending `.spec.mjs`; optional `viewport`, a name from `browser.viewports` in `sim.json`) and keeps the video, the screenshots the test took with `shot(locator, 'name', testInfo)` and, on failure, the trace. `sim.json` needs a `browser` section: `playwright` (the exact version, which must also be `@playwright/test`'s in `sim/browser/package.json` and its lockfile), `app` (`{service, port}`, opened as `http://<service>:<port>` from inside the sealed network), optional `viewports`, `mode` (`container`, the default, or `host` with a `command`, which is never proof; the command runs without a shell, so on Windows use `node` with the path to Playwright's `cli.js`, not `npx`) and `timeoutSeconds` (default 180). Copy `templates/sim-browser/` to `sim/browser/` to start. Serve every font and script from the app itself: a page that loads from a CDN is broken inside the seal. A service named `app`, `dev`, `page` or `new` cannot be the target: Chromium opens those names over https. Wait for the page with web-first assertions, never a fixed pause.

**wait** polls until a condition holds: `within` (seconds, at most 300), optional `every` (seconds, default 1) and `poll`, a `request`, `run` or `called` step with its `expect` (no `says` of its own). There is no fixed sleep: a `sleep` step, a wait with `seconds`, and a command that runs `sleep` are refused when the file is read.

## What is refused when the file is read

Every problem names the file, the step and the key, in fixed words: an unknown step kind or key, a missing `title`, `why`, `manual` or `says`, a wait with no limit, a fixed sleep, a capture name used twice or a `{{reference}}` to one that no earlier step makes, a `service`, `door` or `api` that is not in `sim.json`, a `run` whose first argument is an option, more than 40 steps, more than 300 seconds. Text from the file is never repeated back.

## Noise

Some captures differ between two runs of the same image (an id, a timestamp). `sim compare` runs "before" twice first and calls such a capture **noisy**; a noisy capture is never counted as a change. A rule in `sim/sim.json` says what to do about one field:

```json
"noise": [{"scenario": "order-read-back", "capture": "order", "field": "id", "rule": "any-id"}]
```

A rule names one scenario, one capture and one field. Rules: `any-id` (a UUID or a long hex id becomes `<id>`; anything else is left alone, so a value that stopped being an id still shows), `sort` (a list is sorted, optionally `"by": "<field>"`), `ignore` (the field is dropped). A wildcard, a path, a whole capture, or a set of `ignore` rules that together hide everything a capture keeps is refused. When a phase asks for proof, the rules are signed with the phase.

## Templates

`templates/scenario.json` is a worked example. `templates/scenarios/rabbitmq-roundtrip.json` publishes and reads back one message with the tool inside the RabbitMQ container.
