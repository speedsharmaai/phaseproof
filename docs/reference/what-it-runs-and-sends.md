---
title: What it runs and sends
description: "Every program phaseproof runs, every file it writes and when anything leaves your machine."
order: 8
---

# What it runs and sends

The short version: there is no telemetry, phaseproof downloads no packages itself, and its own code makes no network request unless you allowed an outside reviewer. It bundles no Docker client and no browser.

The plugin does not use the `website/` folder of its repository. It holds the source of [the documentation site](https://speedsharmaai.github.io/phaseproof/), and nothing in the plugin reads or runs it.

Three things do reach the network when you ask for them:

- `phaseproof sim` and `phaseproof proof` have Docker pull and build images.
- `phaseproof sim run --online` and `sim up --online` let your app send real requests with your real keys. They are meant for you alone to start. See [online runs](#online-runs).
- The researcher and ship-verifier agents use Claude's own web tools when a skill asks them to.

## The hooks

| When | Script | What it does |
|---|---|---|
| Before a file edit or shell command | `scripts/hook.mjs` | Reads `.phaseproof/`, the phase's scope and locked tests, `docs/learnings.md` and `docs/decisions/`, and answers allow or deny |
| Before an agent starts | `scripts/hook.mjs` | With a `roles` section, sets that agent's model and effort and logs it |
| After a file edit | `scripts/post.mjs` | Notes the last code edit, and records saved reviews |
| After a shell command | `scripts/post.mjs` | While code is closed, compares what changed |
| When Claude finishes a turn | `scripts/stop.mjs` | If the last checks failed and no code changed since, asks Claude about it once |
| At session start, and after compact, clear, resume or fork | `scripts/session.mjs` | Puts the phase, its goal and whether code is open back in context |

The hooks never change or delete your files. When something looks wrong they stop and tell you.

In a project with Codex installed, Codex runs `hook.mjs` and `post.mjs` with `--host codex`. They read the message from standard input, find the project from its `cwd`, and write the same records. They make no network request.

What the hooks write is small:

- `.phaseproof/cache/`: which facts you were shown (forgotten after a compact or clear, and after a week) and the last code edit (`last-edit.json`: time, path, modification time). `cache/` is added to `.phaseproof/.gitignore` if missing.
- `.phaseproof/runs/`: started agents (`roles-applied.jsonl`, only with a `roles` section), one line per saved review, what code a code review saw, and which failed check run it asked about. A line in `reviews.jsonl` is the phase, kind, verdict, number of blockers, time and hash; the `merge=union` rule keeps both sides when branches merge.
- `.git/phaseproof/`: short-lived records of paths, sizes and hashes around shell commands. No file contents. One file there stays, `outside-rounds.json`, once you have allowed an outside reviewer: it counts the rounds each review has had.

## The git commands

| When | Commands |
|---|---|
| Shell guard, while code is closed | `status`, `rev-parse`, `diff --name-only`, `cat-file --batch`, `hash-object -t tree --stdin` |
| A locked test | `ls-tree`, `rev-parse` |
| A code review is saved | `diff --name-only`, `ls-files --others`, `hash-object --stdin-paths` |
| The gate's test guard | `ls-tree`, `ls-files`, `diff -M`, `hash-object --stdin-paths` |
| `doctor` | `--version`, `rev-parse`, `cat-file -e`, `check-ignore --no-index`, `ls-files --others` |
| `facts` | `ls-files`, and with `--since` the ones a code review uses |
| `affected`, and the gate for the same list | `rev-parse`, `merge-base`, `diff-index`, `ls-files`, `check-attr`, `hash-object --stdin-paths` |
| `approve`, for a file under `**Used by:**` that is gone | `cat-file -t` |
| The script | `rev-parse HEAD`, to record the commit |

None of them writes to your repository. The exception is `sim`, described below. In a partial clone, git itself fetches the objects it is missing from your own remote. `session.mjs` runs no git, and `post.mjs` runs none unless a code review was saved or code is closed. `doctor` only reads: `.phaseproof/`, `phases/` and the plugin's own `hooks/hooks.json`.

## Your checks

`check` and `gate` run the commands in `.phaseproof/config.json` and the scope's `**Gate runs:**`, through your shell, in your project folder.

## Outside reviewers

Only for a provider you allowed, `review` sends the brief to it: an HTTP POST to its `baseUrl`, or a run of the command you allowed. It reads the key from the environment variable the provider names and saves the reply under `.phaseproof/reviews/`. `doctor` opens a connection to a local provider's port to see whether it answers, only for an allowed one. See [models and reviewers](../guide/models-and-reviewers.md).

## The simulation

Docker is used when you or the agent type `sim` or `proof`, and in two other places. `approve`, in a phase that asks for proof, runs `docker context inspect`, `docker info` and `docker compose config`, to sign what the simulation will run on. `doctor` runs `docker version`, `compose version`, `info` and `image inspect`, only in a project that has `sim/sim.json`.

`sim init`, `up`, `down` and `status` run `docker` and `docker compose` with an argument list, never through a shell:

- `version`, `info`, `ps`, `inspect`, `network inspect`, `logs`, `exec`
- `rm`, `network rm`, `volume rm`, only on this simulation's own compose project
- `compose config`, `create` and `start`, `run` for a throwaway probe, `pull` for the probe's image

`create` pulls and builds, so Docker fetches the images your compose files name, and a Dockerfile can fetch anything. That happens with the network on, before the seal exists.

If your scenarios have browser steps, `sim run`, `sim compare` and `proof` also build a small image from the Playwright one, and that build runs `npm ci` on `sim/browser/package-lock.json`. `sim pull-browser` downloads the Playwright image itself. With `"mode": "host"` in `sim.json`, the browser command written there runs on your machine instead, with your own permissions.

`sim run --ref base` checks the approved commit out into a temporary `git worktree` in your system's temp folder and removes it afterwards, also when the run fails.

It writes under `sim/` (`init` only, and only in an approved phase), the seal record `.phaseproof/runs/phase-NN-sim.json`, and the compose model that ran, `.phaseproof/cache/phase-NN-sim.compose.json`. That model holds values from your environment, so it stays out of git.

`proof` does what `sim compare` does, then reads the run records, your env files (values, only to hide them in the report), `sim/` and the scope. It writes under `.phaseproof/proof/` and `.phaseproof/runs/`, and into the folder you give with `--out`, after `git check-ignore` when it is inside the project.

### Online runs

`sim run --online` and `sim up --online` turn the seal off. The app and the mock containers send real requests, with the real keys your environment gives the app, to the real addresses of the APIs your simulation mocks. With the network on, the containers can reach anything your machine can.

The command prints the addresses, needs a terminal, and waits for you to type `yes`. The agent's shell refuses the plain spellings of the command, but not a disguised one run in a faked terminal. The run is recorded as not sealed and is never proof. [Running against the real API](../guide/simulate-a-system.md#running-against-the-real-api) has the rest.
