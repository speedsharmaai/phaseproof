# Phase 08 tasks

Checks that say "a prepared copy" use `tests/e2e/prepare-example.mjs` from phase 06.

## 1 · Scenario format

- [x] `templates/scenario.json` with one worked example, and `templates/scenarios-README.md` explaining each step kind in a few lines with an example
- [x] `scripts/lib/sim/scenario.mjs`: read and check a scenario. Unknown step kinds, a wait without a limit, a fixed sleep and a capture name used twice are each refused with the file and step number
- [x] Every scenario needs a `title`, a `why`, and `manual`: the steps a person follows to check the same thing by hand, in plain words. Every step needs a plain sentence in `says`
- [x] `templates/scenarios/rabbitmq-roundtrip.json`: publish and read back one message using the run step and the tool inside the RabbitMQ container

**Check:** `node --test tests/sim-scenarios.test.mjs` passes its format cases: 13 bad scenarios are each refused with the expected message (one of them has no `manual`), and the worked example is accepted.

## 2 · The runner

- [x] `scripts/lib/sim/run.mjs`: run steps in order, stop a scenario at its first failed step, always run its `cleanup` steps
- [x] Request step: method, path, headers, body; expectations on status, on fields of a JSON body and on headers
- [x] Run step: `docker compose exec` into a service; expectations on exit code and on output; a clear message when the tool is not in that image
- [x] Message steps for Kafka, built on the run step. A wait-for subscribes before the step that triggers the message runs
- [x] Called step: read the mock's journal and count matching requests. The journal is reset between scenarios
- [x] Wait step: poll a request or a command until its expectation holds or the limit passes

**Check:** `node --test tests/sim-scenarios.test.mjs` passes its runner cases against the fake `docker` and a local test server: each step kind passes and fails as expected, a failed step stops its scenario, and cleanup steps run after a failure. In the Ubuntu job with Docker, the RabbitMQ template passes against a bare RabbitMQ container.

## 3 · A run tied to its code and its images

- [x] `phaseproof sim run [--ref base|head] [name...]`: take the code fingerprint, build the images, bring the simulation up with the seal check, run the scenarios, run the seal check again, bring it down, take the fingerprint again
- [x] `--ref base`: check the approval's base commit out into a temporary git worktree, build and run there with the current `sim/`, remove the worktree even when the run fails
- [x] `--before-image <service>=<image>`: use an existing image for that service in the "before" run instead of building. Refuse an image that is not present locally, and record its id
- [x] One small result file per run under `.phaseproof/runs/sim/`, which is committed: ref, how the before image was obtained, fingerprints before and after, image ids, both seal results, and for each step its start, duration, outcome and a hash of what it saw. No response bodies, no message contents, no headers
- [x] What each step saw goes to `.phaseproof/cache/sim/<run>/`, which is kept out of git, after the project's secrets have been replaced using the redaction from phase 07. Compare and the later report read it from there and check it against the hash in the record
- [x] A run whose fingerprint or seal changed while it ran is recorded as such
- [x] A phase with no approval yet runs `head` only and says so

**Check:** On a machine with Docker, in a prepared copy of `examples/orders`: `phaseproof sim run order-placed` prints 6 steps, all ok, the step details in `cache/` hold the outbound message with the order id from the request step, the committed result file holds two equal fingerprints, two passing seal results, the image ids and no message body, and a secret planted in the app's response appears in neither. Editing one source line while the run is in progress produces a record marked "code changed during the run". Afterwards `git worktree list` shows no leftover worktree.

## 4 · Compare the two images

- [x] `scripts/lib/sim/compare.mjs`: pair captures by scenario and name, apply the noise rules, report same, changed or noisy
- [x] Noise rules in `sim.json`: ignore a field, treat a field as "any id", sort a list by a key. A rule must name one capture and one field; a rule over a whole capture is refused
- [x] The stability pass: run "before" twice before comparing with "after"
- [x] `**Changes behaviour:**` in scope.md, read like the other scope lines and part of the approved scope
- [x] `phaseproof sim compare [--before-image ...]` exits non-zero on a changed scenario that is not listed, a listed one that did not change, a noisy capture, or an unsealed run. It prints each difference as "before" and "after", field by field
- [x] `examples/orders/sim/scenarios/`: 8 scenarios. Only "order total" captures an amount. The other seven capture ids, statuses and counts and never an amount: order placed, order read back, repeated key charges once, message published, charge called once, held when payments fail, health
- [x] `prepare-example` gains `--changes <scenario>`, which writes that name under `**Changes behaviour:**` in the prepared phase's scope before approving

**Check:** `node --test tests/sim-compare.test.mjs` passes. On a machine with Docker, in a prepared copy of `examples/orders` made with the rounding patch and `--changes order-total`: `phaseproof sim compare` exits 0 and prints `order-total: changed  before 10.01  after 10.02` and 7 scenarios unchanged. After tagging the before image as `orders:before` and running `phaseproof sim compare --before-image app=orders:before`, the output is the same.

## 5 · The line, measured

