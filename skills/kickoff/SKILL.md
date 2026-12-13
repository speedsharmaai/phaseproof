---
name: kickoff
description: Start a project the phaseproof way - one number, rules, phase list, first ADR, and the gate turned on. Use when the user starts a new project or wants to put an existing one under phase gates.
argument-hint: "[one-line idea]"
---

Set up the project in the current directory. Idea from the user: $ARGUMENTS

If the project already has a README and a `phases/` folder, don't rewrite them. Find the first phase that isn't done and start there with `init --phase NN`.

If the project already has code but no phaseproof docs, adopt it instead of templating it:
- send `phaseproof:explorer` first to map the folder layout, test setup, lint and type config, and the conventions the code actually follows
- then run `/phaseproof:stack` (the stack skill) so `.phaseproof/stack.json` and `docs/stack.md` exist, with every database, queue and outside API the code talks to, before the first phase is planned
- write the rules (into `docs/brief.md` when a README already exists) and `docs/decisions/0001-<stack>.md` from what the code does today (Status: Accepted, recorded from the existing code), not from the template's placeholders
- take the check commands from the project's own scripts (package.json, Makefile, pyproject, CI config)
- the first phase is the change the owner wants next, not a rewrite

1. Ask the owner, in one round, only what you cannot infer:
   - who it is for and what it does for them
   - the one number that says it worked, with a deadline
   - rules that must never break
   - stack, and the commands that prove the code works (tests, typecheck, lint, build)
2. If the idea depends on facts outside the repo (competitors, prices, APIs), send `phaseproof:researcher`. If code already exists, send `phaseproof:explorer`. Run them in parallel.
3. Write from the templates in `${CLAUDE_PLUGIN_ROOT}/templates/`, keeping their headings:
   - `README.md` from `README.md`. If a README already exists, write `docs/brief.md` instead and leave the README alone.
   - `WORKLIST.md` from `WORKLIST.md`
   - `phases/README.md` from `phases-README.md`, with an honest kill line
   - `docs/decisions/0001-<stack>.md` from `adr.md`
4. If the folder is not a git repository, or has no commit yet, ask the owner to run `git init` and make a first commit (or do it with their go-ahead). Without one the shell guard, the test comparison, the budget and the "code changed after review" check are off.
5. Turn the gate on, passing every check command:
   `node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" init --check "<cmd>" --check "<cmd>"` (add `--phase NN` for an existing project)
6. Tell the owner in three lines what was written, that the next step is `/phaseproof:phase 01 <name>`, and that `phaseproof roles` shows which model each agent runs on and can change it (the first config has no `roles` section, so the agents' own defaults apply).

Write no application code here. The gate blocks it anyway until phase 01 is approved.
