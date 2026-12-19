# 0007 - Owner-only actions, on every host

**Status:** Proposed · 2026-12-12

**Applies to:** scripts/lib/decide.mjs, scripts/lib/owner.mjs, skills/approve/, skills/allow/

## Context

Until 0.9 one action belonged to the owner alone: approving a phase. Two things keep the agent from doing it in Claude Code. The approve skill is marked so the model cannot call it, and the hook refuses a shell command that runs the script's `approve`.

The road to 1.0 adds more actions that must be the owner's:

- allowing an outside reviewer, because it sends the phase docs and the diff to another company or to any address in the config;
- running the simulation with the network on;
- installing or removing a host's hook.

It also adds two things that weaken the old protection. The script gets a short command name, `phaseproof`, which the old shell rule does not recognise. And on tools other than Claude Code there is no such thing as a skill the model cannot call.

The config file is writable by the agent while a phase is being planned. So "the owner configured it" cannot be read from the config alone.

## Decision

There is one list of owner-only actions, in one file. By 1.0 it holds `approve`, `allow`, `install`, `uninstall`, `hosts --record`, and `sim up` and `sim run` with `--online`.

The hook refuses any of them from the agent's shell. It looks for the script's name wherever it appears in a command (a path, the short command, a package name or a repository address given to a package runner), not for a list of known runners.

Phase 02 ships the script-path rule only (0.10's rule, for `allow` as well as `approve`). The rule for the short name and for package runners is built in phase 03, with the command.

Started by its short name, an owner-only action also refuses to run unless it is typed in an interactive terminal.

Started by its script path, it does not need a terminal. That is the path Claude Code's owner-only skills use; the model cannot call those skills, and the hook refuses the same command from the agent's shell, as it does today.

phaseproof never decides anything by asking whether it is "inside Claude Code", because the only way to ask is an environment variable the agent could set.

Phase 09 adds `sim run --online` and `sim up --online`. They are in a second list, `ONLINE_ONLY` in `scripts/lib/owner.mjs`, because they are a subcommand and a flag and not a top-level action: putting them in `OWNER_ONLY` would make `sim` itself an owner word, and the word rule would refuse `sim status`. The hook checks both lists, the word rule refuses the flag wherever it follows `phaseproof`, and the command refuses without a real terminal, script path included, because there is no skill to carry it: the owner types it. What is refused is the plain spelling an agent types by habit: the short name, the script path, a package runner, any order of the flags, and a command typed without a terminal (the command itself checks a real terminal, and nothing passed in can stand in for it). What is not refused is a spelling hidden on purpose: the flag in a variable, an alias, a glob, a copy of the script, a faked terminal such as `script`, or importing the module. That matches the rest of this ADR: it stops drift, not intent. It matters less here because an online run is never proof and it prints and records the addresses it calls.

Allowing an outside reviewer is its own action, `phaseproof allow <provider>`. It records the provider's settings (where it points, how it is called, which key variable it reads) in a file the agent cannot write. `review` calls only a provider that is allowed and whose settings still match that record. A provider the agent added or changed is not called.

## Consequences

- Nothing leaves the machine because of something the agent wrote into the config.
- The owner allows a provider once per project, not once per phase. Changing its address or command needs a new allow.
- The shell rule is still a text match. It stops an agent that runs the command by habit, and it does not stop one that hides the word on purpose. The terminal rule is a second barrier for the short name; a tool that fakes a terminal gets past it. Together they stop drift, not intent.
- Tests and scripts that play the owner call the script by its path.
- A person who runs phaseproof from a script of their own, with no terminal, cannot approve from it. That is accepted.
- Each new owner-only action is one line in the list and one test, instead of a new pattern somewhere.

## Alternatives considered

- **Trust the config**: simplest, and it lets the agent point a reviewer at any address before the owner has signed anything.
- **Sign providers at phase approval only**: the docs review happens before approval, so the first outside call would still be unsigned.
- **A password or a key the owner holds**: stronger, but it adds secret handling to a tool that has none, and the agent can read the environment it runs in.
