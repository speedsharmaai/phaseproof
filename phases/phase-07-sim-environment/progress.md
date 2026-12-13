# Phase 07 progress

**Status:** built on `feat/sim-environment`, not pushed · verified 2026-12-13

## Definition of done

- [x] In a prepared copy of `examples/orders`, `phaseproof sim up` brings all 9 services to healthy in 46 s (images already pulled); the record says sealed only after the 10 containers were inspected, before any started
- [x] The probe container on the sealed network fails to reach the internet (HTTPS and DNS), the host's address and the outside by way of the door
- [x] One `POST /orders` through the door gives 201 and the payments mock holds exactly 1 request, `POST /v1/charges`
- [x] A copy of the overlay with a second network on one service is refused, names the service, and leaves nothing running
- [x] `sim down` leaves 0 containers, networks and volumes in the compose project

## Verification transcript

Docker on this Mac (Docker Desktop, engine 24.0.2, `docker compose` 2.18.1, arm64) hangs on `docker pull` through the credential helper, so every Docker run used a throwaway `DOCKER_CONFIG` (an empty `config.json` and a link to the compose plugin). The scripts do not set it. The simulation's compose project is `pp-sim-` plus 8 hex digits of the project path; every check below was filtered by it, and no other container was touched (`pe-ci-garage`, `pe-211a-redis`, `pe-211a-pg` were never in a filter).

Images, each confirmed amd64 and arm64 from the Docker Hub tags API: `wiremock/wiremock:3.13.2`, `curlimages/curl:8.24.0` (arm64/v8), `nginx:1.30.9-alpine3.24-slim`, plus for `sim init` without a compose file `postgres:17.12-alpine` and `rabbitmq:4.3.8-alpine`, and the phase 06 images (`mongo:7.0.25`, `redis:7.4.12-alpine`, `redpandadata/redpanda:v24.3.18`). The `-alpine` WireMock tags are amd64 only, so the plain tag is used.

Final run, a fresh prepared copy of `examples/orders` (`node tests/e2e/prepare-example.mjs orders`, then `phaseproof stack`), trimmed:

```
## doctor (lines about docker)
ok   Docker daemon 24.0.2
ok   docker compose 2.18.1
## sim up
creating the containers: images are pulled and built now, with the network on, and nothing runs yet
inspected 10 containers before starting: all on pp-sim-56b61322_sealed only
waiting on app (created)
waiting on app (starting)
sim up: 10 containers running, 9 services healthy in 46 s
network: sealed (every container inspected before it started; probe: https, dns, host, door all blocked)
door: app http://127.0.0.1:60801
real 46.15
## .phaseproof/runs/phase-01-sim.json
sealed true project pp-sim-56b61322
probe {"https":"blocked","dns":"blocked","host":"blocked","door":"blocked","control":"open"}
app:1 mongo-init:1 mongo1:1 redpanda:1 mongo3:1 redis:1 mock-payments:1 door:2 mongo2:1 payments:1      (service:number of networks)
## sim status
  door             running (healthy)  ...
network: sealed (checked 2026-12-13T04:38:10.259Z, probe passed)
## POST through the door
HTTP 201
## sim status --calls payments
payments: 1 request
  POST /v1/charges -> 201
## sim down
sim down: removed 10 containers, 2 networks and 0 volumes of pp-sim-56b61322
ps -a: 0   network ls: 0   volume ls: 0      (each filtered by label com.docker.compose.project=pp-sim-56b61322)
## the overlay with `redis: networks: ["sealed","other"]`
creating the containers: images are pulled and built now, with the network on, and nothing runs yet
phaseproof: not sealed, and nothing was started:
  service redis (container pp-sim-56b61322-redis-1) is attached to pp-sim-56b61322_other, not to the sealed network alone
Everything was removed (10 containers, 3 networks, 0 volumes).
exit=1      left: ps -a 0, networks 0, volumes 0
```

`sim up` times seen: 45 s, 40 s, 42 s (the real-Docker test) and 46 s above, each with images already pulled and the app image cached. The probe's behaviour was first checked by hand: on an internal network `curl https://example.com` died with "Resolving timed out", `nslookup` with "connection timed out; no servers", the host request timed out, and a CONNECT through plain nginx got a 405.

Interrupt: `sim up` was sent SIGINT 3 s and 20 s in (during create, and during the wait for health). Both exited 130, and `docker ps -a`, `docker network ls` and the probe name each showed 0 for the project.

The real-Docker test, `PHASEPROOF_DOCKER_TESTS=1 node --test tests/sim-docker.test.mjs` (prepared copy of orders with the committed `examples/orders/sim/`): up, 201, `payments: 1 request`, down with 0 rows, the second-network overlay refused with nothing left; 1 test, 1 pass, 47.7 s.

### The skill check (headless Claude Code 2.1.333, `claude -p '/phaseproof:simulate' --plugin-dir <repo>`, `CLAUDE*` and `ANTHROPIC_*` variables stripped from its environment)

