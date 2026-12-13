# Phase 09 tasks

Checks that say "a prepared copy" use `tests/e2e/prepare-example.mjs` from phase 06.

## 1 · The fault step

- [x] `scripts/lib/sim/faults.mjs`: `stop`, `start`, `pause`, `resume` a service; `disconnect` and `connect` a service from the sealed network
- [x] Each fault is written to the run's record when it starts and when it ends
- [x] Cleanup undoes every fault the scenario started, in reverse order, whether the scenario passed or failed or was interrupted
- [x] `sim status` lists active faults; `sim run` refuses to start while one is active and says how to clear it (`sim down`)
- [x] The seal check runs again after a `connect`, so reconnecting cannot leave a service on the wrong network

**Check:** `node --test tests/sim-faults.test.mjs` passes against the fake `docker`: each fault issues the expected command; a scenario that fails after `stop` still issues `start`; an interrupted run leaves no fault recorded as active; and a `connect` is followed by an inspect.

## 2 · Faults in a mock

- [x] Mock faults: for one stub, a fixed delay, an error status, or a dropped connection, set through the mock's admin API and removed in cleanup
- [x] `sim status` lists a mock fault as active until it is removed

**Check:** In a prepared copy of `examples/orders` with the simulation up: a scenario that makes the payments mock answer in 5 seconds sees the app's 2 second timeout fire and the order held for retry, and after the scenario the mock answers in under 200 ms again.

## 3 · Recipes and the example's failure scenarios

- [x] `templates/scenarios/`: replica-down, primary-down, broker-restart, api-slow, api-error, connection-dropped. Each opens with the sentence that states the wanted behaviour and a note on `stop` against `pause`
- [x] `examples/orders/sim/scenarios/`: the four failure scenarios named in "Done when", adapted from the recipes
- [x] Each failure scenario ends by checking that the system is whole again: replica set has three healthy members, the broker has its topic, no order is stuck

**Check:** On a machine with Docker, in a prepared copy of `examples/orders`: `phaseproof sim run mongo-secondary-down mongo-primary-down broker-restart payments-500` passes all four, three times in a row, and afterwards `sim status` reports every service healthy and no active faults.

## 4 · Network on, and drift

- [x] Add `sim run --online` and `sim up --online` to the owner-only list
- [x] Online: the overlay drops the mocks and the internal flag, the app's API addresses come from the owner's environment, and the run is recorded as not sealed, with the addresses the app was configured to call
- [x] The run prints, before it starts, those addresses and the sentence "with the network on, these containers can reach anything this machine can", and waits for the owner to confirm
- [x] `scripts/lib/sim/drift.mjs`: pair each call to an outside API in the last sealed run with the same call in the last online run; compare status, and the shape and values of the body, under the noise rules
- [x] `phaseproof sim drift` prints one line per call: same, or what differs

**Check:** `node --test tests/sim-drift.test.mjs` passes on recorded runs. On a machine with Docker, with a stand-in payments container that returns `amount_cents` where the mock returns `amount`: `phaseproof sim run --online` typed in a terminal completes and is recorded as not sealed, `phaseproof sim drift` reports that one field and nothing else, and the same `--online` command from headless Claude Code is refused.

## 5 · The skill, and telling users

- [x] `skills/simulate/SKILL.md`, third part: choose recipes from the stack map (a replica set gets the two database recipes, a broker gets restart, each outside API gets slow and erroring); ask the owner one question per failure whose wanted behaviour the code does not show
- [x] The skill never runs online. It tells the owner the command when drift is worth checking
- [x] README and PRIVACY.md: an online run sends real requests to the addresses in the owner's environment, and only when the owner starts it
- [x] CHANGELOG 0.17.0

**Check:** In a prepared copy of `examples/orders` with its failure scenarios deleted: `/phaseproof:simulate` with headless Claude Code writes a scenario for the replica set and one for the payments API, each opening with a sentence about the wanted behaviour, and `phaseproof sim run` reports a result for each.

## Traps in this phase

- Killing a MongoDB primary while two members remain still elects a new one. Killing it with one member left does not. The example uses three members so both scenarios mean something.
- An application's database driver decides how long a failover takes to notice. The 30 second limit is for the example; a recipe states its limit as a number the owner should set.
- `docker pause` on a broker makes clients hang until their own timeouts fire. A scenario that pauses must have a wait limit longer than that timeout, or it fails for the wrong reason.
- A fault left active poisons every later run. Cleanup on interrupt is tested, not assumed.
- Online runs use the owner's real keys from their environment. The run record must not store request headers; this phase's drift test plants a key in a header and checks it reaches no file.
- Disconnecting a container from its only network and reconnecting it can change its address. Services must find each other by name.