- [x] `tests/e2e/compare-timing.mjs`: make a prepared copy of `examples/orders` with the rounding patch and `--changes order-total`, remove the example's built images, and time `phaseproof sim compare`. Then run it four more times without removing images
- [x] Write each run's time and result into `phases/phase-08-scenarios-and-compare/progress.md`

This comes before signing and the skill on purpose. If the line is missed, the work stops here and nothing after it has been built for nothing.

**Check:** `progress.md` shows 5 runs. Every one is sealed at both ends, reports the one planted change, and reports nothing noisy. The first, with no images built, took under 10 minutes. If any of this fails, stop and take it to the owner, as `phases/README.md` says.

## 6 · Signing the simulation

- [x] Read `**Proof:**` from scope.md. Only `required` and `none` are accepted
- [x] With `required` and no approval yet: the hook allows writes under `sim/` that are inside the project, to a real file, with no symlink in the path. Nothing else about closed code changes
- [x] `scripts/lib/sim/overlay-rules.mjs`: read the merged compose configuration and refuse an overlay that changes the build of a service the project defines, or mounts anything over a service built from the repo. Refusals name the service and the key
- [x] `approve`: run those rules; hash every file under `sim/` into the approval; record the full path of `docker`, the endpoint it resolves to and the daemon's own id as `docker info` reports them; print "Proof required. Signed N files under sim/", the per-service summary of the overlay, and the `docker` it recorded. Refuse when `sim/` is missing or has no scenario
- [x] After approval: the hook refuses file-tool writes under `sim/`; `scopeChanged` covers the `sim/` hash, so a change by shell closes code and the gate, and the message names the file
- [x] In a phase with proof required, `sim run` uses the recorded `docker` path and refuses when the endpoint or the daemon's id differs from the record
- [x] Without `**Proof:** required`, `sim/` behaves as ordinary code, as in phase 07

**Check:** `node --test tests/sim-signed.test.mjs` passes: before approval with proof required, a write to `sim/scenarios/new.json` is allowed and a write to `src/a.js` is refused; after approval a write to `sim/sim.json` is refused; a noise rule appended to `sim.json` by a shell command makes `status` show the approval as stale and name `sim/sim.json`; a symlink under `sim/` pointing at `src/` is refused; an overlay that sets a new build context for the app is refused at approval, naming the service; a different `docker` first on PATH is not used; a run against a daemon with another id is refused; and a phase without the line treats `sim/` exactly as `src/`.

## 7 · The skill writes scenarios, and telling users

- [x] `skills/simulate/SKILL.md`, second part: one scenario per behaviour in the phase's "Done when", one per inbound and outbound message flow in the stack map, each with its `manual` steps
- [x] In a phase with proof required, the skill writes the scenarios while planning, before approval, and adds the scenarios the phase is meant to change under `**Changes behaviour:**`
- [x] On a noisy capture the skill proposes the narrowest noise rule and shows it to the owner; after approval it cannot add one, and says the owner has to approve again
- [x] The code reviewer's brief gains a paragraph: read the scenarios, the noise rules and the overlay, and call out any scenario that would pass no matter what the code did
- [x] The doc reviewer's brief gains a line: when the scope says proof is required, the scenarios are part of the plan and are reviewed with it
- [x] README and PRIVACY.md: `sim run` builds images, with the network on, and creates and removes a temporary git worktree; the run records it writes and what is kept out of git; that the seal is checked at the start and end of a run and not in between; and which `docker` details an approval records and which it cannot (the limits page names a changed Docker context, a changed Docker config folder and a stand-in compose plugin)
- [x] CHANGELOG 0.16.0

**Check:** In a prepared copy of `examples/orders` with its scenarios deleted and a second phase planned with proof required: `/phaseproof:phase` followed by `/phaseproof:simulate` with headless Claude Code writes at least one scenario for the order flow and one for the outbound message before any approval of that phase exists, each with `manual` steps; and after the phase is approved `phaseproof sim run` passes them.

## Traps in this phase

- Kafka consumers started after a message was published miss it unless they read from the start. Message-out steps subscribe first.
- A noise rule that ignores too much hides real changes. Rules name one field; that is checked when `sim.json` is read, not left to review.
- The base commit's own `sim/` may be older than the current one. "Before" runs the old code with the current, signed `sim/`, so both images are measured by the same ruler. Say this in the run record.
- An existing before image was built by someone else, from code phaseproof never saw. The record says "image supplied, not built here", and the report repeats it.
- A build inside a temporary worktree has no `node_modules` or build cache of its own. Let Docker's layer cache do the work, and never copy untracked files from the working tree into it.
- Money in floating point makes the rounding example flaky by itself. The example works in whole tenths of a cent, and the scenario pins exact prices.
- Before approval, `sim/` is writable only when the scope line says so, and the scope is written by the agent. That is acceptable because the owner sees the line, the file count and the overlay summary when they approve, and nothing under `sim/` ships to production. Do not widen the allowance to any other folder.
- Recording the `docker` path stops a stand-in that is merely first on PATH. It does not stop an agent that replaces the real binary or the daemon. The limits page says so.