- Copy 1, approved, `sim/` deleted, `.phaseproof/stack.json` from `phaseproof stack` and a short `docs/stack.md`: the skill ran `sim init --mock payments=openapi/payments.yaml@app.PAYMENTS_URL`, added one job of its own (`topics-init`, creating the `order.placed` topic), ran `sim up` (43 s, sealed on the first try), `sim status` (every service healthy, `network: sealed`), placed one order through the door (paid, message on the topic) and ran `sim down`. The run record on disk: `sealed true`, probe `https/dns/host/door` all `blocked`, 0 containers left. It wrote only under `sim/` (`git status` showed the `sim/` files and the untracked setup files, nothing else).
- Copy 2, the approval file removed: the skill stopped at step 1, wrote nothing, said "plan a phase or a quick change that covers it, with `/phaseproof:phase` or `/phaseproof:quick`", and no `sim/` folder existed afterwards.

## Notes

- **The overlay cannot remove published ports on this machine's Compose.** The scope has the overlay remove published ports from everything but the door. On Compose 2.18.1 `ports: !reset []` resets only the first service of the merged model, whatever order it is written in (tried with 3 services in one file, and in 3 files). `ports: []` and `!override` add nothing. So `sim up` runs `docker compose -f <project file> -f <overlay> config --format json` (both files, the project name and `--project-directory`), deletes `ports` from every service but the door in that model, writes it to `.phaseproof/cache/phase-NN-sim.compose.json` (in `cache/`, which is gitignored, because Docker fills in values from the environment), and runs `create` and `start` on that one file. The seal still reads the containers Docker created and nothing in the overlay's networks, socket mounts or privileged mode is touched, so those still arrive and are refused. README and CHANGELOG say so. The oldest Compose this was run against is 2.18.1, so `doctor` warns below 2.18.0. I did not run a newer one.
- **The stack scanner cannot read the orders example.** `docker-compose.yml` has anchors and `openapi/payments.yaml` has `{ }` maps, so `stack.json` for orders holds mongodb, redis and kafka (from packages and imports) and no payments entry, and no compose services. `sim init` therefore reads the compose services through `docker compose config --format json` (Docker parses the YAML; no dependency), and the mock comes from `--mock <api>=<spec>@<service>.<KEY>` on the command line, or from the skill's "fill in what the scanner could not know" step. The stub readers in `mocks.mjs` are their own small YAML reader (block maps and lists, flow `{ }` and `[ ]`, quoted scalars; anchors and block text are refused in words and ask for a JSON spec), because `stack-yaml.mjs` refuses flow maps and its tests pin that.
- The project's own payments stub service stays in the orders simulation, unused, because the base compose file makes `app` depend on it and Compose 2.18 cannot remove a service from a merge. It sits on the sealed network with its port removed.
- Start order: `docker compose start` on created containers honours `depends_on` conditions on 2.18.1 (mongo-init waited for the three healthy mongos and the app for init), so `sim up` runs it while polling each service's health every second to print which one it waits on.
- The door is nginx with a `stream` block (`set $up app:3000; resolver 127.0.0.11`), so it resolves the app at connection time and can start before it. Its config is written by phaseproof into the overlay and compared, image, entrypoint and `DOOR_CONF`, with what `doorSpec()` produces from `sim.json`.
- The probe judges "reached" by what came back: exit 0 for the HTTPS, DNS and host requests, and for the door request either the body of example.com or a successful CONNECT. A `control` request to the door itself must succeed, otherwise the probe proves nothing and the run is not sealed ("broken" tools, exit 126 or 127, count the same).
- Windows: Node cannot spawn a `.cmd`, and earlier phases skip their PATH-script tests there. The order, project-name, health, teardown and seal tests inject the fake with `useDocker()` in the same process and run on every OS; the one test that puts a real script named `docker` on PATH (to prove arguments are an array, never a shell string) is skipped on Windows with its reason printed. `docker.cmd` is refused in words, like a `.cmd` provider. Not run on Windows here.
- Real-Docker tests skip with a printed reason (`# sim-docker: skipped, set PHASEPROOF_DOCKER_TESTS=1 ...` or "Docker is not installed or its daemon is not answering"). One Ubuntu job in `ci.yml` runs them; the macOS and Windows jobs print the skip.
- Left out: `doctor` checks the chip of images that are already local, and `sim up` warns about it after the images are created; a not-yet-pulled image is not checked (`docker manifest inspect` hangs behind the credential helper on this Mac, and a doctor that hangs is worse than one that says less). The seal is taken once, when the run comes up; the end-of-run seal is phase 08. Postgres, MySQL-family and other infrastructure with no pinned image in `infra.json` is named in `sim init`'s notes and left for the skill.
- Hand-checks that are not unit tests: SIGINT during `sim up` (above), and the headless skill runs.

## Changes to earlier tests

