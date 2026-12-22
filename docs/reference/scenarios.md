---
title: Scenario files and sim.json
description: "Every key of sim.json and of a scenario file, every step kind and fault action."
order: 4
---

# Scenario files and sim.json

A simulation lives in `sim/`. `sim.json` describes the system, and each file in `sim/scenarios/` is one scenario. A scenario is data, not code, so the script runs it and a tester can read it.

The full guide to every key, with the rules for each, ships with the plugin as [scenarios-README.md](../../templates/scenarios-README.md) and [sim-README.md](../../templates/sim-README.md). This page is the list.

```json
{
  "title": "An order is placed and paid",
  "why": "It is the reason the service exists.",
  "manual": ["Place an order.", "Read it back and see that it is paid."],
  "steps": [
    { "kind": "request", "says": "Ask the health check.", "method": "GET", "path": "/health", "expect": { "status": 200 } }
  ]
}
```

## Scenario keys

Stability: may still change in 1.x.

| Key | What it is |
|---|---|
| `title` | One line |
| `why` | One line on why the behaviour matters to someone |
| `manual` | The steps a person follows to check the same thing by hand |
| `steps` | At most 40 steps, run in order. The first failure stops the scenario |
| `cleanup` | Optional. Steps that always run last |

A file has at most 128 KB, a simulation at most 50 scenarios, and the name is lower-case letters, digits and `-`.

## Steps

Stability: may still change in 1.x.

Every step has `kind` and `says`, one sentence a tester can read, and may have `timeout` and `capture`.

| Kind | What it does |
|---|---|
| `request` | An HTTP request through the door, with what you expect back. Each one opens its own connection (`connection: close`) unless its `headers` say otherwise |
| `run` | A command inside one named container, never on your machine |
| `send` | Puts a message on a Kafka topic |
| `receive` | Waits for a message on a topic |
| `called` | Checks what a mocked API received |
| `wait` | Repeats a `request`, `run` or `called` until it holds, within a limit |
| `fault` | Breaks something on purpose; it is always undone |
| `realtime` | A WebSocket through the door. Needs Node 22 |
| `browser` | One Playwright test file, with screenshots and video |

There is no fixed sleep. A `sleep` step and a command that runs `sleep` are refused when the file is read, along with unknown kinds and keys. A problem is reported with the file, the step and the key, and no text from the file is repeated.

## Fault actions

Stability: may still change in 1.x.

| Action | What it does |
|---|---|
| `stop` | Kills a service, like a crashed machine |
| `start` | Undoes `stop` |
| `pause` | Freezes a service, which keeps its connections |
| `resume` | Undoes `pause` |
| `disconnect` | Takes a service off the sealed network |
| `connect` | Puts it back |
| `slow` | A mocked API answers late |
| `error` | A mocked API answers with an error status |
| `drop` | A mocked API resets the connection |
| `restore` | Removes the mock faults |

## sim.json

Stability: may still change in 1.x.

| Key | What it is |
|---|---|
| `version` | Always `1` |
| `name` | A short name for the simulation |
| `compose` | Your own compose files |
| `overlay` | The compose file that makes the simulation. Default `sim/compose.sim.yml` |
| `timeoutSeconds` | How long `sim up` waits for health. Default 120 |
| `services` | Every service that must be ready, each with `health`: `healthcheck` or `exit0` |
| `door` | The services your machine may reach, each with its port |
| `mocks` | One entry per outside API that is replaced by a mock |
| `noise` | Fields that differ between two runs of the same code, and what to do about each |
| `redact` | Texts to keep out of the proof report |
| `browser` | The Playwright version, the app's address and the screen sizes |
