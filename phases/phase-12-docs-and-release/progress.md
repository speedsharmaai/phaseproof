# Phase 12 progress

## Start of the phase

`npm view phaseproof version` on 2026-12-22: `E404`, the name is not on npm.

## Built

- The long README sections moved word for word to `docs/`, with one-line stubs, in a commit of their own (`0c5a125`). Every non-blank line of the README at `2edc41d` was in the README or a new page at that commit. The tests that read those paragraphs read the pages, patterns unchanged.
- Seven guide pages and eight reference pages.
- `tests/docs.test.mjs` and `tests/leaks.mjs`: reference pages against the script's own lists, stability marks, relative links, leaks in the sample reports.
- `tests/readme.test.mjs` and `tests/markdown.mjs`: commands, skills, links and headings. The 12,000 byte limit is not asserted.
- Lists exported and used where they live: `COMMAND_NAMES`, `CONFIG_KEYS`, `SCOPE_LINES`, `ADR_LINE`, `ENTRY_KEYS`, `PROVIDER_FIELDS`, `STEP_KINDS`, `SCENARIO_KEYS`. No behaviour changes.
- `tests/e2e/readme-walkthrough.mjs`, with unit tests in `tests/walkthrough.test.mjs`.
- `repository` in `package.json`. The version is unchanged.

`npm test` with these in the tree: 1013 tests, 1009 pass, 0 fail, 4 skipped. At `2edc41d`: 988 tests, 984 pass, 4 skipped.

## Walkthrough

On macOS, Claude Code 2.1.354 and Codex CLI 0.160.0, before the merge, with `--source` set to this repository.

| Run | README read | Result |
|---|---|---|
| Claude Code | `README.md` as at `0c5a125` | PASS in 361 s |
| Codex CLI | `README.md` as at `2edc41d` (`--readme`) | PASS in 133 s |
| Claude Code | the draft, `_launch/phase12-readme.md` (`--readme`) | PASS in 231 s: installed 0.19.0 from the two separate install blocks, gate on at 52 s, docs reviewed PASS, write refused, approved by the script path, write allowed |
| Codex CLI | the draft | PASS in 74 s: clone, `mkdir -p`, link, init, install, allow, `review docs` PASS, write refused, approved, write allowed. Nothing appeared in the real `~/phaseproof` or `~/.local/bin` |

| Claude Code | `README.md` at `bf469f6` | FAIL at approve: kickoff planned a first phase with screens, and the README did not name the design step |
| Codex CLI | `README.md` at `bf469f6` | PASS in 58 s, with checks the script had chosen itself |
| Claude Code | `README.md` at `1e98108` | PASS in 420 s, installed 1.0.0 |
| Codex CLI | `README.md` at `1e98108` | FAIL at approve: the README's own `init --check "npm test"` ran in a project with no `package.json`, and the docs reviewer said the phase could not close |
| Codex CLI | the same README, the script's project now has a `package.json` | PASS in 50 s |

The README now names `/phaseproof:design 01`, for a phase with screens. The script runs that step when the phase has a `screens.md`, and its kickoff answer asks for a command-line tool, so the step itself has not been walked.

The script leaves `ANTHROPIC_*` variables out of the run, so the owner's own sign-in is used. It plays the owner for `install`, `allow` and `approve` by the script path. The README's short-name wording for those steps, typed by a person in a terminal, has not been tried yet.

For Codex the README has no first-phase commands, so the script writes a small `package.json`, `scope.md` and `tasks.md` itself.

## Adopt guide check

A headless session given the text of `docs/guide/adopt-an-existing-project.md` and a copy of `examples/orders` without `sim/` and `.phaseproof/`, plus one sentence: the plugin is installed, decide any question yourself. In 8 minutes it wrote `docs/stack.md` and `.phaseproof/stack.json`, planned phase 01, and its final message named `/phaseproof:approve 01` and `/phaseproof:build`. It committed the setup on a new branch, and read the code itself instead of sending the explorer for each kind of service.

## Found, not fixed

- The README said `/phaseproof:phase 01 sign-in` after a kickoff that names its own phase 01, so the phase skill stopped and asked. Fixed: the README now says `/phaseproof:phase 01`.
- The `ln -s` in the old README fails on an account with no `~/.local/bin`. Fixed: the other tools guide and the draft say `mkdir -p` first, and the walkthrough runs that line.
- The first request to a mock (WireMock) is slow while its JVM warms up. On a busy laptop it took over 2 s, the orders app timed out at 2 s, and `broker-restart`, which runs first, failed in the before run although nothing was wrong. The mock's health check passes before it is warm. To be fixed after 1.0.0.
- The claude reviewer fails with exit code 1 when the calling shell carries an API key that takes over from the sign-in; the error is the tool's own warning line, which does not say what to do.
- The timing test `hostile 1 MB inputs finish the whole run in seconds` (`tests/stack.test.mjs`) failed once at 5183 ms with a load average above 19, and passed on the next run.
- `npm test` on a clone of `0c5a125` had one failure out of 988 the first time and none the second. The failing test's name was not kept.

