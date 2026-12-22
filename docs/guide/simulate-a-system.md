---
title: Simulate a system
description: "Run your system in Docker with the internet cut off and compare old code with new."
order: 5
---

# Simulate a system

You want to try a change against real databases and queues, without touching staging, a real vendor or a real customer.

`phaseproof sim` runs the whole system in Docker with the internet cut off. It drives the `docker` command already on your machine and bundles nothing: real images for your infrastructure, a WireMock container for each outside API, and one proxy, the door, that lets your machine reach the app. It works for a system that already has a compose file.

> The commands on this page use the short name `phaseproof`. With only the plugin installed, ask Claude to run them, or see [how to get the short name](../reference/commands.md).

The outputs below come from the orders example in this repository.

## 1. Map what the project talks to

```
$ phaseproof stack
database
  mongodb  .  agreed  package.json:15  src/server.mjs:2  docker-compose.yml:4  docker-compose.yml:18
cache
  redis  .  agreed  package.json:16  src/server.mjs:3  docker-compose.yml:45
queue
  kafka  .  agreed  package.json:14  src/server.mjs:4  docker-compose.yml:53
specs that match no dependency (they may describe this project's own API)
  openapi/payments.yaml  payments
```

## 2. Write the simulation

In Claude Code, `/phaseproof:simulate` does this and fixes what does not start. On other tools, run it yourself:

```
$ phaseproof sim init --mock payments=openapi/payments.yaml@app.PAYMENTS_URL
wrote sim/sim.json, sim/compose.sim.yml and stubs under sim/mocks/payments
next: read sim/, then run phaseproof sim up
```

The `--mock` says: replace the payments API with a mock made from that OpenAPI file, and point the app's `PAYMENTS_URL` at it. Header values and anything that looks like a credential are written as `<redacted>`.

`sim/` is code. `init` needs an approved phase, refuses with the same message as the hook when there is none, and never overwrites an existing `sim/`. Commit it.

## 3. Start it

```
phaseproof sim up
```

From a run of this example:

```
waiting on app (created)
waiting on app (starting)
sim up: 10 containers running, 9 services healthy in 44 s
network: sealed (every container inspected before it started; probe: https, dns, host, door all blocked)
door: app http://127.0.0.1:58514
```

`network: sealed` is a finding, not a setting. phaseproof creates the containers, inspects every one, and starts them only if each sits on the one internal network and nothing else: no host networking, no published port, no privileged mode, no Docker socket. The door is the one exception, checked to be the image and command phaseproof wrote. Then a throwaway container tries an HTTPS request, a DNS lookup, your host machine and a way out through the door. All four must fail.

If a service does not become healthy, you see its last 20 log lines and everything is removed. `sim status` inspects again, and with `--calls payments` shows what the mock received. `sim down` removes everything and is safe to run twice. An interrupted `sim up` removes everything too.

## 4. Write scenarios

A scenario is a JSON file in `sim/scenarios/`: what to send, what must happen, and how a person would check it. The step kinds and keys are in [scenarios](../reference/scenarios.md).

A `fault` step breaks something on purpose: stop, pause or disconnect a service, or make a mocked API slow, failing or dropping connections. `stop` kills the process and `pause` freezes it, which are different failures. Every fault is undone, in reverse order, when the steps end, fail or are interrupted. A fault that could not be undone (a killed run) shows under `ACTIVE FAULTS` in `sim status`, and `sim run` refuses until `sim down`. A failure scenario that fails is a result, not a bug in phaseproof. `templates/scenarios/` has recipes for six failures and one queue round trip.

A `browser` step runs a Playwright file from `sim/browser/` and keeps a video, screenshots and, on failure, a trace, in `.phaseproof/cache/sim/<run>/evidence/`. The browser runs inside the seal, in `mcr.microsoft.com/playwright:v1.65.2-noble`, pinned by digest, about 1 GB. You pull it once with `phaseproof sim pull-browser`; `--check` only says whether it is there. The packages in `sim/browser/package-lock.json` are built in before the seal. The test files go in read-only and nothing is mounted for writing: references are copied in before the container starts, and the output is copied out after it exits. `"mode": "host"` in `sim.json` uses your own browser. A run with any browser step in host mode is recorded "browser not sealed" and is never proof, whether or not the step ran. If you are on Windows, where the command runs without a shell, give a real program, not `npx` or a `.cmd` file: `["node", "node_modules/@playwright/test/cli.js", "test"]`. Windows has no process groups here, so a stop kills only the direct child and a browser can be left running.

A `realtime` step, a WebSocket, needs Node 22.

## 5. Compare before and after

```
phaseproof sim compare
```

It runs the old code twice and the new code once. From a run with a planted change to how an order is rounded:

```
--- before   (119 s)   --- before again, to see what moves by itself   (106 s)   --- after   (100 s)
--- compared
broker-restart: unchanged
charge-called-once: unchanged
health: unchanged
...
order-total: changed  before 10.01  after 10.02
...
repeated-key-charges-once: unchanged
1 changed, 12 unchanged, 0 noisy, 0 failed, in 325 s
```

A value that differs between the two "before" runs is noisy, not a change, until a `noise` rule covers it. The compare fails on a change that `**Changes behaviour:**` does not list, on a listed one that did not change, on a noisy or failed scenario, and on a run that cannot count as proof. A screenshot is compared with Playwright's own comparison and reported like `send-message / composer: changed`, with a difference image. The same rules apply, and two "before" runs that disagree make it noisy.

