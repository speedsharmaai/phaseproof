---
title: Commands
description: "Every script command and every skill, with its options."
order: 1
---

# Commands

Two kinds of command exist. Script commands run in a terminal, as `phaseproof <command>`. Skills run inside Claude Code, as `/phaseproof:<name>`.

The plugin does not put `phaseproof` on your PATH. If the plugin is all you have, there are three ways to run a script command:

- Ask Claude to run it. It knows where the script is. The owner-only ones have a slash form instead, except online runs, which you type in a terminal.
- For one command in your own terminal: `npx github:speedsharmaai/phaseproof status`. Do not use this for `install`.
- To have the short name for good, link it once from a clone. See [other tools](../guide/other-tools.md).

## Commands

Stability: stable in 1.x.

| Command | What it does |
|---|---|
| `phaseproof init` | Starts tracking a project. `--check "<cmd>"` adds a check the gate runs, `--phase NN` starts an existing project part way |
| `phaseproof status` | The current phase and what it is waiting on |
| `phaseproof approve` | Your sign-off that opens code for a phase. `--quick` skips the docs review, `--new-base` records a new base commit. Owner only |
| `phaseproof check` | Runs the checks and records the result |
| `phaseproof gate` | Runs the checks again, reads the code review and closes the phase |
| `phaseproof block` | Stops the phase after a failed code review until you decide |
| `phaseproof next` | Moves to the next phase once the gate has passed |
| `phaseproof roles` | Which model and effort each agent runs on. `set` and `preset` change them |
| `phaseproof facts` | The notes bound to files. Takes paths, or `--since [ref]` for code changed since the approval |
| `phaseproof affected` | The files that use what you changed and that you did not change. Works in any git repository, without `init`. Takes a commit to compare with, and `--all` |
| `phaseproof unnoticed` | The parts of your change that the tests still pass without: each is undone in a temporary copy. Works in any git repository, without `init`. Takes a commit to compare with, `--test "<cmd>"`, `--then "<cmd>"`, `--setup "<cmd>"` and `--minutes <n>` |
| `phaseproof providers` | The outside reviewers it knows, and which you allowed |
| `phaseproof allow` | Lets a reviewer from another AI see the phase. `--remove` takes it back. Owner only |
| `phaseproof review` | `review docs` or `review code` asks each allowed reviewer and saves the reply |
| `phaseproof install` | Puts the write gate into `codex`, `copilot`, `gemini` or `antigravity`. Owner only |
| `phaseproof uninstall` | Takes it out again. Owner only |
| `phaseproof hosts` | Every tool it knows and how far each is supported |
| `phaseproof stack` | Maps what an existing project talks to |
| `phaseproof sim` | The sealed simulation: `init`, `up`, `status`, `down`, `run`, `compare`, `drift`, `pull-browser`. `run --online` and `up --online` are owner only |
| `phaseproof proof` | Runs the scenarios before and after a change and writes the report |
| `phaseproof doctor` | Checks the setup and says what to fix |
| `phaseproof report` | What the reviews and gates caught, phase by phase |

Owner only means a person types it in their own terminal. The agent's shell refuses it, and when it is started by the short name it also refuses to run without a terminal.

Every command uses the nearest folder above you that has `.phaseproof/state.json`, so a subfolder works. `init` refuses inside a project that is already tracked.

Each check gets 10 minutes. After that it is stopped, with every process it started, and counted as failed. A failing check prints its last 20 lines. Claude Code's shell stops a call after 2 minutes unless it asks for more, so a long test suite needs a longer timeout.

Without git, or before the first commit, four things are off: the shell guard, the test comparison, the budget and the check for code changed after the review. `approve` tells you when that is so.

### Every option

This is the script's own help. It prints when you run `phaseproof` with no command:

