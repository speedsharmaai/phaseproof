# Learnings

What earlier phases taught. Read before planning or reviewing a phase.

## Phase 01 - roles and models

Probed on Claude Code 2.1.333 with a throwaway plugin and headless `claude -p` (12 runs on haiku).

- A subagent start reaches `PreToolUse` as tool name `Agent`, with `tool_input.subagent_type` (a plugin agent arrives as `<plugin>:<agent>`, for example `phaseproof:code-reviewer`), `description`, `prompt` and `run_in_background`. The input carries no `model` or `effort` unless the caller set one, and the hook's own top-level `effort.level` is the session's, not the subagent's. -> the role hook matches on `Agent` and reads `subagent_type`. (applies to: hooks/hooks.json, src/cli/io/pre-tool.ts, src/phase/roles/, src/phase/io/roles/)
- Returning `hookSpecificOutput.updatedInput` with `model` set to an alias is honoured: the subagent ran on haiku although its file says sonnet (the run's model usage listed haiku only). -> the hook changes the call instead of refusing it, so the refuse-a-mismatch fallback is not built. (applies to: src/cli/io/pre-tool.ts, src/phase/roles/, src/phase/io/roles/)
- `effort` in `updatedInput` is honoured too: the subagent's own tool calls arrive at the hook with `effort.level` `max` and `agent_type` `rprobe:pa`, where the agent file says `low`. -> effort is applied, not advice. (applies to: src/phase/roles/, src/phase/io/roles/, src/cli/io/)
- The hook's input has no `model` field on 2.1.333 (it arrives from 2.1.345), so the model that was asked for is the only record phaseproof can make. -> `roles-applied.jsonl` stores what the hook asked for, and the README says so. (applies to: src/phase/roles/, src/phase/io/roles/, src/reviews/io/history.ts, README.md)
- A hook that returns `updatedInput` does not override the user's permission rules: with `permissions.deny` on `Agent(rprobe:pa)` passed by `--settings`, the agent start was refused with and without the hook changing the call (the rule was proven to bite in the run without the hook). An `ask` rule written the same way did not match in either run, so a prompt that would have appeared is untested. A `touch` that headless default mode denies stayed denied with the hook on, but that was the sensitive-file guard and shows little. The hook sets no `permissionDecision` for agent starts. -> never add `permissionDecision: allow` to the role answer. (applies to: src/cli/io/pre-tool.ts, src/phase/roles/, src/phase/io/roles/)
- The role hook writes its record line when it answers, before Claude Code applies permission rules, so an agent start that a deny rule then refuses still leaves a line in `roles-applied.jsonl`. -> read the record as starts asked for, not starts that ran. (applies to: src/phase/roles/, src/phase/io/roles/, src/reviews/io/history.ts)
- Three code reviews each found a way round a rule that made `approve` refuse a docs review made on an unsigned model, because the session itself saves the review text and nothing ties it to the reviewer that wrote it. -> the docs and design reviewer's model is recorded and shown at approval, not enforced; the model that checks the code after approval is enforced by the signed table and the gate. Do not order starts and saves by timestamp: two events can land in the same millisecond. (applies to: src/cli/io/, src/closing/, src/phase/roles/, src/phase/io/roles/, src/reviews/io/history.ts)
- The hook found the approval by the phase text in state.json, so "1" or `{}` made it fall back to the live config, and the gate compared the record's phase as a string. -> pad the phase everywhere with `padPhase`, leave working roles alone when the phase is unreadable but record the start with no phase (in a project that uses roles), and have the gate count every working-role start after the approval whatever phase its line names. The record is matched by position and hash, so a rewind or merge of `.phaseproof/` needs a new approval; do not add a merge=union rule for it. (applies to: src/phase/roles/, src/phase/io/roles/, src/gate/io/write.ts)

## Phase 02 - outside reviewers

Real trial on 2026-12-12: a one-task phase in a temp git project, Codex CLI 0.160.0 (model gpt-5.6-luna, from ~/.codex/models_cache.json) and Ollama llama3.1:8b, each asked once for a docs review and once for a code review.

- `codex exec --sandbox read-only --skip-git-repo-check --ephemeral -m <model> -o <file> -` read the brief from standard input and wrote its last message to the file; every reply began with a `VERDICT:` line. Docs review took 35 s and returned a real FAIL (a Check that `node --test` could pass with no code, a scope with no user), code review took 44 s and returned PASS, and `git status` was the same before and after. -> the built-in `codex` entry is those flags; `--ephemeral` keeps its session out of `~/.codex`. (applies to: src/phase/providers/, src/phase/io/providers/, src/reviews/io/command.ts)
- Ollama's OpenAI endpoint at `localhost:11434/v1/chat/completions` answered a 2 KB brief in 16 s (docs) and 21 s (code) with a `VERDICT:` line each time, but it said PASS to the docs the larger model failed. Its context is the model's, and Ollama cuts a longer brief without an error, so the built-in `maxChars` for Ollama and LM Studio is 16,000. -> a small local model is a second opinion, advisory by default. (applies to: src/phase/providers/, src/phase/io/providers/, README.md)
- The model name comes from the config, which the agent can edit, so the verdict is read from the reply only, never from the header line the script adds, and the model is held to `[\w.:/@+-]`. (applies to: src/reviews/verdict.ts, src/phase/roles/, src/phase/io/roles/)
- `tests/sim-release.test.ts` and `tests/sim-drift.test.ts` pin the version and the newest changelog entry, and `sim-release` also counts a position from the top of the changelog, so a release bump changes both. (applies to: tests/sim-release.test.ts, tests/sim-drift.test.ts, package.json, CHANGELOG.md)
- Provider addresses: DeepSeek, Gemini, Ollama and LM Studio are from `_launch/research-1.0.md` section 2; OpenAI, Groq and OpenRouter (`api.openai.com/v1`, `api.groq.com/openai/v1`, `openrouter.ai/api/v1`) were written from the providers' documented base URLs and not exercised, since the trial used no paid key. (applies to: src/phase/providers/, src/phase/io/providers/)

## Phase 03 - the Codex host

Probed on 2026-12-12 with Codex CLI 0.160.0 (model gpt-5.6-luna), a throwaway logging hook in a temp project's own `.codex/hooks.json`, about thirteen short runs. Facts about the hook config and trust come from OpenAI's Codex hooks page (`developers.openai.com/codex/hooks`, which redirects to `learn.chatgpt.com/docs/hooks`) and were then checked against the CLI.

- A file edit reaches `PreToolUse` as `tool_name` `apply_patch`, with the whole patch text in `tool_input.command` and no path field. The paths come out of the `*** Add File:`, `*** Update File:` and `*** Delete File:` lines, and a move is an Update line followed by `*** Move to:`. Paths arrive relative (`src/a.js`) or absolute, depending on what the model wrote, so the adapter resolves them against the message's `cwd`. A shell command is `tool_name` `Bash`, `tool_input.command`. Recorded messages are in `tests/fixtures/hosts/codex/messages.json`. -> read every path of a patch, source and destination, and resolve against `cwd`. (applies to: src/hosts/codex.ts, tests/fixtures/hosts/codex/messages.json)
- A before and an after message for one tool call carry the same `tool_use_id` (`exec-<uuid>`), for `apply_patch` and for `Bash`. `PostToolUse` also fires when the shell command exits non-zero (a command that wrote `src/b.js` and then `exit 3` was reported), so there is no separate failure event. -> the shell guard pairs its snapshot and its comparison by that id, as it does on Claude Code. (applies to: src/cli/io/post-tool.ts, src/gate/io/verify.ts)
- Refusing: a JSON answer with `hookSpecificOutput.permissionDecision: "deny"` and a reason, or exit code 2 with the reason on stderr, both stop the call, and the agent sees `Command blocked by PreToolUse hook: <reason>`. After a command has run, `{"decision":"block","reason":...}` from `PostToolUse` replaces the tool result with the reason and the command's effect stays (the file was written), which can mislead the model into saying the command did not run, so the report says in words that it did. A `systemMessage` did not show in `codex exec` output. -> the report text must say the command ran and what it changed. (applies to: src/gate/io/snapshot.ts, src/hosts/codex.ts)
- A hook that times out, exits 1, or names a program that does not exist is a failed hook and the call goes ahead: a patch with a hook that hung past its 10 second limit still wrote the file. Only a deny or exit 2 stops a call. -> Codex fails open on a broken hook, and the README says so. (applies to: README.md, src/install/hosts.ts)
- Codex's shell has no terminal: standard input, output and error are not terminals, `TERM=dumb`, `tty` prints "not a tty". -> the terminal rule for the short command stops an agent on Codex that runs `phaseproof approve` without any faking, so the hosts table says it is a second barrier there, and the hook's text rule is the first. (applies to: src/install/hosts.ts, src/entries/bin.ts)
- Project hooks load only for a trusted project, and each hook also needs its own persisted trust, tied to a hash of the handler. Neither is a flag. `codex exec` in a git repository trusts the project by itself and writes `[projects."<path>"] trust_level = "trusted"` into the owner's `~/.codex/config.toml`, once per new folder, which would leave an entry per test project. The supported route that touches nothing in `~/.codex`: pass `-c 'projects={ "<dir>" = { trust_level = "trusted" } }'` to both `codex app-server` and `codex exec`, read each hook's `key` and `currentHash` from the app server's `hooks/list` request (it lists the project's hooks with a `trustStatus`), and pass `-c 'hooks.state={ "<key>" = { trusted_hash = "<currentHash>" } }'` to `codex exec`. A dotted `-c hooks.state."<key>".trusted_hash=...` does not work, because the key contains dots. The config file's hash was identical before and after such a run. `app-server` is marked experimental, so the end-to-end script skips with a reason if `hooks/list` fails. `--dangerously-bypass-hook-trust` also works and is not used. (applies to: tests/e2e/codex.ts)
- `codex exec` with a prompt argument also reads standard input when it is piped and not closed, and waits for it to end. -> the end-to-end script passes empty input. (applies to: tests/e2e/codex.ts)
- Codex reads project skills from `.agents/skills/<name>/SKILL.md` (frontmatter `name` and `description`) in every folder from the working directory up to the repository root, and `AGENTS.md` from the project. The hook `command` is one string, so a path with spaces is quoted inside it. (applies to: src/install/)
- A hook run by Codex inherits the environment of the process that started Codex, `CLAUDE_*` variables included, but has no `CLAUDE_PROJECT_DIR`. The adapter takes the project from the message's `cwd` only. (applies to: src/cli/io/pre-tool.ts, src/cli/io/post-tool.ts)
- Phase 02 tests pinned eight built-in providers, a config error for a first entry with a provider, and an allowed short name; this phase's contract changes all three, so those tests were changed on the planner's decision and `claude` is an ordinary ninth built-in. (applies to: src/phase/providers/, src/phase/io/providers/, src/phase/roles/, src/phase/io/roles/)

