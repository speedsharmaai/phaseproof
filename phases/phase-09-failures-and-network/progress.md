# Phase 09 progress

**Status:** built on `feat/faults-and-network`, not pushed · verified 2026-12-13 · the live online check is the owner's and was not run (see below)

## Definition of done

- [x] "MongoDB secondary down" passes with 5 of 5 orders accepted during the outage (`mongo-secondary-down`)
- [x] "primary down" passes with orders accepted again within 30 seconds (`mongo-primary-down`: the wait step took 10.9 s, the election is real because `stop` is a kill)
- [x] "broker restart" passes with no `order.placed` message lost (`broker-restart`: the message from before and the one taken while the broker was down are both on the topic afterwards)
- [x] "payments API returns 500" passes with the order held for retry and charged once the API recovers (`payments-500`: held, still held after the first retry, paid after `restore`, exactly one POST /v1/charges answered 201)
- [x] After each, `sim status` shows every service healthy and no fault left active (three runs in a row, then `sim status`: "at the end of the last run: 10 services, all healthy; no active faults")
- [ ] A run with the network on against a stand-in "real" payments service lists the one planted difference: **not run live by me** (an `--online` command is the owner's). Covered by tests on the fake docker, and by a live probe of the pieces with plain `docker` commands: see "The owner's live check"

## The four failure scenarios, three runs in a row

Prepared copy of `examples/orders`, `phaseproof sim run mongo-secondary-down mongo-primary-down broker-restart payments-500`, Docker Desktop 24.0.2 on this Mac, warm layer cache. Seconds of step time per scenario (sum of the steps' own times, from the run record):

```
run 1  84 s wall  broker-restart 5 s | mongo-primary-down 16 s | mongo-secondary-down 2 s | payments-500 14 s   all ok, sealed at both ends
run 2  85 s wall  broker-restart 5 s | mongo-primary-down 16 s | mongo-secondary-down 3 s | payments-500 13 s   all ok, sealed at both ends
run 3             broker-restart 5 s | mongo-primary-down 17 s | mongo-secondary-down 6 s | payments-500 14 s   all ok, sealed at both ends
sim status        no simulation is running ... at the end of the last run: 10 services, all healthy; no active faults
```

Run 3 was moved to the background by the tool after 180 s with the other two, so its wall time was not printed. The first runs before the final code (stop as `docker stop`, then as `kill`) also passed; see "What the checks caught".

Other faults, tried once live in a scenario that was not kept: `pause`/`resume` of a secondary, `disconnect`/`connect` of a secondary (the seal check after `connect` passed and the replica set came back with three healthy members), `drop` of the payments connection (held, then charged once after `restore`), and `slow` (the app's 2 s timeout fired on a 5 s answer, the order was held, and after `restore` the mock answered POST /v1/charges in under 200 ms: the `run` step uses `curl --max-time 0.2`, exit 0). `payments-slow` is kept as a fifth example scenario for that check.

## What the probes showed, and what the code does about it

Every fault was tried once against the pinned images before the code was written, and the fake in `tests/sim-faults.test.mjs` is made to behave the same way.

- **A plain `docker network connect` drops the service name.** After `disconnect` and a plain `connect`, `mongo3` no longer resolved from `mongo1` (`getent hosts mongo3` empty), and the container's address changed. `connect` therefore passes `--alias <service>` and `--alias <container name>`, taken from the container before it was disconnected, and then inspects it: exactly one network, the sealed one, the service name among its aliases, and `judgeNow` still says sealed. The fake models the missing alias, and a test fails if `--alias` is dropped.
- **`docker stop` of a MongoDB member is not a crash.** `docker stop -t 2` let the primary step down during the grace period, so the next order was accepted 200 ms after the stop returned and the scenario passed without testing an election. `stop` is now `docker kill`: the primary-down wait took 10.9 s, the election timeout. Redpanda killed this way recovers its log: the message from before the kill is still on the topic.
- **After a disconnect `NetworkMode` still names the sealed network** while `Networks` is empty. The seal check reads `Networks`, so a disconnected service is "attached to no network" until `connect` puts it back, and the check after `connect` is what the task asks for.
- **A paused container reports unhealthy at once**; the replica set still showed the member healthy for about ten seconds (heartbeat timeout), so a recipe that pauses must wait longer than that.
- **WireMock 3.13.2:** a mapping with `fixedDelayMilliseconds` delays only its answer; `status` only gives the code; `fault: CONNECTION_RESET_BY_PEER` gives curl exit 56. A mapping with an id of our own is removed with `DELETE /__admin/mappings/<id>` (200; a second delete is 404, treated as gone). The journal lists newest first, a fault entry shows `response.status` 200 with a `fault` field, and for a proxied call `response.status` is the real answer's (`responseDefinition.status` is not). The code reads `response`, sorts by `loggedDate`, and `called … status` skips fault entries.
- **WireMock `--proxy-all <url>`** with no mappings mounted passes every call on and journals the real answer (the stand-in's body and status), including the request headers, which is why headers are never read (see the secret test).

## What the checks caught

- **`payments-500` would have passed for the wrong reason.** The example's mock answered `GET /v1/charges/{id}` with a 200 "succeeded" for every id. On the first retry the app looks the charge up, was told it existed, and marked the order paid without ever posting a charge. The scenario's own check ("exactly one POST answered 201") exposed it. The mock now answers 404 for a charge that was never made, like the real API, which makes a retry charge for real. This is a change to the example's mock, listed below. The error fault covers the whole API (`/v1`, GET and POST), because a fault on the POST alone is bypassed the same way.
- **The primary-down scenario passed too easily with `docker stop`** (above).
- **A wait could pass after its limit.** Each try of a `wait` ran with the default 30 s request timeout, so a success at 35 s of a 30 s wait counted. Each try now gets the time left, and a late success is a failure. Tested with a server that answers after 3 s against `within: 1`.

## Decisions

- **`stop` is a kill, `pause` is a freeze, and each recipe says which it uses and why** in its `why`. A mock is never stopped: slow, error and drop are mapping changes through its admin API, removed in cleanup.
- **Faults are undone before the `cleanup` steps, per scenario, in reverse order**, on pass, fail, throw and interrupt. The interrupt handler is the one `runOnce` already registers before anything starts: it undoes the faults and then removes the containers (undo needs the containers). `start` is only accepted for a service this run stopped, and likewise `resume` and `connect`, so no step can make a fault it cannot undo. The undo uses only synchronous docker calls so the signal handler stays synchronous.
- **The active list is a file** (`.phaseproof/runs/sim-faults.json`), written before the docker command runs and removed when the fault ends, so a run killed with SIGKILL leaves it behind for `sim status` and `sim run` to find. `sim down` clears it. The run record (`runs/sim/<run>.json`) holds each fault with its start and end times and who ended it (`step`, `cleanup`, `error`, `interrupt`).
- **The service of a `fault` may be a `{{reference}}`**, only for that key, so a scenario can stop whichever MongoDB member is the primary now (the run decides, mongo-init does not). The name is trimmed and checked against `sim.json` at run time.
- **`sim status` after a run:** `runOnce` saves what every service looked like before it tears the simulation down, and `sim status` prints it when nothing is running ("at the end of the last run: 10 services, all healthy; no active faults"). "Nothing is running" alone is never shown as "healthy".
- **Online recording.** The scope says the mocks are dropped, and then nothing would record what the real API answered. With `--online` each mock service stays, with no stubs mounted and `--proxy-all <real address>`, so it forwards every call and its journal is what drift reads. The app is configured the same way as in a sealed run. The internal flag is dropped from the networks. The real address is read from the variable named in `mocks.<api>.env` of `sim.json` (the one the app reads) in the owner's environment, refused when unset, not http(s), or carrying a user name, password, query or fragment, because every address is printed and recorded. Keys reach the app the way they always do, through its own environment as compose resolves it, and the compose model that holds them (`cache/phase-NN-sim.compose.json`) is written 0600 and removed when an online run ends, on pass, fail and interrupt.
- **What a run keeps for drift:** after each scenario, per mock, method, path without its query, status (or the fault) and the two JSON bodies, after the same `scrub` as step results; bodies over 64 KB are skipped. Never a header, cookie or query. Written under `cache/sim/<run>/<scenario>/calls-<api>.json` and hashed into the record, so drift refuses a file changed after the run.
- **Drift pairs** calls by method and path with UUID and long hex ids left out, n-th occurrence of each, scenario by scenario, between the latest sealed run (seal good at the end) and the latest online run. It compares the answer's status (or fault) and body, field by field, with the noise rules by scenario and field name (`ignore` drops the field, `any-id` and `sort` tidy it). It prints one line per call and a count, and notes the scenarios the last sealed run did not run. A call one run made and the other did not is a difference. It never changes anything.
- **Owner-only list.** `tests/owner-only.test.mjs` pins `OWNER_ONLY` at four actions and I may not edit it, and putting a bare `sim` there would make the word rule refuse `sim status`. `sim run --online` and `sim up --online` are in a second list, `ONLINE_ONLY`, in `scripts/lib/owner.mjs`; the hook checks both, the word rule refuses `--online` after `phaseproof`, and the command refuses without a real terminal (the script path too, since there is no skill to carry it). It is not refused when the spelling is hidden on purpose (alias, variable, glob, copy, faked terminal, importing the module): the same stated limit as the other owner-only actions. Recorded in ADR 0007. This is a departure from "one list in one file".

## Differences from the scope

- **The stand-in returns `amount`, the mock returns `amount_cents`**, not the other way round as the task text says: the example's mock has always answered `amount_cents` (it is what the OpenAPI example says), so changing the stand-in is the only change that does not touch a signed mock. The one difference drift reports is the same field pair.
- **Changed the example's payments mock** (`get-v1-charges-id.json`: 404 instead of 200), and added noise rules to `examples/orders/sim/sim.json` for the captures of the new scenarios. `payments-slow` is a fifth example scenario, kept for the task 2 check.
- **Earlier tests edited, both release pins:** `tests/sim-release.test.mjs` (version 0.17.0; and the changelog entry index `[3]` to `[4]`, because the changelog has one more entry above the one it reads). Nothing else.
- **The live `--online` check is not run.** I am the agent: an `--online` command from here is refused by the hook, and I did not work around it (no library call into a live online run either). What I did run: the headless refusal (below), the unit and fake-docker tests of the whole online path, a static check that `docker compose` accepts the rewritten model, and a live probe with plain docker commands of a recorder in front of a stand-in container and a sealed-style mock, feeding the real journals to the drift code (below).
- **`sim compare` includes the failure scenarios** when no names are given, like every scenario in `sim/scenarios/`. Their captures have noise rules so they are not noisy; they are slow (the election). Name the scenarios to compare fewer.

## The owner's live check (not run by me)

On a machine with Docker, in a prepared copy of `examples/orders` (`node tests/e2e/prepare-example.mjs orders`, then `cd` into it), with a stand-in "real" payments service on an ordinary network:

```
docker run -d --name ppx-standin -p 127.0.0.1:4999:8080 wiremock/wiremock:3.13.2
curl -s -o /dev/null -X POST -H 'Content-Type: application/json' http://127.0.0.1:4999/__admin/mappings -d '{"request":{"method":"POST","urlPath":"/v1/charges"},"response":{"status":201,"headers":{"Content-Type":"application/json"},"jsonBody":{"id":"ch_example","order_id":"example","amount":1001,"currency":"USD","status":"succeeded"}}}'
phaseproof sim run order-placed
PAYMENTS_URL=http://host.docker.internal:4999 phaseproof sim run --online order-placed
phaseproof sim drift
docker rm -f -v ppx-standin
```

(On Docker Desktop the run's containers reach the stand-in at `host.docker.internal`. On Linux use the host's address on the docker bridge.) The online command must print, before anything starts:

```
sim --online: the mocks are off and the network is on. The app is configured to call:
  payments  http://host.docker.internal:4999
with the network on, these containers can reach anything this machine can. Nothing limits them to the addresses above.
The run is recorded as not sealed and is never proof. Requests carry the keys your environment gives the app.
Type yes to start:
```

and after `yes` it builds, runs `order-placed` (all ok), and ends with `network: ON, not sealed. This run is never proof.` and a record line saying not sealed. `phaseproof sim drift` must then print one call line and the count:

```
drift: sealed run phase-01-after-… against online run phase-01-online-…
  order-placed  payments  POST /v1/charges: differs: amount_cents is only in the mock; amount is only in the real API
1 call compared, 1 differ. Nothing was changed: ...
```

Typed without a real terminal (a pipe, a script, an agent) the command refuses. A run with `PAYMENTS_URL` unset refuses with "PAYMENTS_URL is not set to an address in your environment".

## Verification transcript

Docker on this Mac hangs behind the keychain credential helper, so every Docker command used a throwaway `DOCKER_CONFIG` with a link to `~/.docker/cli-plugins`. Only compose projects named `pp-sim-<8 hex>` of my own prepared copies and containers named `ppx-*` were created and removed; the containers and volume of other sessions were left alone.

Headless refusal, in a prepared copy with `PAYMENTS_URL` unset and nothing listening, `claude -p` with `--plugin-dir` on this working tree and Bash pre-approved so that only the hook could stop it:

```
phaseproof: sim run --online belongs to the owner: it sends real requests with real keys. Ask them to type `phaseproof sim run --online` in their own terminal.
```

The drift code on real journals (a sealed-style WireMock with the example's stubs, and a `--proxy-all` recorder in front of a stand-in that answers `amount`, each sent the same POST /v1/charges with a planted `Authorization` header, `x-api-key` and `?api_key=` query):

```
order-placed  payments  POST /v1/charges: differs: amount_cents is only in the mock; amount is only in the real API
secret kept in the calls: false
```

Headless `/phaseproof:simulate` (task 5's check), `claude -p` with `--plugin-dir` on this tree, in a prepared copy of `examples/orders` whose five failure scenarios had been deleted (committed): it wrote `sim/scenarios/mongo-secondary-down.json` and `payments-500.json`, each with a `title` that is one sentence of the wanted behaviour, ran `phaseproof sim run` on the two, and reported "2 scenarios, 19 steps, all ok", sealed at both ends, no fault left active, a sentence per scenario in plain words. It also removed five noise rules in `sim/sim.json` that named the deleted scenarios (without that edit the run refuses to start), which is the right thing to do. Its closing advice told the owner to run `sim run --online payments-500`; a scenario with a fault step does not run online, so the skill now says to name scenarios that call the API in the normal way.

## Fix round 1 (code review)

- **Wording of the `--online` refusal** (ADR 0007, README, PRIVACY, CHANGELOG, this file): says what is refused (plain spellings, no real terminal) and what is not (a hidden spelling), and why it matters less. `main()` no longer lets an `io` argument stand in for the terminal, the prompt or the environment on the online path: it checks the real terminal and passes only that on. The tests call `onlineSetup` and `runOnce` instead. No pinned test needed a change.
- **Keys on disk:** the compose model is written 0600 from the first byte (created with mode, after removing any old file), `teardown` removes it, so every path that tears down does (pass, fail, throw, SIGINT/SIGTERM through the guards registered before the write), and so does `sim down`. Tested: the mode when `docker compose create` first reads it, a failed up, an interrupt, `sim down`.
- **Quadratic drift:** the call grouping pushed into the existing array; the spread into `push` is gone. 40,000 calls pair in well under 5 s, and a ~1 MB journal is kept in well under 5 s. No other spread, `some` or `find` runs inside a loop over journal input in `drift.mjs` or `faults.mjs`.
- **Minors:** a note names both commits and `sim/` hashes when the runs differ; a noise rule applies to the capture named after the API and a top-level field only; `sim up --online` is named when it was the one refused; `sim status` says "interrupted" for a cut-off run.
- **The stateful charges mapping: not done, wording changed.** A WireMock scenario state is global to the mock and not per charge id, and a slow or dropped fault answers from its own priority-1 mapping, so the base stub never runs and the state never changes. The scenarios and recipes now claim only that the order is held and then paid (`payments-500` alone proves one successful charge), and say the mock cannot prove the app looks a charge up.

## Fix round 2

- **SIGHUP** (closing the terminal) is in every guard beside SIGINT and SIGTERM, exit 129: faults undone, containers and compose model removed, worktree removed, run marked interrupted. Tested for all three signals.
- `markInterrupted` stamps only a record carrying this run's id. The compose model is written 0600 from the first byte on the sealed path too.
- The slow scenario proves held then paid, not one charge: a live run showed the slow call completing at the vendor (200) after the app gave up, then a 201 on the retry. The example app can charge twice with a slow vendor; noted in `examples/README.md`, behaviour not changed.

## Fix rounds 3 and 4: one owner for the cleanup after a signal

- `scripts/lib/sim/signals.mjs` is the only code that listens for SIGINT, SIGTERM and SIGHUP (a test greps for it). Each layer registers steps by phase: keys (the compose model), abort (in-flight docker calls, then wait for them to settle, at most 5 s), faults, stamp (the run's own record "interrupted"), teardown by compose project label, worktree. On the first signal the registry runs them in that order, prints one line on stderr (none on SIGHUP), exits 130/129/143, and ignores repeats until then. Listeners are removed only when the last step is taken back, never during cleanup.
- The main path never cleans up after a signal: every long await goes through `settle`, which waits for the registry (which exits the process) instead of letting `fail()`, a refusal or a `finally` run. In a test, where `process.exit` is replaced, `settle` is released after the registry finishes.
- `simUp` writes a provisional record with its run id at the start, so an interrupt stamps the right run.
- Tested by sending real signals, twice each, to the real `sim up`, `sim run` (during create and during a scenario) and `sim compare` (during the before build) in a child process with the sim tests' fake docker (`tests/fixtures/cli-child.mjs`; create still finishes after the signal): exit 130/129, compose model gone, record stamped, containers removed after the create settled, no worktree left, nothing on stdout after the signal. `--online` needs a terminal, so these run the sealed commands; the online path is the same `simUp` and registry, and a test checks no other file installs a listener. Skipped on Windows with the reason. Not done: a real pty-close check with `script`.

## Fix round 5: what the cleanup waits for

- A tracked docker call is over only when the child process has closed. `spawn`'s own `signal` option reports an error at once, so abort is now ours: SIGTERM, then SIGKILL after 2 s. After the teardown by label the registry waits 1.5 s and tears down again, because the daemon can finish a create after the program that sent it is gone; if the second look still finds containers, the message says how many and to run `sim down`, instead of "removed".
- The step runner stops at the registry before each step and after each await (including `wait` and `receive` polls), writes nothing once interrupted (all scenario output goes through one function), and a request step is a tracked fetch aborted by the registry's signal.
- Tests that failed before the fix and pass after: the real CLI with a real `docker` program on PATH (`tests/fixtures/fake-docker.mjs`) whose create, on TERM, waits 1 s and then makes its container (the container is swept, the message is honest, SIGINT and SIGHUP); a slow `run` step with a following step (no output after the signal, the next step's exec never logged). The "message cannot be written" test is back, against the registry.

## Fix round 6: Ctrl-C reaches the docker children, and a signal that arrives while the main path runs

- Every docker child, sync and async, is started in its own process group on POSIX (Windows keeps the shared console, and this is not tested there), so a terminal Ctrl-C reaches phaseproof and not the `ps` it is reading. Every docker call whose output is read (`ps`, `inspect`, the network and volume lists, the teardown's lists) now checks its exit status, tries once more, and fails loudly instead of reading "nothing there". `fail()` says "N containers could not be removed" instead of "Everything was removed" when a look afterwards still finds some.
- The registry's listeners and steps stay until the main path has yielded to the event loop (`checkpoint`), so a signal that arrived while it ran without yielding is handled, with the steps still registered, before the run finishes or a `finally` unregisters anything. Unregistering removes the listeners one turn later, and never while a signal is pending.
- Every async docker call (exec, probe, pull included) is stopped by the registry's signal by default, so the SIGTERM then SIGKILL reaches them and they are waited for.
- Tests, each failing before the fix and passing after: the real CLI in its own process group with a real `docker` on PATH that exits 130 with empty output on SIGINT (Ctrl-C to the group just after create returned; Ctrl-C repeated over the teardown's `ps` and the sweep's), and a self-sent SIGINT during the end-of-run `rm -f` of a normal `sim run`.

## Fix round 7: kills take the whole group

- Docker Desktop's `docker` is a launcher; its children share its group. Every kill (timeout, too-large, registry abort, the later SIGKILL) now signals the group (`process.kill(-pid)`, ESRCH ignored; Windows signals the one process as before), the sync call kills the group after a timeout, and an async call settles on `exit` plus 1.5 s if a leftover worker still holds the pipes. Tested with a fake `docker` launcher whose worker ignores TERM and INT and holds stdout: after an interrupt and after a timeout the worker is dead (both failed before the fix).
- `network X not found` (Docker 24) counts as a missing network; a failed `finally` teardown no longer skips removing the base worktree; `sim status` names a compose model left on disk and every run removes a stale one. The README has the two known limits.

## CI fixes after the push

- The Windows failure was the docs test reading `CHANGELOG.md` with `\r\n`; both `read` helpers in `tests/sim-drift.test.mjs` now normalise line endings (no other test of this phase reads a text file by its line breaks).
- The Ubuntu `order-placed` failure ("a partition row was not in the expected form", step 3, the first read after the topic was made) did not reproduce on Docker Desktop in two real runs and a 200-read race at the topic's creation. The two causes I could find in this phase's code are fixed regardless: the 1.5 s bound after `exit` applied to every call and now only to a call whose group was killed (the late-output test failed before), and a partition row that is not ready while the topic is being made no longer ends the step at once: `receive` looks again until its limit and the message now shows the row. The strict reading is unchanged, and still fails at once before the scenario starts. If CI still fails, the message now says which row rpk printed.

## Node 20 fixes

- A journal body nested deeper than 64, or over 64 KB, is not kept: depth is counted over the text, never by recursion. `redact` (and so `scrub`) replaces anything deeper than 64 with `<too deep>`, so no walk of a parsed body can overflow the stack, whatever its depth (tested at 100,000).
- The request step now owns one `AbortController` for the whole call, with its own timer and the registry's signal, and waits at most 300 ms for the fetch after an abort. `AbortSignal.timeout` and `AbortSignal.any` are held weakly on Node 20 and can lose the abort (the intermittent 3 s wait on CI; I could not make it fail locally on Node 20.19, 20 of 20 passed before and after).

## Tests and budget

- `npm test`: 855 tests, 852 pass, 3 skipped (as before the phase: 792 and 789), green three times in a row.
- The locked tests, `node --test tests/sim-faults.test.mjs tests/sim-drift.test.mjs`: 63 tests, green five times in a row.
- Budget as `measure()` counts it against `0b81cc0`: 2,140 lines in 34 files (limit 3,000 and 45).

## Notes for later phases

- A failure scenario's pass says the system did what its first sentence says; phase 11's report should list them as "failures tested" with that sentence.
- `sim compare` plays every scenario in the folder. If the failure scenarios make a compare too slow, give compare a way to skip scenarios that contain a `fault` step.
- The drift pairing uses the order of calls inside one scenario and one API. A scenario whose call order is not stable (parallel requests) will show unpaired calls; make the scenario sequential.