```
usage: phaseproof <command>

  init [--check "<cmd>"]... [--phase NN]
                              start tracking this project (checks run before every gate)
  status                      current phase and what it is waiting on
  approve <phase> [--quick] [--new-base]
                              owner sign-off that opens code for a phase (also clears a block)
  check [phase]               run the configured checks and record the result
  gate <phase>                re-run checks, read the code review, close the phase
  block [phase]               stop the phase after a failed code review until the owner decides
  next                        move to the next phase once the gate has passed
  roles [set <role> <model> [--effort <level>] | preset <default|lean|max>]
                              which model and effort each agent runs on, or change them
  facts [path]... | --since [base]
                              facts in docs/learnings.md and ADRs bound to these files,
                              or to the code changed since the approval's base
  affected [base] [--all]     the files that use what you changed and that you did not change,
                              found by name; works in any git repository, without init
  unnoticed [base] [--test "<cmd>"] [--then "<cmd>"] [--setup "<cmd>"] [--minutes <n>]
                              which parts of your change the tests still pass without, each undone
                              in a temporary copy; works in any git repository, without init
                              (with --setup, node_modules is not brought over: it has to install too)
  allow <provider> | allow --remove <provider>
                              owner only: let a reviewer from another AI see the phase
  providers                   the outside reviewers phaseproof knows, and which are allowed
  review docs|code [--only <provider>] [--outside-only]
                              ask each allowed reviewer and save its reply; the first review too
                              where the script fetches it (--outside-only skips that one)
  install <host> | uninstall <host>
                              owner only: put the write gate into codex, copilot, gemini or antigravity, or take it out
  hosts                       every tool phaseproof knows, and how far each is supported
  stack                       map what this project talks to (databases, queues, outside APIs)
                              from its files, and write .phaseproof/stack.json
  sim init [--mock <api>=<spec>@<service>.<KEY>]... | up | down | status [--calls <api>]
                              write a first sim/ from the stack map, run the whole system in Docker
                              with the network cut off and outside APIs mocked, stop it, inspect it
  sim run [--ref base|head] [--before-image <service>=<image>]... [scenario...]
                              build the images, run the scenarios in the sealed simulation, write the record
  sim compare [--before-image <service>=<image>]... [scenario...]
                              run the scenarios against the before image (twice) and the after image
  sim pull-browser [--check]  the browser image the simulation's browser steps run in: name and size, and
                              (without --check) the download, which is large; the owner says yes first
  proof [--no-run] [--zip] [--single-file] [--out <folder>] [--before-image <service>=<image>]...
                              run the compare and write the report a tester opens, with its screenshots
                              and videos, in .phaseproof/proof/, and the record the gate reads
  sim drift                   what the mocks answered in the last sealed run against what the real
                              APIs answered in the last online run, call by call
  sim run --online [scenario...] | sim up --online
                              owner only, in a terminal: the same with the network on and real requests
  doctor                      check the setup and say what to fix
  report                      what the reviews and gates caught, phase by phase
```

## Skills

Stability: stable in 1.x.

| Command | What it does |
|---|---|
| `/phaseproof:kickoff` | Sets a project up: the one number, the rules, the phase list, the first decision record, and turns the gate on |
| `/phaseproof:phase` | Writes a phase's scope and tasks and has a reviewer check them |
| `/phaseproof:quick` | A small change with one short scope, your `--quick` approval, one code review and the gate |
| `/phaseproof:design` | Designs a phase's screens and has them reviewed |
| `/phaseproof:approve` | Your sign-off. Only you can run it |
| `/phaseproof:allow` | Lets an outside reviewer see the phase. Only you can run it |
| `/phaseproof:install` | Puts the write gate into another tool. Only you can run it |
| `/phaseproof:uninstall` | Takes it out. Only you can run it |
| `/phaseproof:build` | Builds the approved phase, runs checks and proof, gets a code review, runs the gate |
| `/phaseproof:simulate` | Gets the sealed simulation running and writes scenarios |
| `/phaseproof:proof` | Writes the report a manual tester opens |
| `/phaseproof:ship` | Dry run, boot on a spare port, deploy when you say so, live check, rollback |
| `/phaseproof:stack` | Maps what the project talks to and writes `docs/stack.md` |
| `/phaseproof:status` | Where the phase stands and the next step |
| `/phaseproof:doctor` | Checks the setup and says what to fix |
| `/phaseproof:report` | What the reviews and gates caught |