- `tests/stack.test.mjs`, one test, "the release is 0.14.0 in both manifests and the changelog". It pinned `version === '0.14.0'` in both manifests and a changelog that starts with `## 0.14.0`, which cannot hold once 0.15.0 is released. It is now "0.14.0 stays in the changelog, and the manifests are private" (it keeps the `private` check and looks for the 0.14.0 heading anywhere). The new pin of 0.15.0 is in `tests/sim-release.test.mjs`. No other earlier test file was edited.

## Counts

- `npm test` (the root runner), three runs on Node 22.23.4: 672 tests, 671 pass, 0 fail, 1 skipped (the real-Docker test) each. Phase 06 ended at 615: +57 (36 of them in the three locked files; one earlier test was reworded, none removed).
- The three locked files, five runs: 36 tests, 36 pass each.
- `measure()` against 3d2700c: 1,709 lines in 29 files (budget 2,800 lines, 40 files), docs left out as phaseproof counts them.

## Fix round 1 (code review: 3 blockers, 1 major, 2 minors)

- The seal is now an allowlist (`judgeSeal` in `seal.mjs`). Every container: Privileged, PublishAllPorts, CapAdd, Devices, DeviceRequests, SecurityOpt (empty or `no-new-privileges`), PidMode, IpcMode, UTSMode, UsernsMode, CgroupnsMode, NetworkMode, exactly the sealed network, no PortBindings. Mounts: a bind only when its realpath is inside the project folder, a volume only when `docker volume inspect` shows driver `local` and empty options and it is the project's (or an image's anonymous volume), tmpfs allowed, anything else refused. The door is compared field by field: Image, Entrypoint, Cmd, Env (image env plus `DOOR_CONF`), Healthcheck (ours or none), User, WorkingDir, CapDrop, no mounts, sealed and front networks only, ports exactly the `sim.json` ones on 127.0.0.1.
- The sealed network must carry this project's label, be internal, and hold only this project's containers. The inspection is taken again once the services are healthy and the probe has finished; the record holds both counts (`inspections`).
- Live, each refused with the field named, torn down to 0 containers, networks and volumes: door healthcheck `CMD-SHELL` starting a second nginx (Healthcheck), mongo1 `pid: host` + `cap_add` + `security_opt` unconfined (PidMode, CapAdd, SecurityOpt), redis `/var/run:/hostrun` (Mounts), redis local volume `type=none,o=bind,device=/var/run` (Mounts, Binds). Live flow re-run: sealed in 41 s, 201, 1 charge, down 0/0/0, second network refused. No false refusal from mongo's anonymous volumes or the mock's bind mount.
- README says the redaction limit (key names and header values only, never secret values). `npm test` 675 tests, 674 pass, 1 skipped, three runs; locked files 39 pass, five runs; `measure()` 1,931 lines in 30 files. The volume `pprev-sockvol-21720` was not touched.

## Fix round 2 (second review: 1 blocker, 1 major, 2 minors)

- The door is found by content, not by name: `DOOR_IMAGE` and the probe image are pinned by the multi-arch index digest (checked against the registry), the seal resolves the door container's image ID with `docker image inspect` and needs the pinned digest among its RepoDigests (a locally built image has none), and a `build` section on the door in the merged model is refused before anything is created.
- The container check is an allowlist over the whole `HostConfig`: each key is read by a dedicated check, is on a short list of fields that give no reach (each with a one-word reason in `seal.mjs`), or must be empty. `DeviceCgroupRules` and an invented `FutureThing` are not sealed, named by key.
- Binds only from inside `sim/`, no symbolic link on the way, checked at both inspections. The swap-and-swap-back race is in the README limits.
- The two stray `stack.json` files are removed from the branch, and `/.phaseproof/` and `examples/**/.phaseproof/` are ignored (before this phase nothing was ignored and nothing there was tracked).
- Live: honest flow sealed in 44 s, inspections 10/10, 201, 1 charge, down 0/0/0; `device_cgroup_rules: ["b *:* rwm"]` refused naming HostConfig.DeviceCgroupRules; a door with `build:` and image `pp-fakedoor:1` refused before create; the same door prebuilt (no build section) refused on Image and on the digest. Each torn down to 0/0/0, and `pp-fakedoor:1` removed. The shared nginx tag was never retagged, so the reviewer's exact variant (our tag on a built image) was not run live; the recorded-inspect test covers it. `pprev-sockvol-21720` untouched.

## Third review: PASS, and one minor fixed after it

- `MaskedPaths` and `ReadonlyPaths` were on the no-reach list. Emptying them makes `/proc/sys` writable, a known way onto the host. Through compose that needs `security_opt: systempaths=unconfined`, which was already refused, but a container added through the raw API would have passed. Both are now checked: each must hold Docker's default entries (more is fine), and a missing field is not sealed. The recorded inspect fixture gained the two lists exactly as Docker 24 reports them, and the one assertion that expected a trimmed `MaskedPaths` to be sealed now expects the opposite. Live on Docker: sealed in 50 s, probe all blocked, `sim down` left 0/0/0.
- Running docker with an empty `DOCKER_CONFIG` hides the compose plugin, which lives in `~/.docker/cli-plugins`; link that folder into the temp config.
