---
name: simulate
description: Build the project's simulation - the whole system in Docker with the internet cut off, real databases and brokers, and every outside API replaced by a mock - and bring it up sealed. Use inside an approved phase whose scope covers building the simulation.
---

Build the simulation for the project in the current directory. It lives in `sim/`: `sim.json`, `compose.sim.yml` and `mocks/<api>/`. This skill writes under `sim/` only. If something needs a change in application code, say what and why to the owner and make no change.

Never open an env file, in any step: any file named `.env`, `.env.*` or `*.env`, or any other file that holds secrets. Mock stubs hold shapes, never secrets.

1. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" status`. If code is closed (the phase is not approved, or the scope changed, or it is blocked), stop and write nothing. Say in one message: plan a phase or a quick change for the simulation first (`/phaseproof:phase` or `/phaseproof:quick`), and the owner approves it. Do not create `sim/` and do not run `sim init`.
2. Read `docs/stack.md`. If it is missing, run `/phaseproof:stack` first. Note every outside API and the file and line where the code reads its address from the environment.
3. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" sim init`, adding one `--mock <api>=<openapi file>@<service>.<ENV_KEY>` for each outside API that has an OpenAPI file in the repo. `init` refuses when `sim/` exists or code is closed; it never overwrites. Show what it printed.
4. Fill in what the scanner could not know. Edit `sim/sim.json` and `sim/compose.sim.yml`:
   - a health check for every service (`"healthcheck"`, or `"exit0"` for a job that finishes); a service with none is refused by name
   - seed data or a one-shot service that loads it, when the code needs rows or topics to exist
   - for an outside API with no spec, a stub folder `sim/mocks/<api>/mappings/` with one JSON stub per call the code makes (method, path, a status and a body of the right shape), copied from `docs/stack.md`
   - every service on the `sealed` network and no other. Never add a network, a `ports:` entry, `network_mode`, `privileged` or a mount of the Docker socket: the seal check reads the containers Docker created and refuses all of them
5. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" sim up`. It creates the containers, inspects them, and only then starts them. If it refuses, it names the service and the reason: fix `sim/` and run it again. If a service is unhealthy it prints that service's last 20 log lines: read them, fix `sim/`, and run `sim down` before the next try.
6. When it is up, run `node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" sim status` and show it. Done means every service healthy and the line `network: sealed`. Then run `sim down` unless the owner wants it left running.
7. Tell the owner in three lines: how long `sim up` took, which APIs are mocked and which are not, and what the seal cannot see: pulling and building images happen with the network on, before the seal exists, and a Dockerfile can fetch anything.

Docker commands run on the owner's machine and pull images from the registries the compose files name.