A mock's health check passes before its Java process has warmed up, and its first answers can take seconds. So before the first scenario `sim run` and `sim compare` ask each mock for `/`, where a 404 is a fine answer, until one comes back in under 200 ms, at most 20 times. These requests are not counted as calls your app made, and an online run sends none. If you wrote a stub of your own that answers `GET /` and counts or changes state, it will have been asked. If you see `mock payments: still slow after 20 warm-up requests`, the run goes on, but an app with a short timeout can fail the first scenario for no other reason. Run it again on a less busy machine.

"Before" is the code of the commit the phase was approved on, checked out into a temporary `git worktree` and built, with today's compose files and `sim/`, so both sides are measured the same way. Your working tree and branches are not touched. `--before-image app=orders:before` uses an image you already have for that service, such as the production one. It must be present locally, and the record says it was supplied, not built here. A phase with no approval yet can only run `--ref head`.

One run at a time: `phaseproof sim run order-placed`. It builds the images first, so no image is older than the code, and writes a small record to `.phaseproof/runs/sim/` with fingerprints, image ids, both seal checks and a hash of what each step saw. No bodies, messages or headers are committed. What steps saw goes to `.phaseproof/cache/sim/`, with secrets replaced. If the code or the seal moved during the run, the record says it cannot count:

```
record: .phaseproof/runs/sim/phase-01-after-ba0b4b0d.json, CANNOT COUNT AS PROOF: code changed during the run
phaseproof: this run cannot count as proof
```

The last 3 runs of a phase keep their pictures and videos. Built images are left in place; `docker image rm` removes them; they are named `<compose project>-before-<service>` and `-after-<service>`. After a run, `sim status` still says whether every service ended healthy with no fault active.

## Make it part of the gate

Write `**Proof:** required` in the phase's scope. Approval then signs `sim/`:

```
$ phaseproof approve 01
Proof required. Signed 18 files under sim/. They are closed to edits now; a change by any route closes code until you approve again.
What the overlay does to each service:
  app: built from ..., mounts none, overrides depends_on, networks, environment.PAYMENTS_URL
  door: new in the overlay, image nginx:1.30.9-alpine3.24-slim@sha256:2192..., mounts none
  mock-payments: new in the overlay, image wiremock/wiremock:3.13.2, mounts .../sim/mocks/payments:/home/wiremock
```

`sim/` may be written while the phase is unapproved, only through the file tools, so scenarios arrive with the plan. Approval refuses an overlay that changes how one of your services is built or mounts anything over a service built from the repo. It records the path of `docker`, where it points and the daemon's id, and a run refuses any other. Then see [read a proof report](read-a-proof-report.md).

## Running against the real API

```
phaseproof sim run --online
phaseproof sim drift
```

This is yours alone, typed in a terminal. It runs the scenarios with the network on, against the addresses your environment holds in the variables the app reads (`mocks.<api>.env`), so it sends real requests with the real keys your environment gives the app. It prints the addresses, says the containers can reach anything your machine can, and waits for you to type `yes`. The mock stays as a recorder. The run is recorded as not sealed, and nothing accepts it as proof.

`sim drift` compares, call by call, what the mocks answered in the last sealed run with what the real APIs answered online. It reports and never changes the mock: you decide, update `sim/` and approve again.

The agent's shell refuses the plain spellings, and the command refuses without a terminal. An alias, a variable, a copy of the script or a faked terminal is not stopped.

## What the seal cannot see

- Pulling and building images happen with the network on, before the seal exists, and a Dockerfile can fetch anything.
- The check is an allowlist: every field it reads (networks, ports, mounts, namespaces, capabilities, security options, devices, and the door's whole configuration) must be something it expects. It is taken before the containers start and again once healthy, so a change made and undone later is not seen.
- A replaced `docker` program on your `PATH`, or a path swapped for a link between inspection and start, is not caught. The recorded `docker` stops a stand-in that is only first on `PATH`, not a replaced program or daemon, a changed Docker context or config folder, or a stand-in compose plugin.
- Mock redaction matches header values and key names, never secret values, because phaseproof does not read env values there. A secret under an innocent key in a spec example is not recognised.

A bind mount is allowed only from inside `sim/` with no symbolic link on the way. The door is the pinned nginx image, found by digest, and refused if it has a build section or was built locally. Anything in your compose file that gives a service a second network, a socket mount or privileged mode arrives in the simulation and is refused, with the service named. phaseproof removes the published ports of every service but the door from the merged compose model, because Compose 2.18 cannot do that from an overlay.

The oldest `docker compose` it has been run against is 2.18. `doctor` says when yours is older, when Docker is missing or not running, when less than 5 GB of disk is free, and when an image is built for another chip.

## Other limits

- If phaseproof is killed outright (kill -9 or a crash), its containers stay up and its compose model stays in `.phaseproof/cache`, which for an online run holds your keys. `sim status` shows both, and `sim down` removes them.
- A Ctrl-C during the container inspection takes a few seconds, so containers may start briefly before they are removed.
- An online run has no seal at all, and what shows you typed it is a terminal and a hook on plain spellings, not a password.
- Drift sees only calls the scenarios make, and only for scenarios run both ways.
- A `receive` step counts only messages published after its scenario began.
- The overlay's `command` and `entrypoint` for your service are shown at approval but not refused.
- A `run` step is checked for the word `sleep` only as a word, so a disguised sleep passes.
- A scenario that cannot fail proves nothing, which is why the reviewers read them.