## Phase 15 - TypeScript, in small files

Measured on 2026-12-23 on the code of 1.0.3, before anything moved. Apple M1 Pro, macOS, Node 22.23.4.

| What | At 1.0.3 |
|---|---|
| Files in `scripts/` and `bin/` | 71: 68 `.mjs` with 11,474 lines, and 3 data files with 31 lines |
| Longest files | `stack.mjs` 748 lines, `phaseproof.mjs` 735, `proof/redact.mjs` 681, `stack-read.mjs` 529 |
| Longest functions | `scanStack` 416 lines, `runOnce` 145, `createFaults` 131, `simUp` 115, `words` 114 |
| Lines with `let` or `var` | 325, all of them `let` |
| `catch` clauses | 193. 132 never read the error, and 40 have no statement in them |
| Lines over 140 characters | 747 |
| Tests | 1,045 in 51 files with 8 helper files, without the golden test. 47 of the 51 name `scripts/` |
| Coverage, without the golden test and the Docker tests | 97.83% of lines, 91.75% of branches, 98.29% of functions |
| Hook start-up, median of 25 runs | 50 to 53 ms for a write, 50 to 51 ms for a shell command. An empty `node -e 0` takes 30 to 31 ms |

The same on 2026-12-28, before the release of 1.0.5.

