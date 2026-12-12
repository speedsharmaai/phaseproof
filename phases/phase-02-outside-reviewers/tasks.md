# Phase 02 tasks

## 1 · Owner-only actions

- [x] `scripts/lib/owner.mjs`: the one list of owner-only actions (in this phase `approve` and `allow`) and one function that says whether a shell command runs any of them
- [x] The function looks for the script's name wherever it appears in the command, not for a list of runners: `phaseproof.mjs` by any path, with or without quotes; a bare `phaseproof`; and `phaseproof` as the last part of a package name or address, which covers `npx`, `npm exec`, `pnpm exec`, `pnpm dlx`, `yarn dlx`, `bunx` and a GitHub address such as `github:speedsharmaai/phaseproof`. The action is matched as the script's first argument, together with any flags the list names for it, so later entries such as `sim run --online` and `hosts --record` fit the same matcher
- [x] `decide` uses it in place of the old `approve`-only pattern. The refusal message names the action and says the owner runs it
- [x] `skills/allow/SKILL.md`: marked so the model cannot call it, same shape as the approve skill

**Check:** `node --test tests/owner-only.test.mjs` passes: 20 spellings of `approve` and `allow` are each refused (script path, quoted path, bare command, six package runners and a GitHub address, each for both actions), 4 look-alikes are allowed (`grep approve notes.md`, `echo "phaseproof approve"` inside a heredoc to a docs file, `git commit -m "allow list"`, `phaseproof status`), and every earlier hook test still passes unedited.

## 2 · Providers and the allow record

- [x] `scripts/lib/providers.mjs`: the built-in entries as data, and `loadProviders(root)` merging the config's `providers` over them
- [x] HTTP kind: base URL, the name of the key's environment variable, optional extra headers, a context limit
- [x] Command kind: an argument list with `{model}`, `{out}` and `{prompt}` placeholders, a time limit, and whether the brief goes in as an argument or on standard input
- [x] Problems are reported with their key: unknown kind, base URL that is not http or https, a command that is not an array, a missing key variable name
- [x] `phaseproof allow <provider>`: print the provider's kind, address or command, key variable name, and what it will be able to see (the two sentences in scope, one per kind); then write its settings and their hash to `.phaseproof/approvals/providers.json`. For a command-line tool, resolve the program to its full real path and record that too
- [x] Running `allow` again for a provider resets its round count for the current phase
- [x] `phaseproof allow --remove <provider>` takes the allowance away
- [x] `phaseproof providers` lists each one: kind, where it points, allowed or not, changed since allowed, and ready or not (tool on PATH, key variable set). It never prints a key
- [x] Roles accept `provider` and `required`, and `code-reviewer` and `doc-reviewer` accept a list whose first entry has no provider. A list that starts with an outside provider is refused, naming the key. A list with one entry and no provider hashes the same as that entry written alone, so a project that set a role in 0.10 keeps its approval

**Check:** `node --test tests/providers.test.mjs` passes: the 8 built-ins load; a config provider overrides one field of a built-in; 6 malformed entries are each refused with the expected key; a provider is "not allowed" until `allow` runs and "changed since allowed" after its base URL is edited; `allow codex` prints "can read every file in it" and records a full path; and with `OPENAI_API_KEY=sk-test-123` set, the output of `phaseproof providers` contains "ready" and does not contain `sk-test`.

## 3 · Build the brief

- [x] `scripts/lib/brief.mjs`: assemble the reviewer's instructions (the body of the matching file in `agents/`), scope.md, tasks.md, the bound facts, and for code the diff since the base plus the contents of untracked files that git does not ignore, so ignored secrets and `node_modules` are never sent
- [x] For HTTP reviewers add: "you cannot run commands or open other files; the gate runs the tests; judge what is here, and say so when you would need more"
- [x] Leave out secret-looking files and binary files, and list their names in the brief
- [x] Measure the brief. Over the provider's limit, refuse with both numbers and the three largest files

**Check:** In a fixture repo with a `.env` file and a 2 MB generated file in the diff: the brief contains neither file's content, names both as left out, and a provider entry with a 10,000 character limit is refused with a message that includes the brief's size.

## 4 · Call the reviewer, and count

- [x] `review` refuses a provider that is not allowed, or whose settings no longer match the allow record, before anything is sent, and says which
- [x] HTTP: one POST to the chat endpoint with the brief, a 5 minute limit, one retry on a 429 or a 5xx after the delay the server asks for, and a clear message for 401, 404 and a refused connection
- [x] Command: run the program at the path recorded by `allow`, not whatever is first on PATH, in the project folder with its read-only flag, a 15 minute limit, and stop everything it started when the limit passes. Compare `git status` before and after and report any change
- [x] Save the reply word for word to `.phaseproof/reviews/phase-NN-<kind>.<provider>.md`, with a first line the script adds: provider, model, time
- [x] In the same step, write to `.phaseproof/runs/outside-reviews.jsonl`: phase, kind, provider, model, verdict, a hash of the saved file, and a fingerprint of what was reviewed (the code for a code review, the docs for a docs review). The script takes the fingerprint itself; nothing here depends on a hook firing
- [x] Rounds: refuse to call a reviewer whose last call has the same fingerprint ("nothing changed since its last review"), and refuse a fourth call for the same phase and kind until the owner runs `allow` for that provider again
- [x] A reply with no `VERDICT:` line is saved and counted as "no verdict"
- [x] `phaseproof review docs|code [--only <provider>]` prints one line per reviewer: verdict, blockers, time taken, round number