## The guide's Docker output, run again

On 2026-12-22, on a prepared copy of the orders example with the planted rounding change: `stack`, `approve` with proof (18 files signed), `sim up` (44 s), `sim status`, `sim down`, `sim compare` (13 scenarios, only `order-total` changed, 325 s), and a `sim run` whose code was edited while it ran, which could not count. The simulation guide shows that output, trimmed. The proof report excerpts are from the sample runs. The gate's PASS output in the first guide is from a demo whose review file was written by hand, and the page says so.

## The 1.0 release

- The README is `11,988` bytes. The two `/plugin` commands stand in separate blocks, because pasted together they reach Claude Code as one message. The phase command is `/phaseproof:phase 01`, without a name, since kickoff has already named the phase.
- The sample reports: orders passed 13 of 13, chat 2 of 2, 380 KB with the zips. Neither holds a home folder path, a user name or a host name.
- The pictures passed the design review in the second round. The four old ones are gone.
- The code review failed `bf469f6` with 1 blocker, 6 majors and 9 minors, all in the docs, the tests and the walkthrough. It passed `1e98108` with 5 new minors, which are fixed too.
- `npm test` at `1e98108`: 1018 tests, 1014 pass, 0 fail, 4 skipped.
- `npm pack --dry-run`: 134 files, 258.5 kB. Nothing is published.
- Still to do by the owner, once: type the short-name steps (`phaseproof install`, `allow`, `approve`) in a terminal of their own.

## Limits in the README at the start, and where each is now

"gate" is `docs/guide/what-the-gate-cannot-stop.md`, "models" `guide/models-and-reviewers.md`, "tools" `guide/other-tools.md`, "sim" `guide/simulate-a-system.md`, "proof" `guide/read-a-proof-report.md`, "commands" `reference/commands.md`, "facts" `reference/bound-facts.md`, "runs" `reference/what-it-runs-and-sends.md`.

