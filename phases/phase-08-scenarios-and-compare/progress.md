# Phase 08 progress

**Status:** built on `feat/scenarios-compare`, not pushed · verified 2026-12-13

## Definition of done

- [x] In a prepared copy of `examples/orders` with the rounding patch, `phaseproof sim compare` prints `order-total: changed  before 10.01  after 10.02`, the other 7 scenarios unchanged, 0 noisy, five runs in a row (5 of 5, exit 0)
- [x] The first of those runs, starting with no images of that copy built: 144 s (the line is 600 s)
- [x] `order-placed` finds the one message for its order id on `order.placed` (step 3 of 6, and the cache file holds it)
- [x] The same compare gives the same result when "before" is an image that already exists, named by tag (`--before-image app=orders:before`), in a phase that was approved with proof required
- [x] In a phase whose scope says `**Proof:** required`, a noise rule appended to `sim/sim.json` after approval makes `status` show the approval stale and name `sim/sim.json`, and closes code and the gate

## The line

`phases/README.md` asks that the first compare, with no app images built, finish in under 10 minutes on the owner's laptop, and that five runs in a row are stable. Measured on this Mac (Docker Desktop 24.0.2, compose 2.18.1, arm64), with `node tests/e2e/compare-timing.mjs`:

- **Base images:** all seven were already pulled before the runs: `mongo:7.0.25`, `redis:7.4.12-alpine`, `redpandadata/redpanda:v24.3.18`, `wiremock/wiremock:3.13.2`, `nginx:1.30.9-alpine3.24-slim` (the five from the brief), plus `curlimages/curl:8.24.0` (the seal probe) and `node:22.23.4-alpine` (the app's base). Nothing was pulled during the timed runs.
- **Images built:** the script lists the compose project's images (`pp-sim-<8 hex>-before-<service>` and `-after-`) and removes them before the first run. Each prepared copy sits in a new temp folder and so has a new project name: for the first run there were 0 of its images to remove, which the output says ("removed 0 built images ... 0 left"). A first version of this script asked Docker for `reference=<project>-*`, which Docker refuses ("invalid reference format"), so it removed nothing at all and left images behind; it lists and filters in code now.
- **Docker's layer cache was warm:** other sessions had built this Dockerfile and lockfile many times (about 20 `pp-sim-*` images from earlier work were on the machine, which I left alone and did not prune). So the numbers below are "no image of this project built, build cache warm". The cold number is in the last bullet.

```
base image mongo:7.0.25: already pulled        (and the other six, all "already pulled")
prepared .../phaseproof-example-RNfZjk; removed 0 built images of pp-sim-a67e9581; 0 left
run 1: 144 s, exit 0, 1 changed, 7 unchanged, 0 noisy, 0 failed; order-total: changed  before 10.01  after 10.02
run 2: 144 s, exit 0, 1 changed, 7 unchanged, 0 noisy, 0 failed; order-total: changed  before 10.01  after 10.02
run 3: 143 s, exit 0, 1 changed, 7 unchanged, 0 noisy, 0 failed; order-total: changed  before 10.01  after 10.02
run 4: 140 s, exit 0, 1 changed, 7 unchanged, 0 noisy, 0 failed; order-total: changed  before 10.01  after 10.02
run 5: 143 s, exit 0, 1 changed, 7 unchanged, 0 noisy, 0 failed; order-total: changed  before 10.01  after 10.02
worktrees: 1 (1 is clean); containers left: 0
```

- **Every run is sealed at both ends:** `compare` exits non-zero when any of its three runs "cannot count as proof", and a run counts only when the seal passed at the start and the end, code and `sim/` did not move, and the images were built in the same command. Exit 0 on all five is that evidence.
- **Where the time goes** (one run, from the progress lines): about 50 s for each of three stacks (build from cache a few seconds, 40 to 45 s for MongoDB's replica set and Redpanda to be healthy, a few seconds for 8 scenarios, teardown), nothing else. Three stacks make the floor: before twice and after once.
- **An earlier set of five, before the last edits to `docker.mjs` and `steps.mjs`:** 149, 151, 170, 164, 159 s, same results. The numbers above are with the final code.
- **A cache-busting run:** `node tests/e2e/compare-timing.mjs --bust --runs 1` puts one new `RUN echo <uuid>` line after `FROM` in the copy's Dockerfile, before the first commit, so no cached layer can be reused and `pnpm install` fetches from the registry: `run 1: 159 s, exit 0, 1 changed, 7 unchanged, 0 noisy, 0 failed`. So the line holds with a cold build cache too, on this network.

## Verification transcript

Docker on this Mac hangs behind the keychain credential helper, so every Docker run used a throwaway `DOCKER_CONFIG` with a link to `~/.docker/cli-plugins`. The scripts never set it. Only compose projects named `pp-sim-<hash>` made from prepared copies, and images I named `<project>-before|after-<service>`, were touched, and all of them are removed (checked: 0 left). `pprev-sockvol-21720` and the other sessions' containers (`pe-*`) were not touched.

**Section 3** (`sim run order-placed` on a prepared copy, approved with proof required, trimmed):

```
scenario order-placed: An order is placed and paid
  ok   step 1. Place an order for one item.
  ok   step 2. Wait until the order reads back as paid.
  ok   step 3. Wait for one order.placed message with this order id.
  ok   step 4. The payments mock saw exactly one charge for this order.
  ok   step 5. Read the order back.
  ok   step 6. The service still reports healthy.
sim run (after): 1 scenario, 6 steps, all ok
seal: sealed at the start, sealed at the end
record: .phaseproof/runs/sim/phase-01-after-a96fac75.json, code and seal unchanged during the run
```

The record: `fingerprint.before == fingerprint.after`, `seal.start.sealed` and `seal.end.sealed` true, probe `https/dns/host/door` blocked, `sim.signed` true, image ids `sha256:e1d1...` (app) and `sha256:a7a3...` (payments), `counts` true. No body, message or header in it. `cache/sim/<run>/order-placed/step-3.json` holds the message with the order id of step 1 (the unit test `sim-docker-run` asserts it).

- *A secret planted in the app's response.* The scenario's request carried `"customer": {"name": "Asha", "apiKey": "sk-live-planted0123456789ab"}`, which the app echoes back. `grep -rl planted0123456789ab .phaseproof/runs .phaseproof/cache/sim` found nothing (exit 1); the cache file shows `"customer":{"name":"Asha","apiKey":"<redacted>"}`.
- *One source line edited during the run.* `echo "// edited ..." >> src/total.mjs` 12 s into `sim run health`:
  ```
  record: .phaseproof/runs/sim/phase-01-after-faf1d904.json, CANNOT COUNT AS PROOF: code changed during the run
  phaseproof: this run cannot count as proof
  ```
- `git worktree list` after `--ref base` runs, and after the compares: one line, the project's own.

**Section 4** (prepared with `--proof --patch planted/rounding.patch --changes order-total`):

```
$ phaseproof sim compare
--- before   (51 s)   --- before again, to see what moves by itself   (49 s)   --- after   (48 s)
--- compared
charge-called-once: unchanged
health: unchanged
held-when-payments-fail: unchanged
message-published: unchanged
order-placed: unchanged
order-read-back: unchanged
order-total: changed  before 10.01  after 10.02
repeated-key-charges-once: unchanged
1 changed, 7 unchanged, 0 noisy, 0 failed, in 147 s
```

- *Before image that already exists, named by tag.* `sim run --ref base health` built `pp-sim-...-before-app`; `docker image inspect --format '{{.Id}}'` of it and of the new tag `orders:before` (made with `docker tag`) printed the same id `sha256:5f27a27f...`; `orders:before` did not exist before and was removed after. Then, in the phase approved with proof required (so with the recorded `docker` pinned):
  ```
  $ phaseproof sim compare --before-image app=orders:before
  order-total: changed  before 10.01  after 10.02       (the other seven: unchanged)
  1 changed, 7 unchanged, 0 noisy, 0 failed, in 168 s
  before: app is orders:before, an image supplied, not built here
  ```
  `payments` is built from the current code in that run, because only `app` was supplied; the record says so per service.

**Section 6** (the same proof copy):

```
$ phaseproof approve 01
Proof required. Signed 13 files under sim/. They are closed to edits now; a change by any route closes code until you approve again.
What the overlay does to each service:
  app: built from /private/var/.../phaseproof-example-HahOre, mounts none, overrides depends_on, networks, environment.PAYMENTS_URL
  door: new in the overlay, image nginx:1.30.9-alpine3.24-slim@sha256:2192..., mounts none
  mock-payments: new in the overlay, image wiremock/wiremock:3.13.2, mounts .../sim/mocks/payments:/home/wiremock
  mongo1: image mongo:7.0.25, mounts none, overrides networks     (and mongo2, mongo3, mongo-init, payments, redis, redpanda)
docker: /usr/local/bin/docker, endpoint unix:///var/run/docker.sock, daemon d0cf2916-d32. sim run uses this program and refuses any other daemon.
```

*The noise rule added after approval* (a Node one-liner appending `{"scenario":"order-total","capture":"total","field":"amount","rule":"ignore"}` to `sim/sim.json`):

```
$ phaseproof status
  approved     stale, sim/sim.json changed since approval
hook, Write src/total.mjs:  {"allow":false,"reason":"phaseproof: sim/sim.json under sim/ changed after phase 01 was approved with proof required. Get the docs reviewed again, then the owner runs /phaseproof:approve 01."}
hook, Write sim/sim.json:   {"allow":false,"reason":"phaseproof: sim/sim.json is signed with phase 01, which needs proof: ..."}
$ phaseproof gate
phaseproof: sim/sim.json under sim/ changed since phase 01 was approved with proof required. The owner looks at the change and approves again
```

(`sim run` with that file says first that the rule ignores every field its capture keeps, which hides the whole capture, because `total` keeps only `amount`.) After `git checkout -- sim/sim.json`, `status` shows `approved yes` again.

**Section 5/real RabbitMQ:** `PHASEPROOF_DOCKER_TESTS=1 node --test --test-name-pattern=RabbitMQ tests/sim-docker-run.test.mjs` starts a compose project with only `rabbitmq:4.3.8-alpine` and runs `templates/scenarios/rabbitmq-roundtrip.json` against it: `pass 1`. That image has no `rabbitmqadmin`, so the template publishes and reads back with `rabbitmqctl eval` and the broker's own AMQP client (`amqp_connection`, a confirmed publish, `basic.get`), and waits for `rabbitmq-diagnostics -q check_running` first because `ping` answers before the broker is up. On this Docker Desktop the image only starts with `user: rabbitmq` (as root its entrypoint's cookie file is unreadable here), so the compose file in the test says so. It runs in the Ubuntu `docker` job with `sim run order-placed`; I could not run that job itself.

### The skill check (headless Claude Code 2.1.333, `claude -p ... --plugin-dir <repo>`, `CLAUDE*` and `ANTHROPIC_API_KEY` removed from its environment, `--allowedTools "Bash Read Write Edit Glob Grep Agent Task" --permission-mode acceptEdits`)

It is available and it ran. Copy of `examples/orders` made by `prepare-example`, then `sim/scenarios/` and the noise rules deleted and `state.json` set to phase 02 by hand (setup only, so there is a second phase to plan):

1. `/phaseproof:phase 02 order-flow ...` (the goal and "Proof is required", nothing about how): wrote `phases/phase-02-order-flow/scope.md` with `**Proof:** required`, `tasks.md`, and, before any approval, `sim/scenarios/order-placed.json` (5 steps, 9 `manual` steps, a `request`, `called`, a `wait` polling `mongosh` in `mongo1`, a `receive` and a `run` counting messages), ran `sim run` twice while planning (records say `counts: false, "this phase requires proof ..."`), had the doc-reviewer fail round 1 (the gate never ran the simulation; "exactly 1 message" was counted too early) and pass round 2 after it added `sim run order-placed` to `Gate runs:` and the count step.
2. `/phaseproof:simulate Part 2 ...`: kept that scenario and added `order-placed-message.json` for the outbound topic (total, both items and customer on the message), checked once that it can fail by changing an expected quantity and restoring it, ran both under `sim run`: "2 scenarios, 7 steps, all ok". It left `**Changes behaviour:**` at none, because nothing in the phase changes, and proposed no noise rule.
3. `phaseproof approve 02` (by me, in the throwaway copy): "Proof required. Signed 7 files under sim/." Then `phaseproof sim run`: `sim run (after): 2 scenarios, 7 steps, all ok`, sealed both ends, `counts` true.

Every file the agent wrote passed the strict scenario check on its first read. Both copies and their images were removed afterwards.

## Changes to earlier tests

- `tests/sim-release.test.mjs`: the version pin moved to 0.16.0 and the "0.15.0 carries phase 06's change" test reads the entry one place further down (`split('\n## ')[3]`), because 0.16.0 is a new entry above 0.15.1. Nothing else in an earlier test file was edited.
- `tests/prepare-example.test.mjs` is untouched but needed a tooling change: its `--proof adds the Proof line to the scope` test prepares the chat example with proof on, and a proof phase now needs a `sim/` with a scenario to be approved. `tests/e2e/prepare-example.mjs` writes a minimal `sim/` (a `sim.json` and one scenario, no overlay) for an example that has none, so that test still passes on runners without Docker. `parseArgs` adds `changes` and `bust` to its result only when the option is given, because that test compares the result with `deepEqual`.

## Notes

- **"Subscribes first" is "notes the end offset first" (fix round 1).** Before a scenario's first step the runner reads, for each topic its `receive` steps use, the high watermark of every partition, empty ones too (`rpk topic describe <topic> -p`); `receive` then consumes each partition on its own from its mark (`-p <i> --offset <mark>:end`; a partition added later reads from 0). One `--offset` for the whole topic is wrong: rpk applies it to every partition, which dropped a new message on an empty partition (round 2 finding, proved live). A message from before the scenario began never counts, and a topic's old history is no longer read. Reading from the start, as first built, let a scenario that published nothing pass on an earlier scenario's message. Only `UNKNOWN_TOPIC_OR_PARTITION` (or a description with no partitions) means a topic starts empty; any other error fails the scenario at its `start`. A describe row that starts with a partition number but does not parse fails the scenario at `start` (it would otherwise be read from 0); consumed rows are kept only for the partition being read; topic names must be plain Kafka names, not starting with `-`. The pinned v24.3.18 answers a missing topic with a header only and exit 0, which the fakes now do. Checked live against redpanda v24.3.18: old messages on p0 do not count, a new one on p1 is found.
- **The before image is the old code, not the old compose file.** `--project-directory` stays the project's root, so the overlay's `./sim/mocks` binds resolve to the current, signed `sim/` and the seal's bind check still judges against the right root. Only `build.context` of each service built from the repo is pointed at the temporary worktree, and the image is tagged `<project>-before-<service>`. The base commit's own compose file is not used. The record says "ran the old code with the current compose files and the current sim/".
- **`--before-image` supplies the named services only.** Every other service built from the repo is still built from the base commit's worktree (fix round 1: it used to be built from HEAD, which hid a change only there); the record and the compare output name, per service, the supplied image id or "built here from the base commit <sha>". An image is pinned by its id (`pull_policy: never`), a service that is not built from the repo, or not in the model, is refused (otherwise `--before-image door=...` would replace the door), and a missing image is refused in words (nothing is pulled).
- **Scenario references are only references when they look like one.** `{{name.field}}` is filled in only when what is between the braces looks like a capture reference; anything else (the Erlang tuples in the RabbitMQ template, JSON) is plain text.
- **A message in is `rpk topic produce --allow-auto-topic-creation`** run through `sh -c 'printf "%s\n" "$1" | rpk topic produce ... "$2"'` with the message as its own argument, never put into the script text. No scenario of the orders example needs it (the service reads no topic); it has a unit test and I ran the produce and consume by hand against the real broker.
- **Re-approving after a change to `sim/` needs a fresh docs review.** `sim/` is part of the scope hash, so the existing rule "scope changed since the last approval: get a fresh docs review first" applies, and the scenarios are reviewed with the plan, which is what the doc reviewer's new line says. The honest-twin test shows it.
- **Approve without Docker.** With `**Proof:** required`, approve reads the merged compose configuration only when an overlay file exists, and records `docker: null` when Docker is not found or not answering; `sim run` then refuses ("recorded no docker program"). An overlay that exists with Docker down refuses the approval. A project with no `sim/` at all is refused, as the scope says.
- **What a signed run checks and cannot.** At the start it checks the recorded `docker` program, endpoint and daemon id, and every file under `sim/` against the approval; at the end it takes the code fingerprint and the `sim/` hash again. A file changed and put back during the run is not seen, nor an agent that replaces the `docker` program or the daemon. A `run` step that times out kills the `docker compose exec` client, not necessarily the process inside the container.
- **A scenario file's hostile text** is never in a message. The checks are `scenario.mjs`: fixed sentences, the key, the step number; caps 40 steps, 10 cleanup steps, 300 s per wait, 128 KB per file, 30 entries per object; a fixed sleep is refused as a step kind, a `wait` with `seconds` or `ms`, and any `run` argument that has the word `sleep` in it (a heuristic: `sh -c "s""leep 5"` would pass). The 13+ bad scenarios are table-driven in `tests/sim-scenarios.test.mjs`.
- **Windows.** Tests that need links or a shell-script `docker` are skipped on Windows with their reason; the rest use the fake `docker` and real git. Not run on Windows here.
- **CI.** The Ubuntu `docker` job now runs `tests/sim-docker-run.test.mjs` as well: the RabbitMQ template and `sim run order-placed` (about 2 to 3 minutes with a cold image cache; the pulls are the unknown). The three-stack compare is local only and the test file prints why.
- **Left out:** `doctor` has no line for scenarios; `status` does not show the proof line; a compare record is written but nothing reads it yet (phase 11); `sim up`'s own seal record is still overwritten by each run (the per-run records are the new ones).
