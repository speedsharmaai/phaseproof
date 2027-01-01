---
title: Start a project
description: "Take a new folder to its first approved phase: install the plugin, run kickoff, plan, approve and build."
order: 1
---

# Start a project

You want an AI to build something, but not before you have agreed what. This takes a new folder from nothing to the first approved phase.

You need Claude Code with plugin support, Node 20 or later, and git.

## Install the plugin

Inside Claude Code, one command at a time. Pasted together they arrive as one message:

```
/plugin marketplace add speedsharmaai/phaseproof
```

```
/plugin install phaseproof@phaseproof
```

The same from a terminal, and what it prints:

```
$ claude plugin marketplace add speedsharmaai/phaseproof
✔ Successfully added marketplace: phaseproof (declared in user settings)
$ claude plugin install phaseproof@phaseproof
✔ Successfully installed plugin: phaseproof@phaseproof (scope: user)
```

The plugin does nothing in a folder until you turn it on there.

## Set the project up

Make the folder a git repository with one commit first. Without git, several of the protections are off. Then, in Claude Code:

```
/phaseproof:kickoff a habit tracker for runners
```

It asks one round of questions before writing anything. From a real run:

```
I haven't written anything yet because I need four answers from you. Each has a
suggested default, so you can reply "defaults" or just list what you'd change.

1. Who is it for, and what does it do for them?
2. What one number says it worked, and by when?
3. Which rules must never break?
4. Which stack, and which commands prove the code works?
```

Answer them, or say "defaults". It writes the README, a list of phases and the first decision record, then turns the gate on:

```
Kickoff is done and the gate is on at phase 01. No app code was written, and
nothing is committed yet.

1. Written: README.md, WORKLIST.md, phases/README.md and
   docs/decisions/0001-plain-node.md. The three phases are log-a-run,
   club-live and weekly-habit.
2. Next step: run /phaseproof:phase 01 log-a-run.
```

## Plan phase 01

```
/phaseproof:phase 01
```

It writes `scope.md` and `tasks.md`, then a separate reviewer reads them and answers PASS or FAIL. You can name the phase as well. If the name is not in kickoff's plan, it stops and asks which you meant. That happened in the run shown here, where the command said `01 sign-in`:

```
Phase 01 is now sign-in, and its docs passed independent review. To approve it,
run /phaseproof:approve 01. No code can be written until you do.

What gets built: one file, src/server.js. ...
Tests: I also wrote tests/sign-in.test.js, with 9 acceptance tests that lock
when you approve.
```

Two lines in `scope.md` say where the work happens. They are newer than this run. For it they would read:

```markdown
**Touches:** src/server.js

**Used by:** none
```

`**Touches:**` is what the phase may change: an edit anywhere else is refused, apart from docs and tests. `**Used by:**` is who depends on what changes. In a new project that is often nobody. Later it is the line to read twice, because the code that breaks is often in a file the plan forgot.

Read both files. This is the moment to change your mind, because after approval any edit to them closes code again.

## Try to write code before you approve

You do not need to do this, but it shows what the gate is:

```
PreToolUse:Write hook error: phaseproof: phase 01 is not approved, so code stays
closed. Finish and review the phase docs, then the owner runs /phaseproof:approve 01.
```

## Approve it

Only you can. "Just write it" in chat does not count.

```
/phaseproof:approve 01
```

```
phase 01 approved. Code is open for this phase. Locked tests, closed to edits
until the gate: tests/sign-in.test.js. The gate will run: node -e "process.exit(0)".
For this phase it also runs: (1) node --test --test-timeout=60000
tests/sign-in.test.js. Budget: 450 lines, 2 files of code.
```

Read that line before you move on. It names every command the gate will run and every test that is now locked. Here the project check was `node -e "process.exit(0)"`, which proves nothing, so use a real test command.

## Build

```
/phaseproof:build
```

It writes the code and tests, runs the checks, gets a review from a different model, and runs the gate. The gate runs your commands itself; it does not take the agent's word for it. A gate that passes looks like this:

```
$ phaseproof gate 01
  ok   node --test (120 ms)
  ok   node --test test/otp.test.js (115 ms)
check before trusting this gate (warnings, the gate does not block on them):
  code changes made after the code review were not compared: there is no record of
  the code it saw. ...
1 bound fact checked at this gate
phase 01 gate: PASS
```

That warning appeared because the review file in this example was written by hand. The build skill saves it in a way that records what the reviewer saw.

The build skill has already moved the project on to phase 02. Plan it the same way.

## After that

- A small change: `/phaseproof:quick` keeps one review and the gate, with a shorter scope.
- Something odd: `/phaseproof:doctor`.
- Where you are: `/phaseproof:status`.
