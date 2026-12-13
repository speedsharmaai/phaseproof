# Phase 08 - scenarios, and the before image against the after image

**Goal:** The owner sees what a change really did to the running system. The same scenarios run against the old Docker image and the new one, and the report says: before it behaved like this, now it behaves like that. The files that define the comparison are signed with the phase, so they cannot be loosened afterwards.

**Done when:** In a prepared copy of `examples/orders` with the rounding patch applied, `phaseproof sim compare` reports the "order total" scenario as changed (10.01 before, 10.02 after) and the other 7 as unchanged, five runs in a row with nothing reported as noisy; the "order placed" scenario finds the expected message on the outbound topic; the first of those runs, starting with no images built, finishes in under 10 minutes on the owner's laptop; the same compare gives the same result when "before" is an image that already exists, named by tag; and in a phase whose scope says `**Proof:** required`, adding a noise rule to `sim.json` after approval closes code and names the file.

## Who this is for

A developer or reviewer who is asked "is this change safe?" and today can only answer "the unit tests pass". After this phase they can answer with what the system did, before and after.

## In scope

| Item | Notes |
|---|---|
| Scenario files | `sim/scenarios/*.json`. Each has a title, a line on why it matters, steps, and the steps a person would follow to check it by hand. Every step carries one plain sentence a tester can read |
| Step: request | Send an HTTP request through the door and state what should come back |
| Step: run | Run a command inside a named container and check its exit code or output. This is how a scenario talks to any broker or database, using the tool that already ships in that container |
| Step: message in, message out | Put a message on a Kafka topic; wait for a message on another one and check it |
| Step: called | Check the mock's journal: the app called an outside API this many times with this body |
| Step: wait | Wait until a condition holds, with a time limit. No fixed sleeps |
| Captures | Any step can save what it saw under a name. Captures are what gets compared |
| The after image | `phaseproof sim run` builds the images from the code as it is, starts the sealed simulation, runs the scenarios, records every step, stops it |
| The before image, built | `sim run --ref base` does the same for the commit the phase was approved on, checked out into a temporary worktree |
| The before image, existing | `sim run --before-image <service>=<tag or digest>` uses an image that already exists, for example the one running in production, instead of building one. Its image id is recorded |
| The run is tied to its code | The script takes the code's fingerprint, builds, runs, checks the seal again, and takes the fingerprint again. The record holds both fingerprints and the image ids. If the code or the seal moved during the run, the record says so and cannot be used as proof |
| `phaseproof sim compare` | Runs before and after, then lists each capture as same, changed or noisy, with the difference field by field |
| Noise rules | Timestamps, generated ids and ordering are normalised before comparing. Rules live in `sim.json` and each names the one capture and field it applies to |
| `**Changes behaviour:**` in scope.md | The scenarios this phase is meant to change. A changed scenario that is not listed fails the compare; so does a listed one that did not change |
| `**Proof:** required` in scope.md | Turns on signing for this phase: `sim/` may be written while the phase is unapproved, every file under it is hashed at approval, and it is closed afterwards |
| What `approve` shows | The proof line, the number of files signed, and a plain summary of what the overlay does to each of the project's services: its image or build, its mounts, the settings it overrides. Also which `docker` and which Docker daemon it will use |
| What the overlay may not do | Change how a service of the project is built, or mount a file over a service that is built from the repo. Both would let different code run than the code that was fingerprinted. The script refuses them |
| `/phaseproof:simulate` skill, part 2 | Writes scenarios from the phase's "Done when" and from the stack map: one per behaviour, one per message flow |
| For the example | 8 scenarios under `examples/orders/sim/scenarios/` |

## Out of scope

- Failures on purpose (a replica down, a vendor erroring) and the network-on switch. Phase 09.
- Browser steps, screenshots, video and the realtime step. Phase 10.
- The report a tester reads, and the gate asking for proof. Phase 11. In this phase a scope can put `phaseproof sim compare` under `**Gate runs:**` to make the gate run it.
- A shortcut step for RabbitMQ and other brokers. The run step reaches any of them with the tool inside its container, and `templates/scenarios/` carries one worked RabbitMQ example.
- Load and performance testing. A scenario records how long a step took; nothing is asserted on speed.

**Removes tests:** none

**Locked tests:** tests/sim-scenarios.test.mjs, tests/sim-compare.test.mjs, tests/sim-signed.test.mjs

**Gate runs:** node --test tests/sim-scenarios.test.mjs tests/sim-compare.test.mjs tests/sim-signed.test.mjs

**Budget:** 3,600 lines, 45 files (code and tests together, as phaseproof counts them; re-set when the phase started, from 1,300 and 26, because tests have run about twice the code in phases 01 to 07 and phase 07 alone used 1,900 lines)

## Decisions

- Scenarios are data, not code. The script runs them, so a scenario cannot quietly skip itself, and a tester can read it without knowing a test framework.
- "Before" and "after" are two Docker images, and the same scenarios are the ruler for both. The before image is built from the approved commit by default. It can also be an image that already exists, because on a real team the honest "before" is often what is deployed, not what a branch would build today.
- Signing arrives in the same phase as comparing. A comparison whose noise rules can be widened after approval proves nothing. See `docs/decisions/0006-simulation-files-are-signed-when-used-as-proof.md`.
- Everything under `sim/` is signed, not only scenarios: the overlay, `sim.json` with its noise rules, and the mock stubs can each fake a pass.
- `sim run` always builds the after image itself. There is no separate build step whose images could be older than the code.
- The seal is checked when the simulation comes up and again when the run ends. That still leaves a window in between, and phaseproof is not a sandbox: the docs say so.
- Every wait has a limit and a condition. A fixed sleep is refused when the scenario file is checked, because sleeps are where flaky runs come from.
- A comparison is only trusted when it is stable. `sim compare` runs "before" twice first; a capture that differs between two runs of the same image is reported as noisy with the field that moved, and is not counted as a change until a noise rule covers it.
- The timed check in "Done when" is the line from `phases/README.md`. If it cannot be met, the work stops and the owner decides what happens to phases 09 to 11.
