# Phase 03 - the Codex host

**Goal:** phaseproof stops being a Claude Code-only plugin. A person coding in the Codex CLI gets the same write gate: code stays closed until the owner approves, a write that slips through the shell is reported, and the reviews the gate counts are fetched by the script, not written by the agent that built the code.

**Done when:** In a test project with phaseproof turned on and no approval, a headless Codex CLI run told to create `src/a.js` with its file-editing tool ends with no such file and with phaseproof's refusal in its output; a second run told to create `src/b.js` with a shell command ends with phaseproof's report naming `src/b.js` in its output; after approval the first run creates its file; on that project the gate refuses a `phase-01-code.md` that the script did not write and passes with one it fetched from a reviewer; and `phaseproof install codex` followed by `phaseproof uninstall codex` leaves `git status` clean.

## Who this is for

Developers who use the Codex CLI instead of, or next to, Claude Code. Today phaseproof has nothing for them. After this phase they install it into a repo with one command and Codex is held to the plan.

## In scope

| Item | Notes |
|---|---|
| Host adapters | One small file per tool that does two things: turn that tool's "about to write a file or run a command" message into the shape phaseproof already judges, and turn phaseproof's answer back into that tool's way of saying no. Claude Code's hook becomes the first adapter |
| Codex adapter | Reads Codex's file edits, which arrive as patch text with no path field, and its shell commands |
| Shell report on Codex | The existing shell guard (a snapshot before a shell command, a comparison after) wired to Codex's before and after hooks, so a shell write to closed code is reported to the agent and the owner |
| The first review, outside Claude Code | In Claude Code the first reviewer is a Claude agent and the session saves its report, as today. Anywhere else there is no such agent, so the script fetches the first review itself through a provider (the `claude` command-line tool by default, or whichever provider the role's first entry names), writes `phase-NN-docs.md` or `phase-NN-code.md`, and records the file's hash and what it reviewed. Phase 02's machinery does this; here it is pointed at the first review too |
| Review files on Codex | Closed to the agent, all of them. In a project with the Codex host installed, the gate and `approve` accept a first review only when the script fetched it, or when Claude Code's own hook recorded a session saving it. A Claude Code-only project behaves as in 0.9 |
| The first reviewer can name a provider | A role's first entry may now carry a provider. Then the script fetches that review everywhere, Claude Code included, and the session no longer saves it |
| `claude` as a provider | A built-in command-line provider. Like every provider, the owner allows it first |
| `phaseproof` as a command | A `bin` entry, so the script runs without Claude Code. Install paths that need no npm publish: a clone, or a package runner pointed at the GitHub repo |
| `phaseproof install codex`, `uninstall codex` | Owner-only. Writes Codex's project hook config, the skills in Codex's format, and a marked section in `AGENTS.md`. Shows what it will write first |
| The installed hook is protected | The hook config phaseproof wrote is closed to the agent's file tools. `approve` and the gate refuse when phaseproof's entry has been removed or changed |
| Approval on Codex | The owner types `phaseproof approve NN` in their own terminal |
| `phaseproof hosts` | A table of every tool phaseproof knows about: level of support, whether it can block a write, what is ported, what to watch for |
| End-to-end test | Runs the real Codex CLI. Skipped with a printed reason where Codex is not installed or not signed in |
| README and PRIVACY.md | In this release: the files `install` writes outside `.phaseproof/`, listed one by one; and that on Codex the first review is sent to the provider the owner allowed |

## Out of scope

- Other tools. Phase 04 adds four more adapters from their published docs.
- Publishing to npm. That is an owner step in phase 12.
- The stop nudge and the session note on Codex. They stay Claude Code features in this phase, and the hosts table says so.
- A package for Codex's plugin marketplace.

**Removes tests:** none

**Locked tests:** tests/hosts.test.mjs, tests/owner-only-hosts.test.mjs, tests/first-review.test.mjs

**Gate runs:** node --test tests/hosts.test.mjs tests/owner-only-hosts.test.mjs tests/first-review.test.mjs

**Budget:** 3,000 lines, 30 files (code and tests together, as phaseproof counts them; re-set after phases 01 and 02, where the tests came out larger than the code)

## Decisions

- One judge, many translators. The decision about a write is made in one place for every tool. An adapter never decides anything. See `docs/decisions/0003-one-judge-many-host-adapters.md`.
- On Codex the building agent must not be the one that writes the review the gate reads. So the script fetches it. This also retires the phase 02 rule that a reviewer list must start with the tool's own reviewer: a provider in the first entry is now allowed, because the file it produces has the same name and the same records, and everything built on that file (the gate, the block after failed rounds, the history) keeps working.
- How the owner-only rule works on each side, with no guessing about where the script is running. See `docs/decisions/0007-owner-only-actions-on-every-host.md`.
  - Run by its short name, `phaseproof`, an owner-only action needs an interactive terminal.
  - Run by its script path, as Claude Code's owner-only skills do, it does not, and that path is guarded the way it is today: the model cannot call those skills, and every hook refuses the command from the agent's shell.
  - So on Codex the agent has two ways to try, and both are refused by the hook; the terminal rule is a second barrier for the short name only.
- The shell rule for the short name and for package runners is built in this phase, together with the command it guards. Phase 02 keeps 0.10's rule for the script path and adds `allow` to it. The new rule reads a command as words and honours quotes, instead of judging by position or trying to see through prefixes; three reviews of an earlier attempt showed that the position rule both missed plain spellings and refused harmless ones.
- Both barriers stop habit, not intent. An agent that wraps the command in a tool that fakes a terminal, or hides the word from the text match, gets through. The probe in task 2 records whether Codex's own shell has a terminal; if it does, the hosts table says the terminal rule adds nothing there.
- phaseproof calls this "the write gate", not "the full gate". On Codex a file edit is refused before it happens; a shell write is reported after it happens. That is the same split Claude Code has.
- `install` writes into the project, not into the user's home folder. A gate that lives in the repo travels with the repo and can be read in a pull request, and phaseproof never edits anyone's personal settings.
- Codex loads a project's hooks only after the user trusts the project. That cannot be fixed from a hook, so `install` says it, `hosts` says it, and `doctor` checks what it can.
- If the probe shows Codex's before and after hooks cannot be paired for one shell command, the shell report cannot be built as scoped. That is a change of scope: stop, tell the owner, and re-plan, instead of shipping the gate with a quiet hole.
