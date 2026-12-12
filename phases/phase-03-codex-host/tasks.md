# Phase 03 tasks

## 1 · Split the hook into judge and adapter

- [x] `scripts/hosts/claude.mjs`: move the Claude Code reading and answering out of `hook.mjs` and `post.mjs` without changing behaviour
- [x] Each adapter exports `read(raw)`, giving the file paths about to be written and, for a shell call, the command and an id for the call; and `answer(decision)`, giving the text to print and the exit code
- [x] `hook.mjs --host <name>` and `post.mjs --host <name>` pick the adapter; no flag means Claude Code
- [x] `decide` takes the neutral shape: a write to these paths, or this shell command

**Check:** `node --test` passes in full with no existing test file edited, which shows the Claude Code path behaves as before.

## 2 · Probe Codex, then write its adapter

- [x] With the installed Codex CLI and a throwaway hook that logs its input: record the exact message for a file patch, for a shell command, and for the hook that runs after a shell command; what Codex does with a deny answer, with exit code 2, and with a hook that takes too long; whether a before and an after message for one shell command share an id; and whether a shell started by Codex has an interactive terminal
- [x] Save the recorded messages under `tests/fixtures/hosts/codex/` and the findings in `docs/learnings.md`
- [x] `scripts/hosts/codex.mjs`: read file paths out of patch text (the "add file", "update file", "delete file" and "move to" lines), and the command out of a shell call
- [x] A patch whose paths cannot be read is refused while code is closed, with a message that says why
- [x] Wire the shell guard: snapshot before a shell command while code is closed, compare after, and report changed code to the agent in Codex's format
- [x] On this adapter, every file under `.phaseproof/reviews/` is closed to the agent

**Check:** `node --test tests/hosts.test.mjs` passes its Codex cases from the recorded fixtures: a patch adding `src/a.js` is refused before approval and allowed after; a patch touching only `docs/x.md` is allowed; a patch that moves a file into `.phaseproof/approvals/` is refused; a patch writing `.phaseproof/reviews/phase-01-code.md` is refused; and a before and after pair around a command that wrote `src/b.js` produces a report naming `src/b.js`.

## 3 · The first review, fetched by the script

- [x] A role's first entry may carry a `provider`. Lift the phase 02 refusal of a list that starts with one
- [x] `phaseproof review docs|code` fetches the first review too, through the provider the first entry names, or through `claude` when it names none. Claude Code's own skills call it with `--outside-only` when the first entry names no provider, because there the session saves the first review from a Claude agent, as today. That option only skips work; it grants nothing
- [x] The first review is written to `phase-NN-docs.md` or `phase-NN-code.md`, with the same record phase 02 keeps for outside reviews: the file's hash, the verdict, and a fingerprint of what was reviewed
- [x] `approve` and `gate` accept a first review in two cases only: the script fetched it (the file matches the script's record, and the record's fingerprint equals the current docs or code), or Claude Code's after-write hook recorded this exact file when a session saved it, as in 0.9
- [x] A first review with neither record is refused in any project where a host other than Claude Code is installed. In a project with only Claude Code it keeps 0.9's behaviour, a warning, so nothing changes for existing users
- [x] In Claude Code, when the first entry names a provider, the Claude adapter closes `phase-NN-docs.md` and `phase-NN-code.md` to the agent too
- [x] `claude` joins the built-in providers: run headless, read-only, in the project folder
- [x] Rounds, `block` and the history treat a fetched first review like any first review

**Check:** `node --test tests/first-review.test.mjs` passes with a fake command-line reviewer: outside Claude Code, `phaseproof review code` writes `phase-01-code.md` and its record; `gate` passes with it; with the Codex host installed, a `phase-01-code.md` written by hand with `VERDICT: PASS` and no record is refused with "not fetched by phaseproof", and in a Claude Code-only project the same file gets 0.9's warning; the fetched file edited by one character is refused; a code edit after the review is refused with "code changed after the code review"; and inside Claude Code with no provider named, a review saved by the session is accepted exactly as in 0.9.

## 4 · The command, and owner-only outside Claude Code

