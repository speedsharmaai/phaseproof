# 0006 - Simulation files are code while they are built, and signed when a phase uses them as proof

**Status:** Proposed · 2026-12-12

**Applies to:** sim/, scripts/lib/sim/, scripts/lib/proof/, scripts/lib/decide.mjs

## Context

A project's simulation lives in `sim/`: the compose overlay, `sim.json`, mock stubs, scenarios and the noise rules used when comparing. These files decide what counts as proof. A looser noise rule or a rewritten scenario can make a broken change look fine.

phaseproof already has this problem with tests, and solves it with locked tests: written with the plan, hashed into the approval, closed afterwards.

Two situations pull in different directions. When the simulation is first built, its files need many edits after approval, because getting containers to start is trial and error. When a later phase uses the simulation to prove a change, the same files must not move after the owner signs.

The seal and the run record have their own gaps. A probe that only shows the sealed network has no route out says nothing about a container that is also on another network. And a record that says "ran against this code" means little if the images were built before the code was last edited.

## Decision

`sim/` is ordinary code. It is closed before approval and open after, like `src/`.

Building or repairing the simulation is done in an approved phase, or a quick one, whose scope says so. The simulate skill refuses to write when code is closed, and says to plan a phase for it.

A phase that wants proof writes `**Proof:** required` in its scope. For that phase:

- Files under `sim/` may be written while the phase is unapproved, so scenarios for the new behaviour arrive with the plan. The same limits as locked tests apply: inside the project, a real file, no symlink in the path.
- At approval, every file under `sim/` is hashed into the approval, and `approve` prints how many files it signed.
- After approval, `sim/` is closed to the agent's file tools. A change by any route closes code and the gate until the owner approves again, and the message names the file.

A run counts as sealed only when the script has inspected every simulation container and found each one attached to the sealed network alone, with no host networking and no published ports, the door excepted. The inspection happens when the simulation comes up and again when the run ends.

The overlay may not change how a service of the project is built, and may not mount anything over a service built from the repo. `approve` refuses such an overlay and prints, for the rest, what it does to each service.

`approve` records which `docker` program it found, the endpoint it resolves to and the daemon's own id. Runs for that phase use the recorded program and refuse a different daemon.

A run counts as proof of the current code only when the images it used were built by the script in the same command, from code whose fingerprint was taken before the build and is unchanged after the run.

The gate reads the proof record. It does not run the simulation again.

## Consequences

- One rule for the agent to learn: `sim/` behaves like code, and like a locked test when the scope asks for proof.
- A scenario that turns out to be wrong after approval needs the owner, exactly as a wrong locked test does. That is slower and it is the point.
- Mock stubs are signed too, so a vendor's answer cannot be quietly changed to make a scenario pass.
- `sim run` always builds first. Docker's cache makes that quick when nothing changed, and it removes the gap between "built" and "ran".
- The first simulation in an existing project costs a phase of its own. For a brownfield project that phase is the honest first step anyway.
- These protections are the same strength as the rest of phaseproof: file tools are refused outright, shell writes are caught by comparing hashes, and neither is a sandbox. An agent that reconnects a container mid-run and undoes it before the end, or replaces the Docker program itself, is not caught. The limits page lists both.
- The proof report is written inside `.phaseproof/`, so producing it never looks like a code change to the gate.

## Alternatives considered

- **Treat `sim/` as docs, always writable**: easiest for the skill, and nothing that proves a phase could ever be trusted.
- **Sign only the scenario files**: leaves the noise rules, the overlay and the mocks free to change, and each of those can fake a pass.
- **Have the gate run the simulation itself**: no record to trust, but every gate would take as long as the simulation, and the run would still need the same seal and build checks.
