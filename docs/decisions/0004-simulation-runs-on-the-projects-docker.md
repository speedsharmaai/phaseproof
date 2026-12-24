# 0004 - Simulation runs on the project's Docker, and its files belong to the project

**Status:** Proposed · 2026-12-12

**Applies to:** src/sim/, src/lib/sim/, templates/sim.json, templates/scenario.json

## Context

The owner already does this by hand on work and personal projects: learn the whole stack, mock every outside API, run the system in Docker with the network off, capture how it behaves before a change and after, break things on purpose, and hand a tester something they can check.

phaseproof has no dependencies and its own code installs nothing. That is on the README's first screen and is part of why people trust a hook from a stranger.

A simulation needs real databases and brokers, a mock server, sometimes a fault proxy and a browser. None of that can live inside a dependency-free Node script.

phaseproof's other rule is that the script re-runs checks itself instead of believing the agent.

## Decision

phaseproof drives the `docker` command line that is already on the machine. It bundles no Docker client, no mock server, no broker client and no browser.

The simulation is files in the project's `sim/` folder: a compose overlay, mock stubs, one `sim.json`, and scenarios as JSON. They are committed with the code and work without phaseproof.

The agent writes those files. The script runs them and writes the results to records the agent cannot edit.

Scenarios are data with a fixed set of step kinds. Steps that talk to a broker or a database run the command-line tool that already ships inside that container.

The network is off by default and a probe proves it on every run. Turning it on is an owner-only switch.

## Consequences

- Nothing new to install beyond Docker, which a project with a compose file already has.
- A teammate without phaseproof can still bring the simulation up with plain Docker Compose.
- The step kinds are a small language that has to be documented and kept stable from 1.0.
- A project with no Docker, or a sandbox where the daemon cannot run, cannot use this part. `doctor` says so, and proof stays opt-in per phase.
- Kubernetes-only systems are out until someone needs them.
- GitHub's macOS and Windows runners have no Docker, so the real-Docker tests run on Linux only and the rest use a fake `docker` that records its arguments.

## Alternatives considered

- **Testcontainers**: good library, but it is a dependency per language and puts the simulation inside the test code, where a tester cannot read it.
- **Let the agent run whatever it likes and report back**: no format to maintain, and no way to tell a real run from a described one.
- **Scenarios as code (a test file per scenario)**: more expressive, but code can skip itself, and the report could no longer show steps in plain words.
- **Hosted simulation services**: the capable ones are paid, and the owner's rule is free tools only.