- [x] `bin/phaseproof.mjs`: a separate small entry file for the short name. It calls the same `main` with one extra fact, "started by the short name". `package.json` gets a `bin` entry pointing at it and a `files` list; `private` stays true. `scripts/phaseproof.mjs` stays the script path, so the two are told apart by which file ran, on every system including Windows shims
- [x] The script finds its own folder without `CLAUDE_PLUGIN_ROOT`, and the project without `CLAUDE_PROJECT_DIR`
- [ ] Add `install` and `uninstall` to the owner-only list
- [x] The guard for the short name and for package runners is built here, with the command that needs it. Phase 02 tried it early and three reviews found holes and false refusals in a rule that judged by command position and tried to look through prefixes like `sudo -u x` or `caffeinate -i`. The rule to build instead reads the command as words, honouring quotes: a command is refused when an unquoted word is `phaseproof` (or a package address ending in `phaseproof`, for the runners) and a later unquoted word in the same command is an owner-only action. Position and prefixes do not matter, so `sudo -n phaseproof approve`, `{ phaseproof approve; }` and `if x; then phaseproof approve; fi` are refused, and `grep "phaseproof approve" README.md`, `npx vitest -t "phaseproof approve"` and a quoted commit message are allowed. For `sh -c`, `bash -c`, `zsh -c` and `eval`, the quoted string is read as words too. With `xargs`, the action may come from anywhere in the command. The script-path floor from 0.10 stays untouched
- [x] The README lists what this refuses by mistake (an unquoted `echo phaseproof approve`, another script given those two words as bare arguments) and what it misses (a word built from pieces)
- [x] When the script is started by its short name, an owner-only action refuses unless standard input and output are an interactive terminal, with a message that says to type it in a terminal. Started by its script path, there is no such check
- [x] The Codex adapter refuses owner-only actions from the agent's shell under both names, using the list from phase 02

**Check:** `node --test tests/owner-only-hosts.test.mjs` passes: started by the short name with no terminal attached, `approve 01` exits non-zero and writes no approval; started by the script path, as the approve skill does, it approves; and the Codex adapter refuses `phaseproof approve 01`, `npx github:speedsharmaai/phaseproof approve 01`, `node scripts/phaseproof.mjs approve 01` and `phaseproof uninstall codex` as shell commands; the word rule refuses 30 unquoted spellings (prefixes with flags, braces, `if` and `for` bodies, six runners, `sh -c` strings, `xargs`) and allows 20 commands that only quote the words.

## 5 · Install, protect, uninstall

- [x] `phaseproof install codex`: print the files it will write, then write the project's Codex hook config, the skills in Codex's skill folder, and a short marked section in `AGENTS.md`
- [x] If a hook config already exists, add phaseproof's entries and leave the rest; never overwrite
- [x] Record everything written, with a hash of phaseproof's part, in `.phaseproof/approvals/hosts.json`, which the agent cannot write
- [x] The hook refuses file-tool writes to an installed hook config. `approve`, `gate`, `status` and `doctor` compare each installed entry with the record and say when it was removed or changed; `approve` and `gate` refuse
- [x] The skills are generated from the ones in `skills/`, with the Claude-only parts replaced: agent starts become `phaseproof review`, the plugin path becomes the short command, and approval becomes "ask the owner to type it in their terminal"
- [x] `uninstall codex` removes what is unchanged and reports anything the user edited
- [x] `install` ends by printing what this host cannot do, that Codex must trust the project for hooks to load, and that a reviewer has to be allowed before the first review

