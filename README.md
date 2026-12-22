# phaseproof

![phaseproof: make the AI build in phases. Code stays locked until you approve the phase.](.github/assets/header-light.png#gh-light-mode-only)
![phaseproof: make the AI build in phases. Code stays locked until you approve the phase.](.github/assets/header-dark.png#gh-dark-mode-only)

**Claude Code can't write your code until you approve the plan.** Not a prompt asking it nicely: a hook refuses the write.

```
> Add OTP sign-in                                   (abridged session)

  Write(src/auth/otp.ts)
  ⎿  phaseproof: phase 01 is not approved, so code stays closed. Finish and
     review the phase docs, then the owner runs /phaseproof:approve 01.

  Writing phases/phase-01-sign-in/scope.md and tasks.md instead.
  Sending them to the doc reviewer (Opus)... VERDICT: PASS

> /phaseproof:approve 01
  phase 01 approved. Code is open for this phase. The gate will run: npm test.

  Write(src/auth/otp.ts)
  ⎿  Wrote 48 lines
```

Only you can approve. "Just write the code" in chat does not count: the approve skill is owner-only, and the hook refuses it from Bash. After approval, Sonnet builds, Opus reviews the diff against the plan, and the gate re-runs your tests itself before the phase can close.

```
/plugin marketplace add speedsharmaai/phaseproof
/plugin install phaseproof@phaseproof
```

Then, in your project:

```
/phaseproof:kickoff a habit tracker for runners    (or run it in an existing repo to adopt it)
/phaseproof:phase 01 sign-in                       scope and tasks, checked by a reviewer
/phaseproof:approve 01                             you sign off; Claude cannot
/phaseproof:build                                  build, code review, gate
```

Small change? `/phaseproof:quick` skips the planning ceremony and keeps one review and the gate. Something odd? `/phaseproof:doctor`.

[![ci](https://github.com/speedsharmaai/phaseproof/actions/workflows/ci.yml/badge.svg)](https://github.com/speedsharmaai/phaseproof/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-1F5A44)](LICENSE)
[![version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fspeedsharmaai%2Fphaseproof%2Fmain%2F.claude-plugin%2Fplugin.json&query=%24.version&label=version&color=1F5A44)](CHANGELOG.md)
![dependencies: 0](https://img.shields.io/badge/dependencies-0-1F5A44)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/speedsharmaai/phaseproof/badge)](https://scorecard.dev/viewer/?uri=github.com/speedsharmaai/phaseproof)

Plain Node, no dependencies, and the plugin's own code makes no network request unless you allow an outside reviewer yourself, and then only to that reviewer ([privacy](PRIVACY.md)). It installs nothing and bundles no Docker client and no browser. The one thing that runs other programs is `phaseproof sim`: when you or the agent run it, it runs `docker` commands on your machine, which pull images, build images and start containers, and `sim run --ref base` creates and removes a temporary `git worktree`. The hooks never modify or delete your files; when something looks wrong they stop and tell you. See the [changelog](CHANGELOG.md) for what's new.

## Why

Coding agents fail in the same few ways: they start writing code before anyone agreed what to build, they skip tests, they mark work done because it compiles, and they review their own work and like it.

phaseproof is the process I ran by hand across a dozen shipped projects, packed into one plugin:

1. **Docs before code.** Each phase gets a `scope.md` with a measurable "Done when" and a `tasks.md` where every section ends in a **Check:** you can run.
2. **A different model reviews.** Sonnet builds, Opus reviews. The reviewer sees the spec and the diff, not the builder's reasoning, and must answer `VERDICT: PASS | FAIL` with `file:line` evidence.
3. **You approve.** Code stays closed until the docs pass review and you run `/phaseproof:approve`.
4. **Checks are re-run, not trusted.** The gate script runs your test and typecheck commands itself before it closes a phase, refuses if the commands you approved were changed, and refuses if code changed after the code review was saved.
5. **Tests can be locked.** Acceptance tests written with the plan and listed under **Locked tests:** are approved with it. After that the builder has to make them pass instead of editing them.
6. **Ship with proof.** New build on a spare port, health check, swap, keyword check on the live URL, rollback written down.
7. **Lessons come back when they matter.** A lesson that says which files it is about is put in front of Claude when it edits those files. The code reviewer is asked to rule on each one: a fact it calls broken refuses the gate, and one it skips is a gate warning. While a phase is being built, every new session and every `/compact` brings back the open blockers, the failing check and the next open task.

## How a phase flows

![Eight steps per phase: plan, doc review, design, owner approval, build, code review, gate, ship. Reviews run on Opus and loop back on FAIL, at most twice.](.github/assets/flow-light.png#gh-light-mode-only)
![Eight steps per phase: plan, doc review, design, owner approval, build, code review, gate, ship. Reviews run on Opus and loop back on FAIL, at most twice.](.github/assets/flow-dark.png#gh-dark-mode-only)

## What you see

![Claude Code output: a Write to src/auth/otp.ts is refused because phase 01 is not approved; after /phaseproof:approve 01 code is open.](.github/assets/terminal-light.png#gh-light-mode-only)
![Claude Code output: a Write to src/auth/otp.ts is refused because phase 01 is not approved; after /phaseproof:approve 01 code is open.](.github/assets/terminal-dark.png#gh-dark-mode-only)

## Commands

| Command | What it does |
|---|---|
| `/phaseproof:kickoff [idea]` | README with the one number and rules, phase list, first ADR, gate turned on |
| `/phaseproof:phase NN name` | Writes the phase's scope and tasks, doc-reviewer checks them |
| `/phaseproof:quick what` | Small change, light process: one-screen scope, you approve with `--quick`, one code review, gate |
| `/phaseproof:design NN` | Designs and exports the phase's screens, design-reviewer checks the exports |
| `/phaseproof:approve NN [--quick]` | Owner sign-off. `--quick` skips the docs review for a small change. Claude cannot run it for you |
| `/phaseproof:allow <provider>` | Owner decision to let a reviewer from another AI see the phase (see Outside reviewers). Claude cannot run it for you |
| `/phaseproof:build` | Builder, checks, proof report when the phase requires it, code-reviewer, gate, progress notes |
| `/phaseproof:proof` | Runs the phase's scenarios before and after, and writes the report a manual tester opens (see The proof report) |
| `/phaseproof:ship [env]` | Dry run, spare-port boot, deploy on your go, live check, rollback |
| `phaseproof hosts` | Every tool phaseproof knows, how far each is supported and what to watch for |
| `/phaseproof:stack` | Maps what an existing project talks to (databases, caches, queues, realtime, outside APIs, its own services), each with the `file:line` that proves it, and writes `docs/stack.md` |
| `/phaseproof:status` | Where the phase stands and the one next step |
| `/phaseproof:doctor` | Checks Node, git, config, checks, phase folder, locked tests and approval, and says what to fix |
| `/phaseproof:report` | What the reviews and gates caught, phase by phase: review rounds, failed reviews, blockers, gate warnings |

The script behind the skills has two more commands you can run yourself. `node ${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs roles` prints which model and effort each agent runs on, and `roles set` and `roles preset` change them (see Model routing). `providers` lists the outside reviewers and which are allowed, and `review docs` or `review code` asks each allowed one (see Outside reviewers). `stack` reads the project's files (compose, package manifests, the names of keys in env files, OpenAPI and AsyncAPI, Kubernetes and Helm) and prints what the project depends on, with the line that shows each, then writes `.phaseproof/stack.json`; it runs nothing, starts nothing and reads no network. A package name alone is only "one source only", and a client package with no import line is listed as "installed, not used"; values in env files are never read, only the names before `=`, and an env key name alone is never a dependency: it confirms something found elsewhere, or is listed as a candidate. It reads the plain, regular part of each file format and says "could not read <file>" on the rest, and names manifests of other languages as "manifest not recognised". What counts as a runtime dependency is a fixed list, not a guess:

| Manifest | What counts as runtime |
|---|---|
| `package.json` | `dependencies` only. Not `optionalDependencies`, `peerDependencies`, `devDependencies` or `bundleDependencies` |
| pip requirements | A file whose name has no dev, test, tests, testing, lint, docs, ci, local or optional word, and the files it pulls in with `-r` (a path relative to the including file, inside the project, no links, five deep at most, 50 includes per file at most, each read once per requirements file that includes it, so folders can share a file). A `#egg=` or `name @` URL line gives that name only; any other URL or path line is a note. `-c` constraint files pin versions and add nothing |
| `pyproject.toml` | `[project].dependencies` and `[tool.poetry.dependencies]`, minus `python` and anything `optional = true` or marked `extra ==` |
| Go | `require` lines that are not `// indirect` |
| Maven | A `<dependency>` directly under `<project><dependencies>` with no scope or scope `compile` or `runtime`, and not `<optional>true</optional>`. Nothing inside `<profiles>`, `<dependencyManagement>` or `<build>` |
| Gradle | `implementation`, `api`, `runtimeOnly`, and the old `compile` and `runtime`. Only in a top-level `dependencies { }` block, or one directly inside `allprojects` or `subprojects`: a `dependencies` block nested anywhere else (`testing`, `sourceSets`, `buildscript`) and a `constraints { }` block inside it are not runtime. The quoted form `"implementation"("g:a:v")` is read. Not `compileOnly`, `annotationProcessor`, `kapt`, `ksp`, test or any other configuration. A `libs.*` reference is noted as "version catalog not read" |
| Composer | `require`, minus `php` and `ext-*` |
| Bundler | A gem outside any group, or in a group that includes `default` |

A dependency-looking line anywhere else gets no entry, and a line the reader cannot parse inside one of these sections gets a "could not read" note.

Limits, in plain words: an import split over lines with a backslash (`import os, \`) is not seen, nor is an import that sits inside a condition on one line; the Gradle named-argument form (`implementation group: 'a', name: 'b'`) is not read; and the YAML reader, which has no library behind it, reads plain maps and lists, one-line `{ }` and `[ ]` collections (nested up to 8 deep), anchors (`&name`), aliases (`*name`) and merge keys (`<<: *name`, `<<: [*a, *b]`), and block text (`|`, `>`) only to skip it, never to use its words, and only as the value of a key the scanner never reads (`command`, `entrypoint`, `args`, `description`, `summary`, `script`, `test`, `healthcheck`, `x-` keys) or an item of a list that is; block text anywhere else, such as an `image:` or a `title:`, even deeper under an `x-` anchor that a service merges, is named as "could not read". A file whose aliases expand past 10,000 nodes (a "billion laughs" file) is named as "too many aliases", an alias to an anchor not defined above it is named, and tags (`!Ref`, `!!str`), a `{ }` or `[ ]` that does not close on its line, complex keys and text that continues over several lines are named as "could not read" and not mapped. Folders skipped by name (`node_modules`, `vendor`, build output and the like) are listed in the output.

On Codex and the other tools without skills, run `phaseproof stack` yourself; the explorer pass that fills `docs/stack.md` is the Claude Code skill. `facts [path]...` lists the facts bound to files, the facts for a path, or with `--since [ref]` the facts that cover the code changed since the approval, and names facts whose paths match no file.

## The simulation

`phaseproof sim` runs the whole system in Docker with the internet cut off, so a change can be tried against real databases and brokers without touching staging, a real vendor or a real customer. phaseproof drives the `docker` command that is already on your machine and bundles nothing: real images for the infrastructure, a WireMock container for each outside API, and one proxy container, the door, that lets your machine reach the app.

- `phaseproof sim init [--mock <api>=<openapi file>@<service>.<ENV_KEY>]...` writes a first `sim/` from `.phaseproof/stack.json` and your compose file: `sim.json`, `compose.sim.yml` and one folder of WireMock stubs per mocked API (made from the OpenAPI file, with header values and anything that looks like a credential replaced by `<redacted>`). `sim/` is code, so `init` checks for itself that the phase is approved and refuses with the same message the hook gives when it is not. It never overwrites an existing `sim/`.
- `phaseproof sim up` creates the containers without starting them, inspects every one, and starts them only if each sits on the one internal network and nothing else: no host networking, no published port, no privileged mode, no Docker socket, the door being the one exception, checked to be the image and command phaseproof wrote. It waits for every service's health check, prints the one it is waiting on, and on a timeout shows that service's last 20 log lines and removes everything. Then a throwaway container on the sealed network tries an HTTPS request, a DNS lookup of an outside name, a request to the host machine's address and a request to the outside by way of the door; all four have to fail. Both results go to `.phaseproof/runs/phase-NN-sim.json`, and the printed line `network: sealed` is a finding about the containers Docker created, not a setting in a file. The door's host ports are free ones bound to 127.0.0.1, printed at the end.
- `phaseproof sim status [--calls <api>]` lists the containers, inspects them again, and with `--calls` prints what the mock received (method, path, status).
- `phaseproof sim down` removes the compose project's containers, networks and volumes, and is safe to run twice. An interrupted `sim up` does the same.

### Scenarios, and the image from before against the image after

- `phaseproof sim run [--ref base|head] [--before-image <service>=<image>]... [scenario...]` plays the scenarios in `sim/scenarios/` against the sealed simulation. It builds the images first, always, from the code as it is (so no image can be older than the code), takes the code's fingerprint before the build and again after the run, checks the seal when the simulation comes up and again when the run ends, and writes one small record per run to `.phaseproof/runs/sim/` (committed): the two fingerprints, the image ids, both seal results, and for each step its start, duration, outcome and a hash of what it saw. No response bodies, no messages, no headers. What each step saw goes to `.phaseproof/cache/sim/<run>/`, which is kept out of git, after credential-looking keys and values and the secrets in the services' environment are replaced. If the code or the seal moved during the run, the record says so and cannot count as proof. The images are named `<compose project>-before-<service>` and `<compose project>-after-<service>`, and are left in place; `docker image rm` removes them.
- `--ref base` runs the code of the commit the phase was approved on: it checks that commit out into a temporary `git worktree` in your system's temp folder, builds the images from it, and removes the worktree afterwards, also when the run fails or is interrupted. Your own working tree and branches are not touched. "Before" is the old code with the current compose files and the current `sim/`, so both images are measured with the same ruler. `--before-image app=orders:before` uses an image that already exists (the one in production, say) for that service instead; it must be present locally (phaseproof never pulls it), it is recorded by its id, and the record says "image supplied, not built here", because it was built by someone else from code phaseproof never saw.
- `phaseproof sim compare` runs "before" twice and "after" once and lists each scenario as unchanged, changed or noisy, field by field (`order-total: changed  before 10.01  after 10.02`). A capture that differs between the two "before" runs is noisy, with the field that moved, and is not counted as a change until a noise rule in `sim/sim.json` covers it. The compare fails on a changed scenario that `**Changes behaviour:**` in the scope does not list, on a listed one that did not change, on a noisy or failed scenario, and on a run that cannot count as proof. A phase with no approval yet runs `--ref head` only, and says so.
- A scenario can break something on purpose with a `fault` step: stop, pause or resume a service, take one off the sealed network and put it back, or make one mocked API slow, erroring or drop the connection (set through the mock's own admin API). Every fault is undone, in reverse order, when the steps end, fail, throw or are interrupted, before the `cleanup` steps run, and `sim run` writes when each one started and ended in its record. A fault that could not be undone (the run was killed) shows under `ACTIVE FAULTS` in `phaseproof sim status`, and `sim run` refuses to start until `sim down` clears it. After a run, `sim status` still says whether every service ended healthy with no fault active. `templates/scenarios/` has six recipes (replica down, primary down, broker restart, API slow, API erroring, connection dropped), each opening with the sentence of what should still be true. `stop` kills the process and `pause` freezes it, and they are different failures: a recipe says which it uses and why. A failure scenario that fails is the result, not a bug in phaseproof.
- A scenario can also look at the screen. A `browser` step runs one Playwright test file from `sim/browser/` and keeps a video of the flow, the screenshots the test names and, for a failed step, the trace, under `.phaseproof/cache/sim/<run>/evidence/` (kept out of git), with the list (kind, name, scenario, step, size, sha256) in the run record. The browser runs in a container on the sealed network, in Playwright's official image `mcr.microsoft.com/playwright:v1.65.2-noble`, pinned by digest: about 1 GB, pulled once by `phaseproof sim pull-browser` (`--check` only says whether it is there), plus the packages in `sim/browser/package-lock.json`, built before the seal. The test files go in read-only and nothing is mounted for writing: references are copied in before the container starts and the output is copied out after it exits. `sim compare` compares each screenshot with the first before run's with Playwright's own comparison and reports `send-message / composer: changed` with a difference image, and the same rule as captures applies: a changed screen in a scenario `**Changes behaviour:**` does not list fails it. Two before runs that disagree make a screenshot noisy. `"mode": "host"` in `sim.json` runs your own browser instead; that run is recorded "browser not sealed" and is never proof. The command runs without a shell, so on Windows give a real program, not `npx` or a `.cmd` file (Node refuses to start those without a shell): `["node", "node_modules/@playwright/test/cli.js", "test"]`. Windows has no process groups here, so a stop (the step limit, Ctrl-C) kills only the direct child, and a browser it started can be left running. Any scenario with a browser step makes the run "browser not sealed" in host mode, whether or not the step ran. The last 3 runs of a phase keep their evidence. A `realtime` step (a WebSocket through the door) needs Node 22; on Node 20 `doctor` and the step say so.
- `phaseproof sim run --online [scenario...]` and `sim up --online` are the owner's alone, typed in a terminal (the agent's shell refuses the plain spellings, and so does the command without a real terminal; a spelling hidden on purpose, such as an alias, a variable, a copy of the script or a faked terminal, is not stopped). They run the scenarios with the network on, against the real or sandbox addresses your environment holds in the variable the app reads each API from (`mocks.<api>.env` in `sim.json`), so they send real requests with the real keys your environment gives the app. Before it starts it prints those addresses and says that with the network on, the containers can reach anything this machine can; nothing limits them to those addresses, and it waits for you to type `yes`. The mock container stays as a recorder that passes every call on, so there is something to compare. The run is recorded as not sealed, with the addresses, and nothing in a later phase accepts it as proof. `phaseproof sim drift` compares, call by call, what the mocks answered in the last sealed run with what the real APIs answered in the last online run (status, and the shape and values of the body, under the same noise rules) and prints one line per call. It reports and never changes the mock: the owner decides, updates `sim/` and approves again.
- A scenario is data (see `templates/scenarios-README.md`): request, run (a command inside one named service's container, never on the host), message in and out for Kafka, called (the mock's journal) and wait (a condition with a limit, never a fixed sleep). Files are checked strictly when read, with the file, the step and the key named and no text from the file repeated.
- `**Proof:** required` in a phase's scope signs the simulation with the phase. `sim/` may be written while the phase is unapproved (so scenarios arrive with the plan, and only through the file tools, to a plain file with no link on the way); `approve` hashes every file under it, refuses an overlay that changes how a project service is built or mounts anything over a service built from the repo, prints how many files it signed and what the overlay does to each service, and records the full path of `docker`, the endpoint it resolves to and the daemon's own id. After that, the file tools cannot write under `sim/`, a change by any other route closes code and the gate and names the file, and `sim run` uses the recorded `docker` program and refuses another endpoint or daemon.

### The proof report

`phaseproof proof` runs every scenario in `sim/` the way `sim compare` does (the old code twice, the new code once) and writes `.phaseproof/proof/phase-NN/index.html` with its pictures and videos beside it. It is for someone who has not seen the code: the verdict first, then each case with its steps in plain words, what was expected, what happened, the screens before and after, and a box to tick after checking it by hand. Ticks and notes stay in that browser and can be exported as a small file. The page opens from disk with the network off and loads nothing from the internet.

- `--zip` also writes `proof-phase-NN.zip` beside the folder, to send as one file. `--single-file` puts the pictures and videos inside one HTML file when they total under 25 MB.
- `--out <folder>` writes a copy where you want it: a new or empty folder, or an earlier report. A folder inside the project has to be ignored by git, or the report would count as changed code.
- `--no-run` builds the page again from the last run without starting anything, and never writes a proof record.
- Secrets are replaced before the page is written. Hidden, from 6 characters up for every kind: env-file values, passwords in `scheme://user:password@host` addresses (with special characters encoded), `${NAME:-default}` defaults, `name=value` parts whose name sounds like a secret (`?password=`, `;Password=`), header values such as `Authorization` and `Cookie`, and the texts under `redact` in `sim/sim.json`, also when written as JSON, in a URL or in base64. From env files, lines of a key (in quotes, or on one line with `\n`; when every line ends in a backslash, a short last line can still show) and pieces that mix letters and digits are hidden from 8 characters up. An ordinary-looking setting such as `QUEUE=payments` is hidden too; only a short list of common words such as `production`, and service names, stay. Shell code is not run: a value that is not understood is named, by file and variable, so you can add it to `redact`. Comments are not read. A secret that is in none of these is not recognised. Secrets are found by where they stand and what they look like, so one that nothing names, or that is named in an unusual way, can be missed, unless it is 8 characters or more and mixes letters and digits: a word inside a longer value, words after a value on the same line, `user:password` without `://`, a value under 6 characters, or anything in a comment. The page says how many replacements were made and what was skipped over a limit (2,000 values, 200 env files of 256 KB each). It cannot see inside a screenshot or a video, so look at them before you send it on. An invalid `sim.json` writes no page.
- A page built from a run that played only some scenarios (`sim compare <name>`, then `proof --no-run`) says NOT COMPLETE, never PASSED, and names the ones that did not run.
- The report is yours: phaseproof never uploads it. Sharing it shares whatever your app showed on screen and answered.

A phase whose scope says `**Proof:** required` cannot pass its gate without a proof record that passed, was sealed, was made from the code as it is now, with the signed `sim/`, under the current approval. For such a phase the gate looks again after its checks, so a check, formatter or build that rewrites code is refused: git has to ignore what it writes (and stop tracking it if it is tracked), or the check has to stop writing it. The refusal says which of these is missing, and `status` shows a proof line. Without that line in the scope, the gate is unchanged.

What a proof record cannot rule out: it trusts the `docker` program and daemon on the machine, so a replaced one can fake a run. The seal is checked when a run starts and ends, not in between. The record is a file the script wrote into a folder the agent's file tools cannot write; a shell command that hides the folder's name can, as with every record here. The scenarios prove only what they check.

Known limits of the simulation commands:

- If phaseproof is killed outright (kill -9 or a crash), its containers stay up and its compose model stays in `.phaseproof/cache`, which for an online run holds your keys. `sim status` shows both, and `sim down` removes them.
- A Ctrl-C during the container inspection takes effect a few seconds later, so the containers may start briefly before they are removed.

What this does not do: an online run has no seal at all, and what shows it was typed by the owner is a terminal and a hook on plain spellings, not a password. Drift sees only calls the scenarios make, and only scenarios run both ways. The seal is checked when the simulation comes up and again when the run ends, not in between, so a container changed and changed back during the run is not seen. The recorded `docker` stops a stand-in that is merely first on `PATH`; it does not stop an agent that replaces the real program or the daemon, and it does not see a changed Docker context, a changed Docker config folder or a stand-in compose plugin. A `receive` step counts only messages published after its scenario began (it notes where each topic ends first). The overlay's `command` and `entrypoint` for a project service are shown in the approval summary but not refused, and a `run` argument is checked for the word `sleep` only as a word, so a disguised sleep passes. A scenario checks what it checks: a scenario that cannot fail proves nothing, which is why the reviewers read them. `sim run` builds images with the network on, and a Dockerfile can fetch anything.

What the seal cannot see: pulling an image and building one happen with the network on, before the seal exists, and a Dockerfile can fetch anything. The check is an allowlist: a container is sealed only when every field phaseproof reads (networks, ports, mounts, namespaces, capabilities, security options, devices, and for the door its whole configuration) is something it expects, and it is taken twice, before the containers start and again once they are healthy. Mock redaction matches header values and key names, never secret values, because phaseproof does not read env values: a secret placed under an innocent key in a spec example is not recognised. A bind mount is allowed only from inside `sim/` with no symbolic link on the way, and the door is the pinned nginx image, found by its digest and refused when it has a build section or was built locally. The seal says nothing about a container changed and changed back later. An agent that replaces the `docker` program on its `PATH`, or that swaps a path for a link and swaps it back between the first inspection and the start, is not caught: phaseproof stops drift, not intent. Compose files are merged, and phaseproof removes the published ports of every service but the door from the merged model before creating anything, because the compose that ships with older Docker Desktop (2.18) cannot do it from an overlay; anything else in your compose file that gives a service a second network, a socket mount or privileged mode arrives in the simulation and is refused by the seal check, with the service named. The oldest `docker compose` phaseproof has been run against is 2.18; `doctor` says when it is older, when Docker is missing or not running, when less than 5 GB of disk is free, and when an image is built for another chip. On Codex and the other tools without skills, run `phaseproof sim init` yourself; the `/phaseproof:simulate` skill, which fills in health checks and seed data and fixes what does not start, is Claude Code only.

## Model routing

![haiku reads, sonnet builds, opus judges.](.github/assets/routing-light.png#gh-light-mode-only)
![haiku reads, sonnet builds, opus judges.](.github/assets/routing-dark.png#gh-dark-mode-only)

Every agent has a model and an effort, so you never switch with `/model` by hand. Cheap models read, the default model builds, the strong model judges. The defaults, on the Claude 5.5 models:

| Agent | Model | Effort | Job |
|---|---|---|---|
| researcher | haiku | medium | web lookups with sources |
| explorer | haiku | medium | read-only codebase map |
| builder | sonnet | medium | code and tests for one phase |
| doc-reviewer | opus | high | scope and tasks |
| design-reviewer | opus | high | screen exports against screens.md |
| code-reviewer | opus | high | diff against the phase, runs checks |
| ship-verifier | sonnet | medium | dry run, boot, health and live checks |

This follows Anthropic's own split: Haiku 5.5 for simple tasks, Sonnet 5.5 for lighter, well-scoped coding, Opus 5.5 for complex reasoning ([model config docs](https://code.claude.com/docs/en/model-config)). Reviewers run on a stronger model than the builder because a model is bad at catching its own mistakes. Claude Code now starts sessions on Opus, and phaseproof still builds on Sonnet: a phase with a scope and a task list is the well-scoped work Sonnet is for, and keeping the builder one tier below the reviewer is the point.

Each agent also carries a senior role and judges from the user's seat: the design reviewer checks what a new user understands in the first five seconds, the code reviewer reads as the on-call engineer and the next maintainer, the doc reviewer checks that the phase names who it is for and what they can do afterwards.

### Changing a model: the `roles` section

Add a `roles` section to `.phaseproof/config.json`, or use the commands:

```
phaseproof roles                                   # the table, with where each value came from
phaseproof roles set code-reviewer fable --effort high
phaseproof roles preset lean                       # default | lean | max
```

```json
{ "roles": { "code-reviewer": { "model": "fable", "effort": "high" } } }
```

A role you do not mention keeps its default. Models are `haiku`, `sonnet`, `opus` and `fable`; efforts are `low`, `medium`, `high`, `xhigh` and `max`. Aliases only: Claude Code takes nothing else when it starts an agent, so a full model ID is refused instead of failing when a reviewer starts.

- `default` writes the table above. `lean` keeps every role on Sonnet or below, for a plan without Opus. `max` builds on Opus and reviews on Fable. Fable is never a default: on some plans it bills to usage credits.
- The roles are signed with the phase. `approve` prints the ones that differ from the defaults and warns when a reviewer is on a lower tier than the builder. Changing a role afterwards closes code until the owner approves again, like changing a check command.
- With a `roles` section, the hook sets the model and effort on each phaseproof agent as Claude Code starts it, and writes what it asked for to `.phaseproof/runs/roles-applied.jsonl`. Once a phase is approved, the hook uses the table stored in the approval, not the config, so editing the config cannot change what a reviewer runs on until the owner approves again; an approval made without a `roles` section, or by an older version, has no table and the hook leaves its agent starts alone. The doc reviewer and the design reviewer work before a signature, so they take their model from the config as it stands, and every start is recorded. Which model made a docs or design review is recorded and shown at approval (`approve` prints the model of the last recorded doc-reviewer start, with a warning when it differs from the one being signed). It is not enforced in this release: in Claude Code the session itself saves the review text, so nothing ties that text to the reviewer that wrote it. The model that checks the code after approval is enforced. `gate` refuses when a reviewer start recorded since the approval differs from the signed role, and when the roles have an unknown role, model or effort. This takes over from a copy of an agent in `~/.claude/agents/`, which no longer decides the model in that project. Without a `roles` section nothing changes: the models come from the plugin's agent files, and your own copy in `~/.claude/agents/` still wins.
- The roles govern phaseproof's own agents only. If a session hands a review to some other agent, the roles do not apply to it.
- Not tested: whether changing an agent start's input also skips a permission prompt set to "ask". A rule set to deny was shown to still refuse; an ask rule never fired in a headless session. The hook sets no permission decision of its own.
- The record of agent starts (`runs/roles-applied.jsonl`; `init` and `approve` write `runs/roles-applied.jsonl -text` to `.phaseproof/.gitattributes` so a clone with autocrlf does not change its bytes) is matched by position: the approval stores how many lines it held and a hash of them, and the gate refuses when the record no longer begins with those lines. After anything that rewinds or merges `.phaseproof/` (a checkout of it, a stash, a branch switch, a merge), the owner approves again. The shell guard also refuses commands that name `.phaseproof/state.json`; a command that reaches it without naming its path (for example `cd .phaseproof && ...`) is not caught, and a hook that cannot read the phase leaves the working roles on the agent files' own models, but when the file exists and the project shows a `roles` section or a record file, it records the start with no phase and the model the call asked for, and the gate refuses it. The gate does not notice when no reviewer start was recorded after an approval, so a start made while the folder or the state file is moved aside (`mv .phaseproof .pp`, or the file replaced by another valid phase with `roles` removed for that start) is not seen.
- The shell guard refuses any Bash command that names `roles-applied.jsonl`, reads of that file included, but not one that builds the file name from pieces (for example `$(printf roles-)applied.jsonl`). It is a guard against drift, not against an agent set on cheating.
- What phaseproof can promise is the model it asked for. Claude Code may quietly re-run a flagged request on an older model, and a subagent leaves no record of that. `CLAUDE_CODE_SUBAGENT_MODEL` and `CLAUDE_CODE_SUBAGENT_EFFORT` can override the roles; `doctor` warns when either is set.
- A plan that lacks a model does not fall back: the agent fails. Run `phaseproof roles preset lean` and approve again.
- Where hooks are disabled, the agent files' own model and effort apply, so the plugin still works, with the defaults.

## Outside reviewers

A second reviewer can be an AI from another company: the Codex CLI, a model on your own machine through Ollama or LM Studio, or any service that speaks the OpenAI chat format (OpenAI, DeepSeek, Gemini, OpenRouter, Groq). It sits beside the Claude reviewer, never in its place, and phaseproof calls it itself, so its reply never passes through the agent being reviewed.

Whether a second model family finds more bugs is not settled. One 2026 study found a top cross-model reviewer no better on average than the same model in a fresh session, though each caught errors the other missed; another found Claude's review helped Codex's drafts while Codex's review hurt Claude's. So an outside reviewer is a second opinion, and it is advisory unless you mark it required.

```json
{
  "roles": {
    "code-reviewer": [
      { "model": "sonnet", "effort": "high" },
      { "provider": "ollama", "model": "llama3.1:8b", "required": true }
    ]
  },
  "providers": { "ollama": { "baseUrl": "http://localhost:11434/v1" } }
}
```

- `code-reviewer` and `doc-reviewer` take a list. The first entry is always the tool's own reviewer (Claude, in Claude Code) and has no `provider`. Outside reviewers come after it, each with the model name written in the role, and `"required": true` if the gate needs its PASS. A one-entry list is the same as writing the entry alone. On a plan without Opus, set the first reviewer to Sonnet and add a required outside reviewer next to it.
- A first entry can name a provider too (`{ "provider": "claude", "model": "opus" }`). Then the script fetches that review everywhere, Claude Code included, the session no longer saves it, and the gate takes only the fetched file. `claude` is a built-in provider like the others: the owner allows it first. It runs `claude -p` in plan mode with the model the role names; see its limit below.
- Built-in providers: `codex`, `ollama`, `lmstudio`, `openai`, `deepseek`, `gemini`, `openrouter`, `groq`, `claude`. Each is a few lines you can copy and change under `providers`; `phaseproof providers` lists them. They carry no model name and no price. An HTTP provider has a `baseUrl`, a `keyEnv` (the name of the environment variable with the key, or `null` for a local server), optional `headers`, a `maxChars` limit and a `timeoutMs`. A command provider has a `command` list with `{model}`, `{out}` and `{prompt}` placeholders, `input` (`stdin` or `arg`), `maxChars` and `timeoutMs`.
- The config alone never sends anything. The owner runs `/phaseproof:allow <provider>`, which shows where the provider points and what it will see, and records its settings (and, for a command, the full path of the program) in `.phaseproof/approvals/providers.json`, a file Claude's tools cannot write. A provider that is not allowed, or whose settings changed since, is never called. `allow --remove <provider>` undoes it.
- `phaseproof review docs` and `phaseproof review code` build the brief (the reviewer instructions, scope.md, tasks.md, the bound facts, and for code the diff since the approval's base plus new untracked files that git does not ignore), call each allowed outside reviewer, and save each reply word for word to `.phaseproof/reviews/phase-NN-<kind>.<provider>.md` with one line added at the top. HTTP reviewers get text only and are told so. Command reviewers run in your project folder in read-only mode, can read files and run the tests, and phaseproof compares `git status` before and after and warns if anything changed. Files that look like secrets (`.env*`, `credentials*`, anything under `.aws/`, `.npmrc`, `.netrc`, `id_rsa*` and the other `id_*` keys, and `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.crt`, `*.cer`, `*.jks`, `*.keystore`, `*.kdbx`) and binary files are left out of the brief, and the brief lists their names. A brief over the provider's `maxChars` is refused with its size and the three largest parts, never trimmed.
- The script counts the rounds. A reviewer is called again only when what it reviews changed since its last call, and at most three times per phase and kind. After that `review` refuses until the owner runs `allow` for that provider again.
- For each review the script records the provider, model, a hash of the saved file and a fingerprint of the code (or docs) it saw, in `.phaseproof/runs/outside-reviews.jsonl`, a chain where each line carries the hash of the one before and the allow record holds the count and the last hash. `approve` needs a PASS from every required outside doc reviewer made against the current docs, and prints each outside reviewer (name, model, where it runs, required or advisory). `gate` needs, for each required outside code reviewer, a file whose hash matches the record, a PASS, and a fingerprint equal to the current code; it names the reviewer that is missing or failing. An advisory FAIL is a gate warning with its first three blockers. A required reviewer failing its third round lets `block` stop the phase. A quick approval (`approve --quick`) skips the docs review, so it also skips the required outside docs reviews; the code reviews still gate. What is caught: a record file in `.phaseproof/` that was deleted, cut, appended to, or had a line changed makes `review` and `gate` refuse, because the chain and the count in `providers.json` no longer agree. The owner runs `allow` again, which starts the record afresh and keeps the damaged file next to it. What a rewind of the whole of `.phaseproof/` (a checkout, a reset, a branch switch) can and cannot do: it puts the record and its anchor back together, so they agree, and the in-tree record forgets the later rounds. That is why the script also keeps, in the repository's common git directory (`.git/phaseproof/outside-rounds.json`), a count of calls per phase, kind and provider and the keys already asked (provider, kind, a fingerprint of the input and a hash of the allowed settings). The cap uses the larger of the two counts, and `review` refuses an input that either place says was asked, so a rewind gives back neither a round nor a second answer for the same input. The review file and its verdict come back with the checkout, though, so a rewound FAIL is the old FAIL. `allow` clears both places. The file lives in the common git directory, so linked worktrees share one count; a submodule keeps its own. Deleting that file, or working without git, leaves only the in-tree record. Anyone who rewrites the chain and its anchor together can fake a record, and phaseproof does not claim otherwise. `status` and `report` show each reviewer's verdict and round.

What this does not do:

- A command-line reviewer is an agent in your project folder. It can read every file there, including files that look like secrets, and the read-only mode is that tool's own flag. `allow` says so in those words.
- It is not proof against an agent set on faking a review: it could answer on a local model's port with its own server, or swap the program behind a recorded path. phaseproof stops drift, not intent.
- Keys are read from the environment and never written to a file or printed. Environment variables are visible to every command the agent runs, and phaseproof cannot hide them.
- The protection of the review files, `providers.json` and the record is a text match, like the one on gate records. A shell command that reaches them without naming them is not caught, which is why the gate checks hashes and the chain and does not rely on the match.
- The owner-only rule (`approve`, `allow`, `install`, `uninstall`) is 0.10's rule for the script path, extended to every action on the list: a command is refused wherever `phaseproof.mjs`, an optional quote, whitespace and the action appear, and also when one part of it (split at `;`, `&&`, `||` and newlines) contains `xargs`, the script's file name and the action as a word. It is a text match. It wrongly refuses anything that quotes the script-path form (`grep "phaseproof.mjs approve" notes.md`) and `echo approve | xargs grep "phaseproof.mjs"` (xargs, the file name and the word in one pipeline). That pattern alone does not catch a script name built by a command (`node $(echo /p/scripts/phaseproof.mjs) approve`), a quoted action word (`phaseproof.mjs "approve"`) or a backslash-newline before the action, but the word rule (described under Other tools) runs beside it and refuses all three. Still not caught: a name or action built from a variable (`p=phaseproof; node $p.mjs approve`) and anything that does not name the tool. The short name (`phaseproof approve`) and package runners are guarded by the word rule described under Other tools.
- A small local model may ignore the output format. A reply with no `VERDICT:` line is saved and counted as "no verdict", and the gate does not pass it. Ollama and LM Studio cut a brief that is longer than the model's context without saying so, so their built-in `maxChars` is low; raise it for a model with a longer context.
- A provider outage holds the gate when that reviewer is required. Make it advisory in the roles and approve again if you have to go on.

## Other tools

phaseproof also holds the write gate in the **Codex CLI** (tested live against Codex 0.160), and, at a lower level, in three more tools. `phaseproof hosts` prints every tool it knows, its level and what to watch for. There are three levels, and nothing is called supported because it ought to work:

| Tool | Level | The hook config `install` writes |
|---|---|---|
| Claude Code | tested live | the plugin's own hooks |
| Codex CLI | tested live | `.codex/hooks.json` |
| GitHub Copilot CLI | built from the docs (read 2026-12-13) | `.github/hooks/phaseproof.json` |
| Gemini CLI | built from the docs (read 2026-12-13) | `.gemini/settings.json` |
| Antigravity CLI | built from the docs (read 2026-12-13) | `.agents/hooks.json` |
| Devin CLI | not supported yet: its hook reference prints no file-write message and does not name the keys of its write, edit and apply_patch tools | none |
| Mistral Vibe | not supported yet: its docs call the hook `pre_tool`, a release note calls an experimental one `before_tool` | none |
| Cursor, Windsurf | not supported yet: their hook docs redirect to other products | none |
| Cline, Roo Code | not supported yet: two config formats disagree | none |
| opencode | not supported yet: an open bug in how its hooks see subagent calls | none |
| Aider | advisory: it has no hook that can refuse a write, so reviews and the gate work and nothing blocks | none |

"Built from the docs" means the adapter was written from the tool's published hook reference, tested against messages taken or assembled from it (`tests/fixtures/hosts/<tool>/note.md` says which are which, and the page address), and has not been run on a live install. Gemini's and Antigravity's references print no example for a file write, so those messages are assembled from the field names and the tool pages. Copilot's reference does not list the keys inside a file tool's arguments; phaseproof reads `path`, `file_path`, `filePath` and `paths`, and reads `apply_patch` as patch text. Its file tools (`create`, `edit`, `str_replace_editor`) are judged by those path keys alone: file contents are never read, a key it does not know that holds an object is refused, and a key it does not know that holds plain text is ignored. `apply_patch` reads patch text from its patch values only and refuses any key it does not know. A Copilot tool that names its file under a key phaseproof does not read is therefore judged without that file; the adapter learns new keys when someone reports a real message.

To help move a tool up a level:

- Paste one hook message into an issue using "My tool's hook messages". Remove file contents, tokens and paths you want to keep private first; phaseproof does not record or trim anything for you.
- Say what differed: a write that was not refused, or a message the adapter did not read.

Install it into a repo from a clone (no npm publish needed):

```
git clone https://github.com/speedsharmaai/phaseproof ~/phaseproof
ln -s ~/phaseproof/bin/phaseproof.mjs ~/.local/bin/phaseproof    # once: nothing else puts the short name on your PATH
cd your-project && phaseproof init && phaseproof install codex
phaseproof allow claude        # the owner, in a terminal; see below
```

The link can go in any folder that is on your PATH; instead of it you can use a package runner pointed at the repository (`npx github:speedsharmaai/phaseproof <command>`). `install` shows the files it will write first and writes only inside the project, never in your home folder. Then open Codex in the project, trust it, and trust phaseproof's hooks with `/hooks`: Codex loads project hooks only for a trusted project and only after you review them, and phaseproof cannot do that for you. When you do, Codex itself records the trust in your `~/.codex/config.toml` (a `[projects."<path>"]` entry and the hook's trusted hash). `install` never writes there, and neither does the end-to-end test, which passes trust to Codex for one run on the command line.

What changes on Codex:

- A file edit is refused before it happens. Codex sends edits as patch text; every path the patch names (the source and the destination of a move too) is judged like a file write, and a patch whose paths cannot be read is refused.
- A shell command is reported after it ran if it wrote code while the phase was closed: the agent is told, and so is the owner. Nothing is undone.
- There is no Claude agent, so the script fetches the first review itself: `phaseproof review docs` and `phaseproof review code` ask a provider the owner allowed (`claude`, the Claude CLI, by default; or the one the role's first entry names) and write `phase-NN-docs.md` or `-code.md` with a record. In a project with Codex installed, `approve` and `gate` take a first review only when the script fetched it and what it saw is unchanged, or when Claude Code's own hook recorded a session saving that exact file. Every file in `.phaseproof/reviews/` is closed to Codex's file edits and shell. On Codex the first review, the phase docs and the diff, goes to the provider the owner allowed, and nowhere else.
- Only the owner approves: `phaseproof approve NN`, typed in their own terminal. Started by that name, `approve`, `allow`, `install` and `uninstall` refuse unless standard input and output are a terminal. Codex's own shell has no terminal, so an owner-only action run there by the short name is refused by the terminal rule as well as by the hook's text rule.

Limits, in plain words:

- A hook that times out, errors or cannot start lets the call through on Codex (a patch went through a hook that hung past its limit). The hook command is `node` and an absolute path to this clone, so a repo checked out elsewhere needs `uninstall codex` and `install codex` again, and `node` has to be on the PATH Codex runs hooks with.
- A patch is read line by line with leading whitespace ignored, and only exact header lines (`*** Add File: `, `*** Delete File: `, `*** Update File: `, `*** Move to: `) count as paths; any other line is content. A context line inside a hunk that is shaped exactly like a header (` *** Add File: src/x.js`) is judged as a path too, which can only refuse an honest edit, never let one through.
- The hook matches `apply_patch` and shell commands. A file written by an MCP tool is not seen. A shell write is caught after it happens, and only for code that was closed when the command started.
- The stop nudge and the session note are Claude Code features and are not ported.
- `allow` records a command provider's program as found on your PATH, not the file behind a link, so an update of `claude` or `codex` that moves the real file into a new version folder keeps working. `phaseproof doctor` then says the program behind the path changed since it was allowed (it names the old and the new file); nothing else changes and nothing asks you to allow again. A different program put at that path is not noticed.
- Codex's trust steps (project and hooks) are yours. If hooks are not trusted, the gate is off and phaseproof cannot see that; `doctor` reminds you.
- The shell rule for the short name and for package runners reads a command as words and honours quotes: it refuses when an unquoted word is `phaseproof` (or a path or package address ending in it) and a later word in the same command is `approve`, `allow`, `install` or `uninstall`, including inside `sh -c` and `eval` strings, and with `xargs` anywhere in the pipeline. It refuses by mistake an unquoted `echo phaseproof approve`, another script given those two words as bare arguments, `grep -l phaseproof *.md | xargs grep approve` (the xargs rule looks anywhere in the pipeline) and `pnpm --filter phaseproof install`. It also reads a `phaseproof` address with a `#ref` or `.git` ending, `phaseproof.cmd`, `.js`, `.mjs` and `.exe`, `bash -c --` and `$'...'` strings, a quoted string piped into `sh`, `bash` or `zsh`, and the words inside `$(...)` and backticks. It misses a word built by a variable (`p=phaseproof; $p approve`), a program that fakes a terminal, and anything that does not name the tool. `"phase""proof"` and `$(echo phaseproof) approve` are caught. The words inside `$(...)` and backticks count both as a command of their own and as part of the command around them, so `echo $(phaseproof status) approve` is refused by mistake. Past 64 KB a command is not read word by word: it is refused if it holds `phaseproof` and an owner-only word anywhere, and allowed otherwise. It stops habit, not intent. It is on for every host, Claude Code included, and heredoc bodies are not read as commands (a command piped into a shell from a heredoc is a miss). The script-path rule from 0.10 is unchanged and covers the same four actions.
- The installed hook config is protected from file edits and checked by `approve`, `gate`, `status` and `doctor`, but a shell command that edits it without naming `.phaseproof/` is a text-match miss. `AGENTS.md` is advice: the agent may edit it, and losing the section does not open the gate.
- Two installs in one repo (Claude Code's plugin and Codex's hook) each use their own adapter, named on the command line; nothing is detected from the shape of a message.
- A rewind of the whole `.phaseproof/` folder (checkout, reset) can bring back an older `hosts.json`. A phase approved with Codex installed refuses to pass its gate if the record no longer lists it.
- The `claude` provider (`claude -p --permission-mode plan`) ran once for real, on 2026-12-12, on a tiny docs review (haiku, a two-line scope: it answered in 14 seconds with a FAIL and two blockers). It has had no wider use; the tests use a fake program.
- Windows: the hook command is written for a POSIX shell and was not run there.

What changes on Copilot CLI, Gemini CLI and Antigravity CLI, and what does not:

- `install <copilot|gemini|antigravity>` writes one file, that tool's hook config (see the table), adding to what is there, and records it in `approvals/hosts.json`. No skills and no `AGENTS.md`: you run phaseproof's commands in a terminal. `uninstall` takes it back; `git status` is clean again. Both are owner only. The hook is named on the command line (`--host copilot`), so one tool's message is never judged as another's.
- A file edit by the tool's own file tools is refused before it happens, with the same rules as on Claude Code and Codex. A file tool whose path cannot be read is refused, open or closed, with a message naming the tool. The first review is fetched by the script as on Codex, and every file in `.phaseproof/reviews/` is closed.
- A shell command that writes a file is not seen on these three tools, and nothing is reported after the fact. That report stays on Claude Code and Codex. A shell command that names an owner-only action (`approve`, `allow`, `install`, `uninstall`) or the records in `.phaseproof/` is refused before it runs. The installed hook config is protected from the tool's file tools, and `approve`, `gate`, `status` and `doctor` say when phaseproof's entry was removed or changed (`approve` and `gate` then refuse); but a shell command such as `rm .github/hooks/phaseproof.json` or `echo {} > .gemini/settings.json` is not stopped, since it names neither an owner-only action nor `.phaseproof/`.
- Copilot only runs repository hooks after workspace admission, and managed settings (`allowManagedHooksOnly`, `strictPluginOnlyCustomization`) can block them; without admission there is no gate, and phaseproof cannot see that. In a sandboxed session a hook may read only the folder its config was loaded from, so the command, which points at the plugin's folder, may crash, and on Copilot a crash refuses every call. The reference says a hook can read the folder it was loaded from, so copying the hook scripts under `.github/hooks/` would be the remedy; this release does not build it.
- Copilot CLI lets a call through when a hook times out (30 s here). A hook that crashes or exits non-zero refuses every call, so the file `install` writes names a path on this machine: do not commit it, because Copilot's cloud agent and a teammate's clone read the same folder and would then refuse every edit. Copilot also reads `.claude/settings.json`; phaseproof does not rely on that.
- Gemini CLI refuses on exit code 2 only; any other failure is a warning and the call goes ahead. Its page does not say what a timeout does. A project hook that changes is untrusted until you accept it in Gemini. It is being replaced by Antigravity CLI for unpaid-tier and Google One users.
- Antigravity CLI's page documents a JSON refusal and no exit code, and nothing about a crash or a timeout. Its headless page says an action that needs approval it cannot get is soft-denied and the run exits 0; it does not say what a hook's refusal does there.
- Measured on a repository of 30,000 tracked files the hook took 0.04 to 0.05 s per call (macOS, Node 22), far under each tool's limit.

## What the gate does and does not stop

When `.phaseproof/state.json` exists in a project, a `PreToolUse` hook:

- blocks `Write`, `Edit`, `MultiEdit` and `NotebookEdit` on code until the current phase is approved, and again after its gate passes
- closes code again when `scope.md`, `tasks.md` or `screens.md` change after approval; re-approving a full phase then needs a fresh docs review. Ticking a box in tasks.md (`- [ ]` to `- [x]`) and line endings are not a change. Only the owner makes a phase quick, with `approve --quick`; nothing in scope.md can. Each phase number may have one folder
- closes code when a phase is blocked after two failed code reviews, until the owner approves it again
- keeps locked tests closed: before the phase's first approval, files listed under **Locked tests:** in scope.md may be written if they look like test files, are not committed yet, and have no symlink in their path; a committed test stays closed. Once approved, every locked test is closed to file tools, through any spelling or symlink, even inside `docs/` or `phases/` and even if it is later taken off the list. Paths are matched without regard to case on every system, so two tests that differ only in case are treated as one. Adding a locked test to an approved phase is the owner's job: they write it, list it, and approve again. Their contents are part of the approved scope, so a shell edit or deletion closes code and the gate until the owner approves again, and the message names the file. Line endings are ignored. Approval refuses a locked test that is missing, outside the project, absolute, behind a symlink, cased differently from the file on disk, or not a test
- runs each command listed under **Gate runs:** in scope.md at every `check` and `gate`, next to the project's checks. They are part of the approved scope, so changing them closes code like any scope edit. Pointing one at the locked tests (`node --test tests/otp.test.js`) means a changed project test command cannot drop them. Runner config still can: jest or vitest with `passWithNoTests` and an ignore pattern, or a pytest conftest that skips, can make the same command run nothing and pass. Prefer runner flags that fail when no test runs, give commands that reach a server a timeout (`curl -m 10`), and the code reviewer is told to check runner config changes. phaseproof reads scope.md as plain text: only ``` fences and HTML comments hide a line from it, so a `**Gate runs:**` line inside a `~~~` block or an indented example counts. `approve` prints every gate command and every test the scope allows removing; read that line before you sign
- warns at the gate when the code changed since approval outgrows the phase's **Budget:** (`300 lines, 8 files`, `1,200 lines`, `2k LOC`); docs, binary files and untracked files over 1 MB are not counted, and a move git detects as a rename counts as one file with its edited lines. A move that is neither staged nor committed counts as a delete and an add. `status` shows how much is used
- closes code and refuses the gate when the checks or doc paths in `.phaseproof/config.json` change after approval; until the owner approves again, only the default doc paths count as docs, so widening them opens nothing. `approve` prints the commands it binds, and any non-default doc paths, so you see what you are signing. This binds the command text, not what it runs: an edited `npm test` script, or a runner config that excludes a file, changes what runs without changing the command. The code reviewer is told to run the locked tests itself and to flag such edits. Approvals from before 0.5 have no record of the config and are not checked
- allows Markdown, `docs/`, `phases/` and `design/`, except for locked tests and while the config has changed (below)
- blocks writes to `.phaseproof/gates`, `approvals`, `runs`, `blocks` and `proof`, by file tools or by Bash, and refuses any Bash command that names those folders or `.phaseproof/state.json`, reads included (`cat`, `git diff --`, `git checkout --`, `git log -p` on them); use the Read tool to look at them, and blocks running an owner-only action (`approve`, `allow`, `install`, `uninstall`) from Bash, by the script's path or by the short name or a package runner. Paths are matched under every spelling the file system folds to `.phaseproof` (letter case, trailing dots, the Windows short name). The Bash part is a text match on the command: it stops an agent that runs `approve` by habit, not one that hides the word on purpose (`$(printf approve)`)
- catches shell writes: while code is closed, a `PreToolUse` hook records `git status` before every Bash call and `PostToolUse` / `PostToolUseFailure` hooks compare it after. If the command changed, committed or wiped code (including your own uncommitted changes), Claude is told which files and asked to stop and wait for you, and you get a notice too. phaseproof itself never modifies or deletes a file, and never tells Claude to run a destructive fix

Saving the code review with the Write or Edit tool records the code as it is at that moment: the paths that differ from the approval's base, with a hash of each. Saving the review file again records again. The gate compares that record with the code as it is. Any recorded file that was changed, reverted or deleted afterwards, and any tracked file that newly differs, refuses the gate and names the file; an untracked file that only appears afterwards (coverage output, snapshots) warns. Staging or committing reviewed code is not a change, but a pre-commit hook or a check that rewrites tracked files is: commit or gitignore that output before the review. A review saved some other way, or a git call that failed while the review was saved, gets a warning that says why instead of a comparison. If the review was recorded but the code as it is now cannot be read, or git times out, the gate refuses and says why. Files marked assume-unchanged or skip-worktree are invisible to the comparison, and the gate warns when there are any. The record trusts that whoever saves the review file just ran the review: saving an old PASS again after changing code makes the gate accept that code. Commits inside a submodule are not compared.

The gate script also compares test files with the first approval and prints warnings, without blocking, for tests that look deleted and for newly added skip or focus markers (`.skip`, `.only`, `xit`, `@pytest.mark.skip`, `#[ignore]` and similar). Renames that are committed, staged, or unchanged moves are recognised; a test moved and edited without staging shows up as a possible deletion until you `git add` it. Files the owner lists under **Removes tests:** in scope.md (comma-separated or as a bullet list, paths relative to the project folder; a path ending in `/` covers a folder) are left out. Tests inside git submodules, outside a sparse checkout, in gitignored files, or behind a git clean filter are not compared reliably, and each git call gives up after 20 seconds with a warning. These checks warn rather than block because git has too many ways to move a file for a pattern to be certain; the code reviewer and you make the call.

When Claude is about to finish a turn while a phase is building, a `Stop` hook checks the last recorded `check` run. If it failed and no code has changed since, Claude is asked once to fix it or tell you plainly that the checks are red and why it is stopping. It never runs the checks itself, asks once per failed check run (not once per turn, so it cannot keep re-blocking the same result), and stays quiet while background tasks run, after a block, and after the gate. It records which run it asked about in `.phaseproof/runs/`.

At the start of every session, and after `/compact`, `/clear`, a resume or a fork, a `SessionStart` hook puts the current phase, its Goal and Done when, and whether code is open back into Claude's context, so a long session does not drift off the plan. While a phase is building it also adds where the work stands: up to three blockers from the last code review, the failing commands and last lines of the last check run, and the first unticked task in tasks.md. Each piece is clipped and labelled as data from the phase records, and the whole addition stays under 1,000 characters. Blockers and a failing run are marked when code was edited with the Write or Edit tool after them (the time of the last code edit is kept in `.phaseproof/cache/`, which `.phaseproof/.gitignore` keeps out of git; edits made from Bash are not counted), and nothing is added while the phase is blocked or its approval is stale. Compaction is where agents most often lose the plan; this puts back the parts that are already written down.

Every command and hook uses the nearest folder above it that has `.phaseproof/state.json`, so running phaseproof from a subfolder works, and `init` refuses inside a project that is already tracked. Each check gets 10 minutes before it is stopped, with every process it started, and counted as failed; a failing check prints its last 20 lines. Claude's Bash tool stops a call after 2 minutes unless it asks for more, so long suites should be run with a longer Bash timeout. Without git, or before the first commit, the shell guard, the test comparison, the budget and the "code changed after review" check are off, and `approve` says so.

In any project without `.phaseproof/state.json` it does nothing. If the hook gets input it cannot parse, it allows the call rather than locking your session.

### Facts bound to files

A line in `docs/learnings.md` that ends with `(applies to: src/auth/**, src/otp.ts)`, or an ADR with an `**Applies to:**` line, is a fact bound to those files:

```
- OTP codes expired after 50 minutes, not 5 -> a locked test checks expiry (applies to: src/auth/**)
```

When Claude edits a bound file, the `PreToolUse` hook adds the matching facts to its context along with that edit, at most three, each with its source line and whether a gate has checked it yet. Claude reads them right after the call, so the edit itself still goes ahead, and Claude can correct a change that breaks one straight away. In a test where the fact said codes expire after 5 minutes and Claude was told to set 3600 seconds, it made the edit, quoted the fact, and flagged the conflict. Memory written at the start of a session gets summarised away; this arrives with the edit it is about. The hook only adds context: it never allows a call that your permission settings would ask about, and when the edit is refused nothing is added. Each fact is shown once per session, and again after `/compact` or `/clear`; if you reject the edit at a permission prompt, Claude may not have seen it, and it comes back after the next compact. The text is labelled as data from the project's docs; it is repo content like any other.

At review, the build and quick skills hand the code reviewer every fact that covers the changed code (`phaseproof facts --since`, up to 20), and the reviewer rules on each one under `## Facts` in its review: holds, broken or outdated, naming the fact by the short id `facts` prints (`[3f9a1c2b7e]`). The id comes from the fact's file, text and paths, so moving lines around does not move a ruling onto another fact, and editing a fact gives it a new id that needs a new ruling. A holds or outdated ruling has to name its word straight after the id, so a copied fact line or a template line is not a ruling. The word broken anywhere on a ruling line makes it broken, and broken wins over holds: when in doubt, the gate refuses. Any broken ruling refuses the gate until a new code review, even if the fact was edited since. For an ADR the id covers the whole file, so changing the decision makes it a new, unchecked fact. The gate refuses when the review calls a fact broken, warns about outdated facts and about facts it did not rule on, and records only the facts it says hold as checked at that gate, in `.phaseproof/runs/facts.json`. Editing a fact's text makes it a new, unchecked fact. Facts bound only to docs are never marked checked, because the gate compares code.

`phaseproof facts` lists every fact and the ones whose paths match no file; `phaseproof facts src/otp.ts` shows the facts for a file. Paths are relative to the project folder: an exact path, a folder ending in `/`, `*` within one part of the path, and `**` as a whole part for any number of folders, matched without regard to case. Matching runs in time proportional to the path, so a pattern cannot stall the hook. The build skill writes the binding when it adds a lesson after a gate. Files over 256 KB are not read. The per-session record of what was shown lives in `.phaseproof/cache/`, which `.phaseproof/.gitignore` keeps out of git.

Locked tests stop edits to the listed files. They do not stop code that special-cases those tests to pass, or a change to the test script or runner config that stops them running; the code reviewer is told to treat both as blockers, and that is a model's judgement, not a guarantee. Fixtures and mocks the tests use cannot be locked.

It is a guardrail against drift, not a security boundary. The shell guard detects writes after the fact; it does not prevent or undo them. It only sees what `git status` sees: gitignored or excluded paths, files marked assume-unchanged, changes inside nested repos, files outside the project, background and detached processes, commands interrupted before they finish, a command that deletes `.git` or the guard's own records, and network calls are out of its reach. Files over 1 MB, and runs with more than 2000 dirty files, are compared by size and modification time only, so a same-size rewrite that keeps the timestamp goes unnoticed. It cannot tell who made a change, so an edit you save in your editor during a command is reported too. For real prevention, use an OS-level sandbox. A review report is model output like any other. What it reliably stops is the common failure: an agent that skips the plan, skips the review, or calls a phase done with red tests.

## What it writes in your project

```
your-project/
├── README.md                     one number, rules, phases table
├── WORKLIST.md                   now, next, waiting on the owner
├── docs/
│   ├── stack.md                  what the project talks to, written by /phaseproof:stack
│   ├── decisions/0001-stack.md   ADRs
│   ├── learnings.md              what earlier phases taught, read before planning and review
│   └── design/                   screens table, tokens, exports/
├── phases/
│   ├── README.md                 order and the kill line
│   └── phase-01-auth/
│       ├── scope.md              Goal, Done when, in and out of scope
│       ├── tasks.md              sections, each ending in a Check
│       ├── screens.md            if the phase has UI
│       ├── progress.md           verification transcript
│       └── gate.md               criteria table and the call
└── .phaseproof/
    ├── config.json               the check commands, and the roles if you set any
    ├── state.json                current phase
    ├── stack.json                the stack map: names, kinds and file:line positions only, safe to commit
    ├── reviews/                  reviewer reports, verbatim, and outside reviews the script saved
    ├── approvals/                owner sign-offs, providers.json (the providers the owner allowed) and hosts.json (the other tools installed)
    ├── runs/                     last check results, what code the review saw, review history, outside reviews, facts checked at gates
    ├── blocks/                   phases stopped after two failed reviews
    ├── gates/                    closed phases, with check results and review hashes
    ├── proof/                    proof reports with their pictures and videos, gitignored
    ├── cache/                    per-session state (facts shown, time of the last code edit) and what sim runs saw, gitignored
    ├── .gitignore                keeps cache/ and proof/ out of git
    └── .gitattributes            union merge for the review history
```

Commit `.phaseproof/` with the code, except `cache/` and `proof/`. The approvals and gates are the audit trail.

`phaseproof install codex` writes these files outside `.phaseproof/`, and `uninstall codex` takes them back:

- `.codex/hooks.json`: phaseproof's PreToolUse and PostToolUse entries, added to whatever is already there
- `.agents/skills/phaseproof-<name>/SKILL.md`: the skills in Codex's format, one folder each (build, design, doctor, kickoff, phase, quick, report, ship, status)
- `AGENTS.md`: a short section between `<!-- phaseproof:begin -->` and `<!-- phaseproof:end -->`, created if the file is missing

`phaseproof install copilot`, `gemini` or `antigravity` writes one file each and `uninstall` takes it back: `.github/hooks/phaseproof.json` (Copilot CLI), `.gemini/settings.json` (Gemini CLI, phaseproof's entry added to the settings already there) or `.agents/hooks.json` (Antigravity CLI).

## What it runs and sends

- `scripts/stop.mjs` runs when Claude finishes a turn. It reads `.phaseproof/` and, if the last check run failed, runs the same read-only git commands as the review record to see whether code changed since. When it asks Claude to continue, it writes which check run it asked about to `.phaseproof/runs/`.
- `scripts/session.mjs` runs at session start and after compact, clear, resume or fork. It reads `.phaseproof/`, `phases/` and `docs/` and prints a short status for Claude. It runs no git. The only thing it writes is cleanup in `.phaseproof/cache/`: the facts already shown are forgotten after a compact or clear, and session records older than a week are removed.
- In a project with the Codex host installed, Codex runs `scripts/hook.mjs --host codex` before file edits and shell commands and `scripts/post.mjs --host codex` after shell commands. They read the message from standard input, the project from its `cwd`, and write the same records the Claude Code hooks do (the shell snapshot in the git directory, review records). They make no network request.
- The hook runs `node ${CLAUDE_PLUGIN_ROOT}/scripts/hook.mjs` before file edits, Bash calls and when Claude starts an agent. On an agent start, only in a project whose config has a `roles` section and only for phaseproof's own agents, it returns that call with the model and effort from the roles and appends the time, phase, role, model and effort to `.phaseproof/runs/roles-applied.jsonl`; for any other agent, or with no `roles` section, it returns nothing. For file edits and Bash calls it reads files under `.phaseproof/`, the current phase's scope and locked tests, `docs/learnings.md` and `docs/decisions/` in your project, and prints an allow or deny decision, plus any facts bound to the file being edited. To tell whether a locked test is already committed it runs `git ls-tree` and `git rev-parse`. When it shows facts it records their ids for the session in `.phaseproof/cache/`, and adds `cache/` to `.phaseproof/.gitignore` if it is missing. It makes no network calls.
- After a Write or Edit to a code file, `scripts/post.mjs` writes the time, the file's path and its modification time to `.phaseproof/cache/last-edit.json` (adding `cache/` to `.phaseproof/.gitignore` if needed), so the session status can say a review is older than the code.
- After a Write or Edit to any review in `.phaseproof/reviews/`, `scripts/post.mjs` appends one line to `.phaseproof/runs/reviews.jsonl`: the phase, the kind of review, its verdict, the number of blockers, the time and a hash of the review. `report` reads it. If branches that both saved reviews get merged, the `merge=union` rule that `init` and `approve` write to `.phaseproof/.gitattributes` keeps both sides.
- `doctor` only reads: it runs `git --version`, `rev-parse`, `cat-file -e`, `check-ignore --no-index` and `ls-files --others`, and reads `.phaseproof/`, `phases/` and the plugin's own `hooks/hooks.json`.
- After a Write or Edit to `.phaseproof/reviews/phase-NN-code.md`, `scripts/post.mjs` runs `git diff --name-only`, `git ls-files --others` and `git hash-object --stdin-paths` (without writing objects) and records paths and hashes, no file contents, in `.phaseproof/runs/`. For any other file it runs no git.
- While code is closed, `scripts/hook.mjs` and `scripts/post.mjs` run `git status`, `git rev-parse`, `git diff --name-only`, `git cat-file --batch` and `git hash-object -t tree --stdin` (without writing objects) around Bash calls to find shell writes to code. They write only short-lived records to `phaseproof/` inside the git directory (`.git/phaseproof/`, or the worktree's or submodule's own git dir), holding paths, sizes and hashes but no file contents, and never change your files.
- At gate time the test guard runs read-only git commands (`ls-tree`, `ls-files`, `diff -M`, and `hash-object --stdin-paths` without writing) to compare test files with the approval. It writes nothing to your repository.
- `scripts/phaseproof.mjs` reads and writes files under `.phaseproof/`, and runs `git rev-parse HEAD` to record the commit. `facts` runs `git ls-files` and, with `--since`, `git rev-parse --verify` and the same read-only git commands as the review record.
- Only when you have allowed an outside reviewer, `scripts/phaseproof.mjs review` sends the brief (see Outside reviewers) to it: an HTTP POST to the address in that provider's `baseUrl`, or a run of the command you allowed. It reads the key from the environment variable the provider names, and writes the reply under `.phaseproof/reviews/` and a line under `.phaseproof/runs/`. `doctor` opens a connection to a local provider's port to see if it answers, only for a provider that is allowed. Nothing else in phaseproof makes a network request.
- `check` and `gate` run the commands you list in `.phaseproof/config.json` (your tests, typecheck, lint) through your shell, in your project directory. Nothing else is executed.
- `phaseproof sim init`, `up`, `down` and `status` run the `docker` command (and `docker compose`) in your project directory, with an argument list and never through a shell: `version`, `info`, `ps`, `inspect`, `network inspect`, `logs`, `exec`, `rm`, `network rm` and `volume rm` on the containers, networks and volumes of the simulation's own compose project, `compose config`, `create` and `start`, `run` for the throwaway probe, and `pull` for the probe's image. `create` pulls and builds, so the images the compose files name are fetched from their registries by Docker, and a Dockerfile can fetch anything; pulling and building happen with the network on, before the seal exists. It writes under `sim/` (`init` only, and only in an approved phase), `.phaseproof/runs/phase-NN-sim.json` (the seal record) and `.phaseproof/cache/phase-NN-sim.compose.json` (the compose model that ran, which Docker has filled in from your environment, so it stays out of git with the rest of `cache/`). Nothing runs unless you or the agent type `sim`; `doctor` runs `docker version`, `compose version`, `info` and `image inspect` only in a project that has `sim/sim.json`.
- `phaseproof proof` does what `sim compare` does, then reads the run records, the project's env files (values, only to hide them in the report), `sim/` and the phase's scope, and writes under `.phaseproof/proof/`, `.phaseproof/runs/` and, with `--out`, the folder you name (after `git check-ignore` when it is inside the project). It makes no network request of its own.
- No telemetry, no packages are downloaded by phaseproof itself, and nothing leaves your machine unless you allowed an outside reviewer. The researcher and ship-verifier agents use Claude's own WebSearch and WebFetch tools when a skill asks them to.

## Examples

`examples/` holds two small demo systems, an orders service and a chat page, for trying phaseproof on something real. They are demos, not part of the plugin, and `examples/README.md` says how to start them. `examples/orders/sim/` is the simulation for the orders service, built with `phaseproof sim init` and committed so you can read it and run `phaseproof sim up` on a copy. `examples/chat/sim/` is the chat page's: a realtime scenario and a browser scenario that leaves a video and four named screenshots (`planted/moved-button.patch` moves the send button, and `sim compare` flags `composer` and nothing else).

## Requirements

- Claude Code with plugin support, and Node.js 20 or later on `PATH` (the hook and the gate script are plain Node, no dependencies)
- Access to the models the agents use. On a plan without Opus, run `phaseproof roles preset lean`.

## Privacy

No server, no telemetry, nothing collected; with an outside reviewer you allowed, the phase docs and diff go to it. See [PRIVACY.md](PRIVACY.md).

## Status

v0.19.0. The gate script, the hooks and their tests are done. The skills and agents are new and will change as they get used on real projects. Issues and PRs are welcome.

## Related projects

- [obra/superpowers](https://github.com/obra/superpowers): a broad skills library for Claude Code
- [github/spec-kit](https://github.com/github/spec-kit): spec-driven development toolkit
- [dsnger/dev-workflow-kit](https://github.com/dsnger/dev-workflow-kit): spec-driven workflow with cross-model review gates

## License

MIT
