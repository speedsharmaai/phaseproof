---
title: phaseproof
titleTemplate: false
description: "phaseproof keeps your coding agent from writing code until you approve the plan, and has the work checked by a reviewer."
sidebar: false
aside: false
---

# phaseproof

phaseproof keeps your coding agent from writing code until you approve the plan, and has the work checked by a reviewer.

## Install

You need Node 20 or later and git.

In Claude Code, one command at a time:

```
/plugin marketplace add speedsharmaai/phaseproof
```

```
/plugin install phaseproof@phaseproof
```

In the Codex CLI, from a clone. `~/.local/bin` has to be on your PATH, and `npm test` stands for your own test command:

```
git clone https://github.com/speedsharmaai/phaseproof ~/phaseproof
mkdir -p ~/.local/bin
ln -s ~/phaseproof/bin/phaseproof.mjs ~/.local/bin/phaseproof
cd your-project && phaseproof init --check "npm test" && phaseproof install codex
phaseproof allow claude
```

Keep the clone: the hook points at it, and without it nothing is refused. Then open Codex in the project and trust it and its hooks with `/hooks`. Until you do, nothing is refused.

## Read next

- [Start a project](/guide/start-a-project), from an empty folder to the first approved phase
- [Adopt an existing project](/guide/adopt-an-existing-project), without rewriting anything
- [What the gate cannot stop](/guide/what-the-gate-cannot-stop), before you rely on it