On Codex and the other tools without Claude's skills, run the script commands yourself. Codex gets some of the skills in its own format (see [other tools](../guide/other-tools.md)).

## The stack scanner

`phaseproof stack` reads the project's files and says what the project depends on, with the line that shows each. It reads compose files, package manifests, the names of keys in env files, OpenAPI and AsyncAPI files, and Kubernetes and Helm files. Then it writes `.phaseproof/stack.json`. It runs nothing, starts nothing and uses no network.

This is what it prints for a copy of the orders example in this repo:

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

It is careful about what it claims:

- A package name on its own is reported as "one source only".
- A client package that nothing imports is listed as "installed, not used".
- Values in env files are never read, only the names before `=`.
- An env key name on its own is never a dependency. It confirms something found elsewhere, or is listed as a candidate.
- It reads the plain, regular part of each file format. The rest is named as `could not read <file>`.
- Manifests of other languages are named as "manifest not recognised".

On Codex and the other tools without skills, run `phaseproof stack` yourself. The pass that reads your code and fills `docs/stack.md` is the Claude Code skill.

What counts as a runtime dependency is a fixed list:

| Manifest | What counts as runtime |
|---|---|
| `package.json` | `dependencies` only. Not `optionalDependencies`, `peerDependencies`, `devDependencies` or `bundleDependencies` |
| pip requirements | A file whose name has no dev, test, tests, testing, lint, docs, ci, local or optional word, and the files it pulls in with `-r` (a path relative to the including file, inside the project, no links, five deep at most, 50 includes per file at most, each read once per requirements file that includes it, so folders can share a file). A `#egg=` or `name @` URL line gives that name only; any other URL or path line is a note. `-c` constraint files pin versions and add nothing |
| `pyproject.toml` | `[project].dependencies` and `[tool.poetry.dependencies]`, minus `python` and anything `optional = true` or marked `extra ==` |
| Go | `require` lines that are not `// indirect` |
| Maven | A `<dependency>` directly under `<project><dependencies>` with no scope or scope `compile` or `runtime`, and not `<optional>true</optional>`. Nothing inside `<profiles>`, `<dependencyManagement>` or `<build>` |
| Gradle | `implementation`, `api`, `runtimeOnly`, and the old `compile` and `runtime`. Only in a top-level `dependencies { }` block, or one directly inside `allprojects` or `subprojects`: a `dependencies` block nested anywhere else (`testing`, `sourceSets`, `buildscript`) and a `constraints { }` block inside it are not runtime. The quoted form `"implementation"("g:a:v")` is read. Not `compileOnly`, `annotationProcessor`, `kapt`, `ksp`, test or any other configuration. A `libs.*` reference is noted as "version catalog not read" |
| Composer | `require`, minus `php` and `ext-*` |
| Bundler | A gem outside any group, or in a group that includes `default` |

A dependency-looking line anywhere else gets no entry. A line the reader cannot parse inside one of these sections gets a "could not read" note.

### What the scanner does not read