| What | At 1.0.5 |
|---|---|
| Files in `src/` | 473 `.ts` files with 29,559 lines, and 2 data files. Longer than before: formatting, types, imports, and the fixes of #85 |
| Longest file, longest function | 195 lines, 37 lines |
| `let`, `var`, `enum`, `any`, type assertions, lint exceptions | 0 each |
| Tests | 1,880 in 124 files, without the golden test |
| Coverage, without the golden test and the Docker tests | 98.82% of lines, 94.2% of branches. c8 counts these, and Node counted the ones above, so the two are not quite the same measure |
| Hook start-up for a write, median of 60 runs turn by turn, twice | 45.5 and 44.4 ms. In the same runs 1.0.3 took 49.4 and 47.3, 1.0.4 took 43.5 and 42.6, and an empty `node -e 0` took 29.4 and 28.6 |

How to measure again:

- Source: parse every `.ts` under `src/`; for 1.0.3 it was every `.mjs` under `scripts/` and `bin/`, which are built files now. Count lines, variable declarations that are not `const`, `catch` clauses whose body does not use the error, and the line span of each function.
- Coverage: `npm run coverage`. The numbers of 1.0.3 came from Node's own coverage (`node --test --experimental-test-coverage`, with `scripts/` and `bin/` included and the golden test left out), which was possible while the source was plain JavaScript. One test with a time limit ("hostile 1 MB inputs") can fail under coverage on a busy machine; the numbers stand.
- Hook start-up: on a quiet machine (load under 10), make the stored project of `tests/fixtures/shipped/project/` in a temporary folder, with code open. Start `node scripts/hook.mjs` once to warm up, then 25 times or more, each with a `Write` message for `src/a.js` on standard input and `CLAUDE_PROJECT_DIR` set, and take the median of the wall times. Time `node -e 0` the same way, so that the two can be compared on another machine.