| Limit | Now in |
|---|---|
| Only the owner approves; "just write the code" does not count | gate, Owner-only commands; guide/start-a-project |
| No network request unless an outside reviewer is allowed; installs nothing; no Docker client or browser bundled | runs |
| Only `sim` runs other programs; `--ref base` uses a temporary worktree | runs, The simulation |
| Hooks never modify or delete files | runs; gate, The shell guard |
| Stack scanner: fixed list of what counts as runtime | commands, The stack scanner |
| Stack scanner: what the import and Gradle readers and the YAML reader do not read; skipped folders | commands, What the scanner does not read |
| Stack scanner: env values never read; env key alone is not a dependency; runs nothing, no network | commands, The stack scanner |
| Stack pass that writes `docs/stack.md` is Claude Code only | commands, The stack scanner |
| Sim: an image supplied for "before" is never pulled and is recorded as not built here | sim, Compare |
| Sim: the run record holds no bodies, messages or headers; a run cannot count if code or seal moved | sim, Compare |
| Sim: noisy is not a change; unlisted changes fail | sim, Compare |
| Sim: host-mode browser is never proof; browser image about 1 GB, pulled once | sim, Write scenarios |
| Sim: on Windows no `npx` or `.cmd`; a stop kills only the direct child | sim, Write scenarios |
| Sim: `realtime` needs Node 22; last 3 runs keep evidence | sim, Write scenarios and Compare |
| Sim: online runs are owner only, real requests with real keys, not sealed, never proof | sim, Running against the real API |
| Sim: `sim/` is closed before approval; proof signs it; a different `docker` or daemon is refused | sim, Write the simulation and Make it part of the gate |
| Sim: kill -9 leaves containers and, online, keys in `cache/`; Ctrl-C during inspection is late | sim, Other limits |
| Sim: online has no seal; drift sees only scenario calls run both ways | sim, Other limits |
| Sim: seal checked at start and end only; replaced `docker`, context, config folder, compose plugin not seen | sim, What the seal cannot see |
| Sim: `receive` counts only later messages; overlay command not refused; disguised sleep passes; a scenario that cannot fail proves nothing | sim, Other limits |
| Sim: pulls and builds happen with the network on | sim, What the seal cannot see; runs |
| Sim: mock redaction never matches secret values; bind mounts, door image, published ports rules | sim, What the seal cannot see |
| Sim: oldest compose 2.18; what `doctor` warns about | sim, What the seal cannot see |
| Sim: the simulate skill is Claude Code only | sim, Write the simulation |
| Proof: what redaction hides and misses, its limits, and that pictures and video are not checked | proof, Secrets |
| Proof: a partial run says NOT COMPLETE; `--no-run` writes no record; `--out` must be ignored by git | proof |
| Proof: never uploaded; sharing shares what the app showed | proof, Secrets |
| Proof: gate requirements, and a check that rewrites code is refused | proof, When the gate asks for it |
| Proof: trusts `docker`; record can be written by a shell command that hides the folder; scenarios prove only what they check | proof, What a proof record cannot rule out |
| Models: aliases only; Fable never a default | models, Change a model; reference/config |
| Models: docs and design review model recorded, not enforced | models, When a model change needs your approval |
| Models: roles cover phaseproof's agents only; permission "ask" not tested; hook sets no permission | models, What this cannot promise |
| Models: record of starts matched by position, approve again after a rewind; three gaps | models, The record of agent starts |
| Models: the asked model may be re-run older; env variables override; no fallback on a plan without a model; hooks disabled | models, What this cannot promise |
| Plan without Opus: `roles preset lean` | models, What this cannot promise |
| Outside: second family not shown to find more; advisory unless required | models, Add a reviewer from another AI |
| Outside: config alone sends nothing; command path recorded | models, Allow it |
| Outside: secret-looking and binary files left out; over `maxChars` refused | models, What is sent |
| Outside: three rounds; record chain; what a rewind can and cannot do; forging chain and anchor | models, Rounds and records |
| Outside: command reviewer reads everything; faking a review; keys visible to commands; text match; no verdict; local model truncation; provider outage | models, What outside review cannot do |
| Owner-only rule: what is caught, missed and wrongly refused, 64 KB | gate, Owner-only commands |
| Tools: levels; nothing supported because it ought to work; which are untested | tools; reference/hosts |
| Tools: package runner and clone, `install` writes only in the project | tools, Install into Codex |
| Codex: trust is the owner's; gate off and unseen without it | tools, Trust it in Codex |
| Codex: shell writes reported not undone; reviews fetched by the script | tools, What is different on Codex |
| Codex: fail-open hook, absolute path, patch reading, MCP writes, no nudge, `allow` and links, `claude` provider little used, Windows, rewind of `hosts.json`, `AGENTS.md`, hook config edits | tools, Limits on Codex |
| Copilot, Gemini, Antigravity: shell writes unseen, config removal by shell, admission, sandbox, timeouts, unread keys, exit codes, headless soft-deny, hook time | tools, Copilot, Gemini and Antigravity |
| Gate: what closes code, quick is the owner's, one folder per phase, unparsable input allows | gate, What the gate does |
| Gate: locked test rules and what locking cannot stop, fixtures | gate, Locked tests |
| Gate: runner config can empty a command; `scope.md` read as plain text | gate, Locked tests |
| Gate: budget counting rules | gate, Warnings about tests and size |
| Gate: config binding covers the command text only; old approvals unchecked | gate, Changed settings |
| Gate: shell text match on records and owner commands | gate, Owner-only commands and The script's records |
| Gate: review record trusts the saver; submodules; assume-unchanged; other save routes | gate, The code review and the gate |
| Gate: test comparison warns only, and where it is unreliable | gate, Warnings about tests and size |
| Gate: stop hook and session note limits | gate, Reminders, not enforcement |
| Gate: without git several checks are off; 10 minute check limit; 2 minute Bash call | gate, Without git; commands |
| Gate: guardrail not a boundary; everything the shell guard cannot see; large files | gate, top and The shell guard |
| Facts: at most 3 per edit, 20 at review, once per session, 256 KB, never an allow, docs-only never checked | facts |
| Runs and sends: no telemetry, no downloads by phaseproof, agents use Claude's web tools | runs |
| Node 20 or later, no dependencies | guide/start-a-project; kept in the README |
| "The skills and agents are new and will change" (Status) | Gone: at 1.0 the command and skill names are promised stable (decision 0008) |

New in this phase, as the scope asks: outside reviewers see the diff, hosts that fail open, what the seal check does not cover, and what a simulation cannot say about production. All are in `guide/what-the-gate-cannot-stop.md`.