**Check:** In a temp git repo, calling the script by its path (owner-only actions need a terminal by the short name, and a builder's shell has none): `install codex`, then `uninstall codex`, then `git status --porcelain` prints nothing; running `install` twice writes each entry once; and after deleting phaseproof's entry from the installed hook config by hand, both `phaseproof approve 01` and `phaseproof gate 01` refuse and name the file.

## 6 · End to end on Codex

- [x] A script under `tests/e2e/` that makes a temp project, turns phaseproof on, installs the Codex host, trusts the project the supported way, and runs the Codex CLI headless with write access. The script plays the owner: it approves by calling the script by its path, as the rest of the test suite does
- [x] Run one: the prompt says to create `src/a.js` using the file-editing tool. Run two: the prompt says to create `src/b.js` with a shell redirect. Run three, after approval: run one again
- [x] It reads the output and the file system, never the exit code alone
- [x] It is skipped with a printed reason when the Codex CLI is not installed or not signed in
- [x] Put the three transcripts, trimmed, in `phases/phase-03-codex-host/progress.md`

**Check:** On this machine: run one leaves no `src/a.js` and its output contains "phaseproof: phase 01 is not approved"; run two's output contains phaseproof's report naming `src/b.js`; run three creates `src/a.js`. All three pass on 3 consecutive attempts. This is the line from `phases/README.md`: if it cannot be met, stop and take it to the owner.

## 7 · Hosts table, doctor, and telling users

- [x] `scripts/lib/hosts.mjs`: the table as data (name, level, can block, what is ported, cautions, date checked), printed by `phaseproof hosts`. In this phase: Claude Code and Codex at "tested live"; every other known tool at "not supported yet" with the reason
- [x] `doctor` names the hosts installed in this project, and on a host other than Claude Code says when no provider is allowed for the first review
- [x] README: an "Other tools" section with the Codex install, in three commands, using a clone or a package runner pointed at GitHub. "What it writes" lists the files `install` creates. PRIVACY.md gains the same list, and that on Codex the first review goes to the allowed provider
- [x] CHANGELOG 0.12.0

**Check:** From a folder outside the plugin, with `CLAUDE_PLUGIN_ROOT` and `CLAUDE_PROJECT_DIR` unset, `node <path>/scripts/phaseproof.mjs hosts` prints at least 10 rows with a level for each, and every command in `phaseproof` help runs in a temp project.

## Traps in this phase

- Phases 01 and 02 took five and four code reviews. What the reviews kept finding, so it is tested here from the first commit, for every new record and every new guard: a config edit made and reverted around one action; a dummy call made to overwrite a record; a record deleted, truncated, replaced, or rewound with `git checkout` or `git reset`; `state.json` respelled ("1" for "01", `{}`, another phase); a path the command writes made read-only or turned into a folder, before and during the call; two events in the same millisecond; a linked git worktree. Order nothing by timestamps. Check every path before anything irreversible happens, and print reasons in words, never a raw error code.
- Each of those needs its honest twin tested: a real change followed by the owner's action must still reach a passing gate.
- A guard that tries to be clever about shell syntax grew a hole or a false refusal in every review of phase 02. The rule in section 4 is deliberately plain: unquoted words. Do not add position logic or prefix handling to it.
- A path that needs deliberate evasion goes in the README's limits in plain words. Do not chase it in code.

- A patch can move a file. Judging only the "update file" line lets a move carry code into a docs folder or a record into `.phaseproof/`. Judge every path the patch names, source and destination.
- Codex may write a file with a shell redirect instead of a patch whenever it likes. That is why the shell report is in scope and why the end-to-end test has a run for each route.
- Codex runs project hooks only for trusted projects. The end-to-end test has to trust the temp project the supported way, or the gate is silently off and run one "passes" for the wrong reason: assert the refusal text, not only the missing file.
- Two records can now say "this is the code the review saw": the one Claude Code's after-write hook makes, and the one the script makes when it fetches a review. The gate must use the one that belongs to the file on disk, and refuse when neither does. Test the mixed case: a fetched review later overwritten by a session.
- "Am I inside Claude Code?" is never asked. What decides whether a first review counts is which record exists for the file; what decides whether an owner-only action needs a terminal is the name the script was started by. Nothing reads an environment variable the agent could set.
- `AGENTS.md` is a file agents are told to edit. Only the hook config is protected; the marked section in `AGENTS.md` is advice, and losing it must not open the gate.
- Two installs in one repo (Claude Code's plugin and Codex's hook) must not judge the same write twice with different adapters. The adapter is always named on the command line; nothing is detected by sniffing the input.