**Check:** `node --test tests/outside-review.test.mjs` passes against a local test server and a fake command-line tool: a provider present in the config but not allowed receives 0 requests; a PASS reply and a FAIL reply are each saved unchanged; a second call with unchanged code is refused and the server sees 1 request in total; a fourth call in one phase is refused and works again after `allow`; a fake tool of the same name placed first on PATH is not the one that runs; a 429 is retried once; a hung command is stopped at its limit; and the key appears in no file under `.phaseproof/`.

## 5 · Protect the reviews and wire the gate

- [x] The hook refuses file-tool writes to `reviews/phase-NN-<kind>.<provider>.md` and to `approvals/providers.json`. The Claude review files (`phase-NN-code.md` and the others without a provider in the name) stay writable, as today
- [x] `approve` prints, per outside reviewer: name, model, command or host name, required or advisory. It refuses a required reviewer whose provider is not allowed
- [x] `approve` requires, for each required outside doc reviewer: a review file whose hash matches the record, a PASS verdict, and a fingerprint equal to the current docs
- [x] Providers and reviewer lists are part of the approval's hash, under the same "only when present" rule as roles
- [x] `gate` still requires the usual code review. For each required outside reviewer it also requires: a review file whose hash matches the record, a PASS verdict, and a fingerprint equal to the current code. The refusal names the reviewer and says which of these failed
- [x] An advisory reviewer's FAIL is a gate warning with its first three blockers
- [x] `block` also applies when a required outside reviewer has failed in its third round
- [x] `status` and `report` list each reviewer's verdict and round

**Check:** In a temp project with Ollama allowed as a required second code reviewer: after a FAIL reply `phaseproof gate` exits 1 and names `ollama`; after a PASS reply it passes; after a one-line code edit it refuses with "older than the code"; after the saved review file is edited by one character it refuses with "does not match what the script saved"; `phaseproof approve` refuses while a required outside doc reviewer has not passed the current docs; and from headless Claude Code, a Write to `.phaseproof/reviews/phase-01-code.ollama.md` is refused.

## 6 · Skills

- [ ] `skills/build` and `skills/phase`: after the Claude review is saved, run `phaseproof review code` (or `docs`) when outside reviewers are configured, and treat a required FAIL like any FAIL: its blockers go to the builder
- [ ] When `review` refuses because a provider is not allowed, the skill stops and tells the owner the one command to run. It does not edit the config to get around it
- [ ] `doctor`: for each configured provider, say what is missing (not allowed, tool not found, key variable not set, local server not answering)

**Check:** With headless Claude Code and the fake command-line reviewer allowed as advisory: `/phaseproof:build` ends with the gate passing, the outside review file on disk, and the fake reviewer's FAIL shown to the owner as a warning. With the same reviewer configured but not allowed, the build's final message contains `/phaseproof:allow` and no review file exists.

## 7 · Try it for real, and tell users

- [x] On this machine, run one docs review and one code review through the Codex CLI and one through a local Ollama model, on a small real phase
- [x] Write what each returned, how long it took and anything that broke into `docs/learnings.md`, each line ending with the files it is about
- [x] PRIVACY.md "What it sends", README "What it runs and sends" and the first-screen sentence about network requests, all in this release. README limits: a faked local reviewer, and that a command-line reviewer can read the whole project
- [x] CHANGELOG 0.11.0

**Check:** `.phaseproof/reviews/` in the trial project holds a Codex review and an Ollama review, each with a `VERDICT:` line; `docs/learnings.md` has at least 2 new lines from the trial; and `grep -c "allow" PRIVACY.md` is at least 1.

## Traps in this phase

- Phase 01 took five code reviews. What they kept finding, so it is tested here from the start: a config edit made and reverted around one action; a dummy call made to overwrite a record; a record file deleted, truncated or replaced; `state.json` rewritten to another spelling of the phase; and two events landing in the same millisecond. Order nothing by timestamps. Find records by position or by hash, pad the phase wherever it is read, and write a test for each of these sequences against every new record this phase adds.
- Each such sequence needs its honest twin tested too: a real change followed by the owner approving again must still reach a passing gate.

- Small local models often ignore the output format. The brief ends with the exact verdict line to copy, and "no verdict" is a real outcome the gate handles, not an error.
- A command-line reviewer is still an agent. "Read-only" is the tool's own flag (Codex's default sandbox is read-only); pass it explicitly and compare `git status` before and after.
- The rule that Claude may write review files stays for the Claude review. Only the files with a provider in the name are script-only. Get the pattern exact, or the build skill can no longer save its own review.
- The shell rule for owner-only actions is a text match. It will be wrong in both directions: test the look-alikes as carefully as the real ones, because a false refusal on `git commit -m "approve ..."` will annoy every user.
- Environment variables are visible to every command the agent runs. phaseproof cannot hide a key from the session; it can only promise not to write it down. Say that in the README instead of implying more.
- Provider prices and model names change monthly. The built-in entries carry no model name and no price; the owner writes the model in the role.
- The round counter must key on what was reviewed, not on time. Otherwise an agent that asks again and again until a model with varying answers says PASS has found a way through.