- An import split over lines with a backslash (`import os, \`), and an import inside a condition on one line.
- The Gradle named-argument form (`implementation group: 'a', name: 'b'`).

The YAML reader has no library behind it. It reads plain maps and lists, one-line `{ }` and `[ ]` collections (nested up to 8 deep), anchors (`&name`), aliases (`*name`) and merge keys (`<<: *name`, `<<: [*a, *b]`).

It reads block text (`|`, `>`) only to skip it, and never uses its words. That works for the value of a key the scanner never reads (`command`, `entrypoint`, `args`, `description`, `summary`, `script`, `test`, `healthcheck`, `x-` keys), or an item of a list under one. Block text anywhere else, such as an `image:` or a `title:`, is named as "could not read", even deeper under an `x-` anchor that a service merges.

These are also named and not mapped: tags (`!Ref`, `!!str`), a `{ }` or `[ ]` that does not close on its line, complex keys, and text that continues over several lines. An alias to an anchor that is not defined above it is named. A file whose aliases expand past 10,000 nodes (a "billion laughs" file) is named as "too many aliases".

Folders skipped by name (`node_modules`, `vendor`, build output and the like) are listed in the output.

## The facts command

`phaseproof facts` lists every note bound to files, and the ones whose paths match no file. With a path it shows the notes for that file, and with `--since [ref]` the notes that cover code changed since the approval. See [facts bound to files](bound-facts.md).

## The affected command

`phaseproof affected` lists the files that use what you changed and that you did not change yourself. It works in any git repository, in any language, with nothing set up. It only reads files and runs git.

```
$ npx github:speedsharmaai/phaseproof affected
Files you did not change that use names from what changed since commit 8e5517e59967, the last one shared with the default branch:
- src/vendors/alpha.js:1  body, messages, saveMessage, store, text
- src/messages/mark-as-read.js:1  store, uuid, messageId
- src/admin/export.js:1  text, messageId
- src/messages/store.js:2  saveMessage, messageId
- package.json:7  uuid
- src/admin/audit.js:1  messageId
- src/messages/broken-links.js:1  messageId
These are leads, found by name: open each one and check that it still works. A file that depends on the change in another way is not here.
```

It takes the words on the lines you added and removed, and looks for them in the files you did not touch. A name few files use counts for more than one many files use, and a name more than 30 files use counts for nothing. Each entry has the first line that uses one of the names, and up to five names, the rarest first. The first ten are shown, and `--all` shows the rest.

It compares with the commit you name, or with the one where your branch left the default branch. Changes you have not committed count. To check your last commit, run `phaseproof affected HEAD~1`.

Left out are docs, tests and what they keep beside them, lockfiles, binary files, files over 1 MB or with a line over 4,096 characters, files git marks as `linguist-generated`, and files that look like secrets. Removed lines give no names when one of them is over 4,096 characters. A file that was over 1 MB before the change counts as binary, so it gives none at all.

Exit code 0 means it ran, whatever it found. 1 means it could not, and it says why.

### How well it finds them

In eight public repositories, in seven languages, one changed file of a commit was hidden and looked for with the rest of that commit. It was among the first ten in 609 of 927 tries, 66%. Picking ten files by luck finds it in about 1%. It did best in okhttp (84%) and worst in the Laravel framework (43%). Files that change together are only a stand-in for files that depend on each other, so read this as a rough measure.

What it cannot find is on the [limits page](../guide/what-the-gate-cannot-stop.md#files-that-depend-on-a-change).

### Inside a phase

When the approved scope has a `**Touches:**` or a `**Used by:**` line, it compares with the commit the phase started on, and prints up to three groups: the files `**Used by:**` names, the first ten others found by name, and the files changed outside `**Touches:**`. Each has an id. A file of `**Used by:**` that was moved or deleted since has `no longer there` after its path:

```
Files that **Used by:** names:
- [5886e9ae1a] src/messages/mark-as-read.js:1  store, uuid, messageId
```

The code reviewer gets this list and rules on every entry under `## Dependents`: `holds` or `broken`. A broken one refuses the gate. One without a ruling is a warning that names the file. Without git, without a commit, or when the commit the phase started on is gone, only the files of `**Used by:**` are asked about, and the gate warns that nothing was compared. When git is there and fails, for example on a file it may not read, the command and the gate refuse and show what git said. See [the files a phase may change](scope-lines.md#the-files-a-phase-may-change).
