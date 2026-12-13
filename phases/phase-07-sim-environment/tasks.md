# Phase 07 tasks

Checks that say "a prepared copy" use `tests/e2e/prepare-example.mjs` from phase 06: a temp copy of the example that is a git repository with phaseproof on and one approved phase.

## 1 · Describe the simulation

- [x] `templates/sim.json` and a short note on each key in `templates/sim-README.md`
- [x] `scripts/lib/sim/manifest.mjs`: read and check `sim.json`; every problem is reported with the key it is about
- [x] `phaseproof sim init`: write a first `sim/` folder from `.phaseproof/stack.json`. It refuses to overwrite an existing one. The script checks for itself that code is open, with the same test the hook uses, and refuses with the hook's message when it is not: the hook cannot see files a script writes

**Check:** `node --test tests/sim-manifest.test.mjs` passes, including: a `sim.json` with a service that has no health check is refused with a message that names the service; and `sim init` in a project whose phase is not approved exits non-zero, writes nothing, and prints "phase 01 is not approved".

## 2 · Compose overlay and the sealed network

- [x] `scripts/lib/sim/compose.mjs`: build the `docker compose` arguments. The simulation gets a compose project name of its own, so it cannot collide with the developer's normal stack, and everything in it is found by that project name, which Docker Compose itself stamps on every container, network and volume. Nothing relies on a label the overlay has to remember to set
- [x] The overlay puts every service on one internal network and removes published ports from everything except the door
- [x] The door: a proxy container on the sealed network and the default one, publishing only the ports listed in `sim.json`, on free host ports bound to 127.0.0.1, which `sim up` prints
- [x] Order of work in `sim up`: create the containers without starting them, run the seal's inspection on what was created, and only then start them. A container that would have had a way out never runs
- [x] Health: after the start, `sim up` waits for each service's health check, prints which one it is waiting on, and gives up after the timeout with that service's last 20 log lines

**Check:** With a fake `docker` on PATH that records its arguments, `node --test tests/sim-env.test.mjs` shows `sim up` passing the project name and both compose files, and issuing create, then inspect, then start, in that order, on Linux, macOS and Windows.

## 3 · The seal check

- [x] `scripts/lib/sim/seal.mjs`: list every container of the simulation's compose project, started or not, and inspect each one. Fail the seal for: more than one network, a network that is not the sealed one, host or container network mode, any published port, privileged mode, or the Docker socket mounted. The door is the one allowed exception and is checked to be the image and command phaseproof wrote
- [x] Inspect the sealed network itself and fail if it is not marked internal
- [x] Then the probe: a throwaway container on the sealed network tries one HTTPS request, one DNS lookup to the outside, one request to the host's own address, and one request to the outside sent by way of the door, each with a 5 second limit. All four must fail
- [x] Write the result, with each container's name and networks, to `.phaseproof/runs/phase-NN-sim.json`
- [x] If the seal fails, `sim up` stops everything and names the container and the reason

**Check:** `node --test tests/sim-seal.test.mjs` passes with recorded `docker inspect` output for 7 cases: a clean stack is sealed; a second network, host mode, a published port, privileged mode, a mounted Docker socket and a non-internal network are each "not sealed" with the right reason. On a machine with Docker, in a prepared copy of `examples/orders`: `phaseproof sim up && phaseproof sim status` prints `network: sealed`, and after adding a second network to one service in a copy of the overlay, `sim up` refuses, names that service and leaves nothing running.

## 4 · Mocks for outside APIs

- [x] `scripts/lib/sim/mocks.mjs`: write WireMock stubs for one API from an OpenAPI file (one stub per operation, example responses from the spec) or from the calls in the stack map
- [x] Point the app at the mock by overriding the env key the stack map found for that API, in the overlay only
- [x] Read the mock's request journal, so later phases can assert "the app called the vendor once with this body"
- [x] Header values and anything matching the project's env secrets are replaced with `<redacted>` before a stub is written
- [x] Commit the finished simulation for the example as `examples/orders/sim/`, so a reader can run it and later phases can build on it

**Check:** In a prepared copy of `examples/orders` with the simulation up, one `POST /orders` through the door returns 201, and `phaseproof sim status --calls payments` shows exactly 1 request to `/v1/charges`.

## 5 · Clean stop and doctor

- [x] `sim down`: remove the compose project's containers, networks and volumes; safe to run twice
- [x] Interrupting `sim up` tears down what it started
- [x] `doctor` checks: Docker installed, daemon answering, compose plugin version, free disk above 5 GB, and images with no build for this chip

**Check:** After `phaseproof sim down`, `docker ps -a`, `docker network ls` and `docker volume ls`, each filtered by the simulation's compose project, print 0 rows.

## 6 · The skill, and telling users

- [x] `skills/simulate/SKILL.md`, first part: check that code is open; read `docs/stack.md`; run `sim init`; fill in what the scanner could not know (health checks, seed data); bring it up; read the logs of anything unhealthy and fix the `sim/` files
- [x] When code is closed, the skill stops with one message: plan a phase or a quick change for the simulation first
- [x] The skill writes under `sim/` only. A fix that needs application code is reported to the owner, not made
- [x] README first screen and "What it runs and sends", PRIVACY.md: the `docker` commands `sim` runs, that images are pulled from the registries the compose files name and that pulling and building happen with the network on, before the seal exists, and the files it writes under `sim/` and `.phaseproof/runs/`
- [x] CHANGELOG 0.15.0

**Check:** In a prepared copy of `examples/orders` with its `sim/` folder deleted and a stack map written: `/phaseproof:simulate` with headless Claude Code ends with `sim status` showing every service healthy and the network sealed. In a second copy whose approval file has been removed, the skill's final message says to plan a phase and no `sim/` folder exists.

## Traps in this phase

- The seal covers running containers. Pulling an image and building one both use the network, and a Dockerfile can fetch anything. The limits page says so in one sentence.
- A container on an internal network cannot publish a port to the host. That is why the door exists; do not "fix" a failing port by attaching the app to the default network. The seal check will refuse it anyway.
- The project's own compose file is merged under the overlay. Anything in it (a second network, a host port, a socket mount) arrives in the simulation unless the overlay removes it. This is the reason the seal check reads running containers and not files.
- Docker Desktop on macOS resolves `host.docker.internal` from inside containers. The probe includes it.
- Apple Silicon pulls arm64 images, and some vendor images only ship amd64. Report the mismatch from `doctor` instead of letting the container crash-loop.
- GitHub's macOS and Windows runners have no Docker daemon. Unit tests use the fake `docker` and recorded inspect output; the real-Docker checks run in one Ubuntu job and are skipped elsewhere with a printed reason, never silently.
- Recorded traffic contains tokens. Redact before writing a stub, and test it with a planted token.
