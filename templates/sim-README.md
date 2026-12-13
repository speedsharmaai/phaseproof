# sim.json

The one file that describes the simulation. `phaseproof sim init` writes a first one from `.phaseproof/stack.json`; the agent and the owner finish it. It sits in `sim/` next to `compose.sim.yml` and the mock stubs, is committed with the code, and is code: it is closed before a phase is approved and open after.

| Key | What it is |
|---|---|
| `version` | Always `1`. |
| `name` | A short name for the simulation. |
| `compose` | The project's own compose files, relative to the project folder. Optional. The overlay is merged over them. |
| `overlay` | The compose file that makes the simulation: every service on the one internal network, the mocks, the door. Default `sim/compose.sim.yml`. |
| `timeoutSeconds` | How long `sim up` waits for every service to be healthy before it gives up, prints the last 20 log lines of the one it waited on, and removes everything. Default 120. |
| `services` | Every service that has to be ready, each with `health`: `"healthcheck"` (its compose definition has a health check) or `"exit0"` (a job that runs once and finishes with 0, such as a database initialiser). A service with neither is refused by name. Do not list `door`: phaseproof adds it. |
| `door` | The services the host machine may reach, each with its container port. One proxy container, the only one on a network with a way out, publishes these on free ports bound to 127.0.0.1, and `sim up` prints them. |
| `mocks` | One entry per outside API that is replaced by a WireMock container: the `service` that runs it, its `port`, the OpenAPI file the first stubs came from (`spec`, optional), and the environment key (`env`: service to key) that is pointed at the mock in the overlay. Stubs live in `sim/mocks/<api>/mappings/`. They hold shapes, not secrets: header values and anything that looks like a credential are replaced with `<redacted>` before a stub is written. |

Every problem is reported with the key it is about, for example `sim/sim.json: services.api.health: service "api" has no health check`.

Two more keys arrive with scenarios (phase 08):

| Key | What it is |
|---|---|
| `noise` | Rules for `sim compare`: each names one `scenario`, one `capture`, one `field` and a `rule` (`any-id`, `sort` with an optional `by`, or `ignore`). A wildcard or a rule over a whole capture is refused. See `templates/scenarios-README.md`. |

When a phase's scope says `**Proof:** required`, everything under `sim/` is signed when the owner approves, `overlay` must be a file under `sim/`, and the overlay may not change how a service of the project is built or mount anything over a service built from the repo.
