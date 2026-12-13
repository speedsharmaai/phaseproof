# Phase 09 - failures on purpose, and the network switch

**Goal:** The system is pushed through the bad days production will eventually bring (a database replica down, a broker restarting, a vendor slow or erroring), and the owner can run the same scenarios with the network on to see where a mock has drifted from the real API.

**Done when:** In a prepared copy of `examples/orders`: the "MongoDB secondary down" scenario passes with 5 of 5 orders accepted during the outage; "primary down" passes with orders accepted again within 30 seconds; "broker restart" passes with no `order.placed` message lost; "payments API returns 500" passes with the order held for retry and charged once the API recovers; after each, `sim status` shows every service healthy and no fault left active; and a run with the network on against a stand-in "real" payments service lists the one planted difference between it and the mock.

## Who this is for

The on-call engineer and whoever signs off a release. Today "what happens if the replica goes down during this?" is answered by guessing. After this phase it is answered by a scenario that did it.

## In scope

| Item | Notes |
|---|---|
| Step: fault | Stop, start, pause or resume a service; disconnect one service from the sealed network and reconnect it |
| Mock faults | Make one outside API slow, erroring, or dropping the connection for the rest of a scenario, then restore it |
| Faults always end | Every fault is undone in cleanup even when the scenario fails. `sim status` lists any fault still active, and `sim run` refuses to start with one |
| Recipes | Ready scenarios the skill adapts: replica down, primary down and election, broker restart, outside API slow, outside API erroring, connection dropped mid-request |
| The behaviour comes first | A failure scenario opens with one sentence saying what the owner wants to happen ("orders are still accepted while one replica is down"). The steps only prove it |
| `phaseproof sim run --online` | Owner-only. Runs the scenarios with the mocks off and the network on, against the real or sandbox APIs the owner's environment points at. Before it starts it prints the addresses the app is configured to call and says plainly that nothing limits the containers to those addresses |
| Drift | `phaseproof sim drift` compares what the mocks answered in the last sealed run with what the real APIs answered in the last online run, call by call, using the same noise rules |
| An online run is never proof | It is recorded as not sealed. Nothing in a later phase accepts it |
| `/phaseproof:simulate` skill, part 3 | Picks the recipes that match the stack map and adapts them; asks the owner what the system should do in each failure when the code does not make it obvious |

## Out of scope

- Random or exhaustive fault exploration. Faults are the ones a scenario names.
- Delay and packet loss on a single connection. That needs a proxy container such as Toxiproxy; stopping, pausing and disconnecting a service, and slow or broken answers from a mock, cover every recipe here. Later, if a scenario someone needs cannot be written without it.
- Failures of the host machine, disk full, clock skew.
- Running online without the owner. The agent cannot start it.
- Fixing the app when a failure scenario shows it misbehaves. That is a finding for the owner and a phase of its own.

**Removes tests:** none

**Locked tests:** tests/sim-faults.test.mjs, tests/sim-drift.test.mjs

**Gate runs:** node --test tests/sim-faults.test.mjs tests/sim-drift.test.mjs

**Budget:** 3,000 lines, 42 files (code and tests together, as phaseproof counts them; re-set when the phase started, from 600 and 18, because tests have run about twice the code in phases 01 to 08 and phase 08 alone used 2,373 lines in 37 files)

## Decisions

- Faults are done with Docker itself (stop, pause, disconnect) and with the mock's own slow and broken responses. No extra container.
- `stop` means "dead dependency" and `pause` means "hung dependency". A paused process keeps its connections open and answers nothing, which is a different failure from a crash. Each recipe says which it uses and why.
- A failure scenario that fails is not a bug in phaseproof. It is the result. The run says "the system did not do what the scenario's first sentence says", and the report in phase 11 shows it under failures tested.
- `--online` joins the owner-only list. It sends real requests to real services with real keys, so it is typed by the owner in their terminal and refused from the agent's shell. With the network on there is no seal: the containers can reach anything the machine can. phaseproof prints that before the run and records the run as not sealed; it does not pretend to restrict it. See `docs/decisions/0007-owner-only-actions-on-every-host.md`.
- Drift is reported, never applied. When the real API has changed, the mock is a signed file; the owner decides whether to update it and approves again.
- The stand-in "real" service used in this phase's check is a second container on an ordinary network that answers slightly differently from the mock. No test here talks to an actual vendor.