What the golden test taught:

- A hash made from a file that holds a temporary path or a time differs on every run. The test hides a hash only when it can make the same hash from a file that holds such a value, so a hash of fixed content is still compared. (applies to: tests/fixtures/shipped/lib/mask.mjs)
- `sim up` starts the containers and looks at them at the same moment, and either order shows on some runs only. A look before the start prints a line about waiting and makes two more calls. A look that reads the fake's state half written fails and is tried again, which adds one call. So the fake holds the look until the start has happened, and replaces its state file whole. (applies to: tests/fixtures/shipped/fakes/docker.cjs)
- Calls that phaseproof makes side by side arrive in any order, so the recording sorts them. (applies to: tests/fixtures/shipped/lib/record.mjs)
- A hidden hash is named after the form and the file it was made from. A plain number would let a hash of the wrong file pass. (applies to: tests/fixtures/shipped/lib/mask.mjs)
- On Windows only the backslashes after a hidden folder are turned into `/`. Inside JSON a path has two or four of them, so a single one there is an escape such as a new line. (applies to: tests/fixtures/shipped/lib/mask.mjs)
- A test that gives a process only git and Node on `PATH` must add `System32` on Windows, because a timed out check is stopped with `taskkill`, which Node finds only through `PATH`. (applies to: src/entries/run-check.ts, tests/fixtures/shipped/lib/sandbox.mjs)

## Phase 17 - who depends on this

- In a project below the top of its repository, git prints some paths from the top and takes others from the project folder. One list stopped there, and the gate read the missing list as "nothing to ask". -> a git call that fails refuses the gate, and the tests have a project below the top with a changed binary file in it. (applies to: src/affected/, src/closing/io/dependents.ts)
- A test for a planted git directory passed on the code it was meant to catch, because the planted one had no commit and git stopped earlier. -> a test for something that must not happen also shows that it does happen without the guard. (applies to: tests/affected-parts.test.ts, src/gate/io/git.ts)
- `git rev-parse --verify --end-of-options <name>` says that every name is missing on git before 2.30. -> refuse names that start with "-" before they reach git. (applies to: src/affected/io/base.ts)
- git on Windows writes a folder as `C:/Users/runneradmin/...` where Node has `C:\Users\RUNNER~1\...`. -> compare `realpathSync.native` of both in a test. (applies to: tests/)
