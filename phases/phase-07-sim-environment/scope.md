# Phase 07 - simulation environment

**Goal:** The whole system runs on the owner's machine in Docker with the internet cut off: real databases and queues in containers, every outside API replaced by a mock, and a recorded check that no container had a way out.

**Done when:** In a prepared copy of `examples/orders`, `phaseproof sim up` brings every service to healthy in under 120 seconds with images already pulled; the run is recorded as sealed only after every container has been inspected and found on the sealed network alone; a container on that network fails to reach `https://example.com`, the host machine, or anything through the door; placing one order makes exactly one call that lands on the payments mock; a copy of the overlay that gives one service a second network is recorded as not sealed and torn down; and `phaseproof sim down` leaves 0 containers, networks and volumes in the simulation's compose project.

## Who this is for

A developer who wants to try a change against the full system without touching staging, real vendors or real customers. After this phase they can start the whole thing with one command and know it is sealed.

## In scope

| Item | Notes |
|---|---|
| `examples/orders/sim/` | The first real simulation, built with the commands from this phase for the example app from phase 06, and committed |
| `sim/` folder in a project | `compose.sim.yml`, `mocks/<api>/`, `sim.json`. Owned by the project and committed |
| `sim.json` | The one file that describes the simulation: services, how to tell each is healthy, which ports the door opens, which outside APIs are mocked and by what |
| Real containers for infrastructure | Databases, caches and brokers run as their real images, taken from the project's own compose file when it has one |
| Mocks for outside APIs | WireMock by default, one folder of stubs per API. When the repo has an OpenAPI file, the first stubs are generated from it; otherwise from the calls recorded in the stack map |
| Network off | Every service sits on a Docker network marked internal, which has no route out |
| The door | One small proxy container is the only thing on both the sealed network and the host's network. The script on the host reaches the app through it |
| The seal check | The containers are created, inspected, and only then started. Before a run counts as sealed, the script inspects every container of the simulation's compose project: attached to the sealed network only, no host networking, no published ports, the door excepted. Then a throwaway container on the sealed network tries to reach the internet, the host, and the outside by way of the door, and all must fail. Both results are recorded |
| `phaseproof sim init`, `up`, `down`, `status` | Write a first `sim/` from the stack map; start; stop and remove everything by label; inspect. `sim init` writes code, so the script itself refuses it while code is closed |
| `/phaseproof:simulate` skill, part 1 | Inside an approved phase whose scope covers building the simulation: reads `docs/stack.md`, writes `sim/`, brings it up, fixes what does not start. When code is closed it writes nothing and says to plan a phase for it |
| `doctor` | Says when Docker is missing, the daemon is not running, the compose plugin is too old, or an image has no build for this machine's chip |
| README and PRIVACY.md | In this release: phaseproof now runs `docker` commands when the owner or the agent runs `sim`, which pulls images and starts containers. Stated on the first screen's "installs nothing" sentence and in "What it runs and sends" |

## Out of scope

- Scenarios and comparing before with after. Phase 08, which also adds building images from the earlier commit.
- Failures on purpose and the network-on switch. Phase 09.
- Browser runs and video. Phase 10.
- Signing `sim/` at approval. Phase 08 adds `**Proof:**`; until then `sim/` is ordinary code.
- Kubernetes. The simulation is Docker Compose only.
- Mocking AWS services. LocalStack moved its current releases behind an account and a token in March 2026, so it is not a free default. A project that already uses it keeps using it.
- Installing Docker for the user.

**Removes tests:** none

**Locked tests:** tests/sim-env.test.mjs, tests/sim-seal.test.mjs, tests/sim-manifest.test.mjs

**Gate runs:** node --test tests/sim-env.test.mjs tests/sim-seal.test.mjs tests/sim-manifest.test.mjs

**Budget:** 2,800 lines, 40 files (code and tests together, as phaseproof counts them; re-set when the phase started, from 900 and 22, because tests have run about twice the code in phases 01 to 06 and phase 05 ended at 3,100)

## Decisions

- phaseproof stays dependency-free. It drives the `docker` command line and never bundles a Docker client. See `docs/decisions/0004-simulation-runs-on-the-projects-docker.md`.
- `sim/` is code. It is closed before approval and open after, so the simulation is built inside an approved phase like anything else. See `docs/decisions/0006-simulation-files-are-signed-when-used-as-proof.md`.
- "Sealed" is a finding, not a setting. The overlay is written by an agent and merged with the project's own compose file, so the script does not trust either. It inspects the containers that are actually running. A run without a passing seal check is recorded as "not sealed" and cannot be used as proof later.
- The app is never attached to a network with a route out. Host access goes through the door, because a container on two networks could use the open one.
- The seal check is taken when the simulation comes up. It is a statement about that moment. Phase 08 takes it again at the end of every run, and the docs say what it cannot see: a container changed and changed back in between.
- Mocks hold shapes, not secrets. Stubs generated from recorded calls have header values such as `Authorization` replaced before they are written.
- WireMock is the default mock because it runs as one image, keeps a journal of the requests it received, and can return slow or broken responses, which phase 09 needs.
