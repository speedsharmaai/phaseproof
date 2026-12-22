---
title: Adopt an existing project
description: "Put the write gate on a project that already has code, without rewriting anything."
order: 2
---

# Adopt an existing project

You have a project with code in it, and you want the next change to be planned and approved before anyone writes it. Nothing gets rewritten.

> The commands on this page use the short name `phaseproof`. With only the plugin installed, ask Claude to run them, or see [how to get the short name](../reference/commands.md).

You need Claude Code, Node 20 or later, and a git repository with at least one commit.

## 1. Install the plugin

In Claude Code, one command at a time. Pasted together they arrive as one message:

```
/plugin marketplace add speedsharmaai/phaseproof
```

```
/plugin install phaseproof@phaseproof
```

## 2. Run kickoff in the project

Open Claude Code in the project folder and run:

```
/phaseproof:kickoff
```

Because there is code but no phaseproof documents, it adopts the project and does not template it:

1. It reads the folder layout, test setup, lint and type settings, and the conventions the code follows.
2. It maps what the project talks to and writes `docs/stack.md` and `.phaseproof/stack.json`.
3. It writes the rules and a first decision record from what the code does today. If you already have a README, it leaves it alone and writes `docs/brief.md`.
4. It takes the check commands from your own scripts (`package.json`, Makefile, CI) and turns the gate on.

It may ask you one round of questions first: who it is for, the one number that says it worked, rules that must never break, and the commands that prove the code works. Answer what you know. If you want it to decide the rest itself, say so.

No application code is written during kickoff.

From a run on a copy of the orders example, where the agent was told to decide for itself and went on to plan phase 01:

```
Stack: docs/stack.md lists MongoDB, Redis, Kafka and the payments API, each with
the line that proves it.
Rules and records: there was no README, so I wrote one with the rules the code
follows today. I also added a worklist, a phase list and a first decision record.
Gate: it runs every file in test/. Those tests use fakes, so they don't cover the
web routes or the Mongo code.
```

## 3. Look at what it wrote

`docs/stack.md` is the page to read first. Each database, queue and outside API on it has the file and line that proves it. The same map from the command line, on a copy of the orders example in this repository:

```
$ phaseproof stack
database
  mongodb  .  agreed  package.json:15  src/server.mjs:2  docker-compose.yml:4  docker-compose.yml:18
cache
  redis  .  agreed  package.json:16  src/server.mjs:3  docker-compose.yml:45
queue
  kafka  .  agreed  package.json:14  src/server.mjs:4  docker-compose.yml:53
specs that match no dependency (they may describe this project's own API)
  openapi/payments.yaml  payments
```

The scanner reads the plain part of each file format and says what it could not read, so check that nothing important is missing. What it counts is listed in [commands](../reference/commands.md#the-stack-scanner).

Then check the commands in `.phaseproof/config.json`. The gate is only as good as they are. A check that runs no tests passes every time.

## 4. Commit

Commit `.phaseproof/` with the documents. It is the record of what was approved.

## 5. Plan the change you want next

The first phase is your next change, not a rewrite:

```
/phaseproof:phase 01 <name>
```

Then read the scope and tasks, approve with `/phaseproof:approve 01`, and run `/phaseproof:build`. Those steps are the same as in [start a project](start-a-project.md#plan-phase-01).

Until phase 01 is approved, the agent cannot write code in this project. If you need a one-line fix before then, `/phaseproof:quick` is the short way through.
