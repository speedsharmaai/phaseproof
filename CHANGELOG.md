# Changelog

## 0.15.1 - 2026-12-13

- The stack scanner's YAML reader no longer gives up on a whole file at the first anchor, alias, merge key, one-line `{ }` map or block text, which compose and OpenAPI files use all the time. Aliases are counted as they are used and a file past 10,000 expanded nodes is named "too many aliases"; tags and a collection that does not close on its line are still named "could not read". Redpanda images now count as Kafka
- Changes to earlier tests: five places in `tests/stack.test.mjs` (and the version pin in `tests/sim-release.test.mjs`) that expected block text, an anchor or a `{ }` map to be refused now use a tag, an alias to nothing or an unclosed collection instead

## 0.15.0 - 2026-12-13

- A simulation of the whole system on your machine: `phaseproof sim init` writes a first `sim/` from the stack map and your compose file (`sim.json`, `compose.sim.yml`, one folder of WireMock stubs per mocked outside API), `sim up` runs it in Docker with the network cut off, `sim status` inspects it (`--calls <api>` prints what a mock received), and `sim down` removes the containers, networks and volumes of its own compose project, twice if you like. phaseproof bundles no Docker client: it runs the `docker` command that is already there, with an argument list and never a shell
- "Sealed" is a finding about running containers, not a setting. `sim up` creates the containers without starting them, inspects every one, and starts them only when each is on the one internal network and nothing else (no host networking, no published port, no privileged mode, no Docker socket), the door excepted and checked to be the image and command phaseproof wrote. Then a throwaway container on that network tries an HTTPS request, a DNS lookup of an outside name, a request to the host's own address and a request to the outside by way of the door; all four must fail. The inspection is an allowlist, not a list of bad settings: networks, ports, mounts (a bind only inside the project, a volume only a plain local one), namespaces, capabilities, security options, devices, the network's own label and members, and the door's whole configuration are each compared with what phaseproof allows, and it is taken again once the services are healthy. A run that fails either is torn down, named by container and reason, and recorded as not sealed in `.phaseproof/runs/phase-NN-sim.json`
- The door is one small proxy container, the only one on both the sealed network and an ordinary one. It publishes the ports listed in `sim.json` on free host ports bound to 127.0.0.1, which `sim up` prints. Every other published port is removed from the merged compose model before anything is created
- Outside APIs are WireMock containers. The first stubs come from the repo's OpenAPI file (a small reader for the plain, regular part of YAML, and JSON), one per operation with the spec's example as the answer. Header values and anything that looks like a credential are replaced with `<redacted>` before a stub is written. The app is pointed at the mock by overriding the env key in the overlay only
- `sim up` waits for each service's health check, prints the one it is waiting on, and on a timeout shows that service's last 20 log lines and removes everything. An interrupt does the same. `sim init` writes code, so the script itself refuses it when code is closed, with the hook's message
- `doctor`, in a project that has `sim/`, says when Docker is missing, the daemon is not answering, `docker compose` is older than 2.18, less than 5 GB of disk is free, or an image is built for another chip
- A `/phaseproof:simulate` skill (Claude Code only; on Codex and the other tools run `phaseproof sim init`) that fills in health checks and seed data, brings it up, and fixes `sim/`; when code is closed it writes nothing and says to plan a phase or a quick change first. `examples/orders/sim/` is the first real simulation, committed
- The seal does not cover pulling and building images, which happen with the network on, and it says nothing about a container changed and changed back after the check. README and PRIVACY.md say what runs, what is pulled and what is written
- The stack scanner (0.14.0) follows at most 50 `-r` includes per requirements file and notes the rest ("more than 50 includes, the rest not followed"), so a hostile file cannot make a scan slow. Found on the Windows runner, where each include is a slow file-system call

## 0.14.0 - 2026-12-13

- A stack map for a project that already has code: `phaseproof stack` reads its files and lists what it depends on (databases, caches, queues, realtime channels, outside APIs, its own services), each with the `file:line` that shows it, and writes `.phaseproof/stack.json`. It reads files only: no network, no Docker, nothing installed, and it never runs the project's code
- What it reads: compose files, package manifests for npm, pip (requirements and pyproject), Go, Maven and Gradle, Composer and Bundler, the names of keys in `.env*` files (the part before `=`, never the value), OpenAPI and AsyncAPI files, and Kubernetes and Helm values files. There is no YAML library: it reads the plain, regular part of the format and says "could not read <file>" on anything else (block text, anchors, tags, flow maps, Helm templates, JSON specs). Manifests of other languages are named as "manifest not recognised"
- An env key name alone is never a dependency: it only confirms a thing found in a compose, Kubernetes or Helm file, or a manifest with an import, and an OpenAPI file whose title matches a key's name. No route turns a key into a dependency by itself, however the code uses it. The rest go to `candidates` in `stack.json` and under "Not sure about" in `docs/stack.md` (`entries` is what phase 07 reads). A message that says "could not read" names the file, the line and a fixed reason, never text from the file. Nothing is skipped silently: a file over 1 MB, a binary or odd-encoding file, a bad `---` document and a link each get a line in the output (UTF-16 with a byte order mark and a UTF-8 BOM are decoded; every `---` document is read)
- What counts as runtime is a fixed list per manifest type (in the README and the phase scope), and pip `-r` includes are followed inside the project. `setup.py` and `setup.cfg` are named "manifest not recognised", a compose `${VAR:-image}` image is read, and the folders skipped by name are printed
- When the scanner is unsure, it leaves a thing out and says so: a dependency line is runtime only when it is plainly in the default section (dev, test, lint, docs, ci and local requirements files, optional and grouped gems, poetry groups and extras are left out), evidence must sit inside the entry's own folder or come from a compose or Kubernetes file that names the service, a source file over 1 MB or a folder it cannot open is named, and a package only such a file could import is listed as "not checked", not "installed, not used". A Python import counts only when a real import statement starts the line (or follows a `;`), and `from a.b import c` counts module `a`
- A package name is weak evidence, so an entry is "agreed" only when two kinds of evidence meet (the code, a compose or Kubernetes file, an env key name, a spec); otherwise it says "one source only". A client package with no import line is listed as "installed, not used" and not as a dependency. Monorepos keep one entry per folder. Files over 1 MB and `node_modules`, `vendor`, `.git` and build output are skipped. The table of known client packages is one data file, `scripts/lib/stack-packages.json`
- `/phaseproof:stack` runs the scanner, sends the explorer agent one kind at a time to confirm each entry in the code (where the client is created, which topics, queues or tables, and for each outside API the method, path and fields of every call), and writes `docs/stack.md` from `templates/stack.md`. What the explorer cannot confirm goes under "Not sure about". The skill writes no application code
- Kickoff runs the stack skill when it adopts an existing project. `doctor` warns when `stack.json` is older than a compose file, manifest or Kubernetes file it was built from. It lists the files the map was built from, so a new file is not noticed until the next `stack`
- Hostile files stay cheap: every reader runs in one pass, a line over 4,096 characters is noted and not read, a file gives at most 20 notes, and the terminal shows 40 rows per list while `stack.json` keeps everything. A test builds a near-1 MB hostile file for each reader and each full run finishes in under 5 seconds
- README and PRIVACY.md list `stack.json` and `docs/stack.md`. On Codex and the other tools there is no stack skill: run `phaseproof stack`

## 0.13.0 - 2026-12-13

- Three more tools, built from their published hook references and not yet run on a live install: `phaseproof install copilot`, `install gemini` and `install antigravity` (owner only, with `uninstall`) write that tool's project hook config and nothing else (`.github/hooks/phaseproof.json`, `.gemini/settings.json`, `.agents/hooks.json`), adding to what is there and recording it in `approvals/hosts.json`. A file edit by the tool's own file tools is refused before it happens, with the rules the other hosts use: closed before approval, a docs write allowed, `.phaseproof/reviews/` closed, owner-only actions refused in that tool's words. A file tool whose path cannot be read is refused, open or closed. `install` prints what the tool cannot do and "built from the docs on 2026-12-13, not yet run on a live install"
- What these three do not do: a shell command that writes a file is not seen or reported on them (that stays on Claude Code and Codex), and there are no skills, stop nudge or session note. Copilot lets a call through when a hook times out and refuses every call when the hook crashes, so its config names this machine's path and should not be committed; Gemini refuses on exit code 2 only; Antigravity's page documents no exit code, so it is answered with its JSON refusal. The README says each in plain words, with the hook's measured time
- Devin CLI stays "not supported yet": its hook reference prints no file-write message and does not name the keys of its write, edit and apply_patch tools. Its one published message is saved with a note. Cursor, Windsurf, Cline, Roo Code, opencode and Mistral Vibe stay "not supported yet" with the reason found in December 2026, and Aider is listed as advisory
- An issue template, "My tool's hook messages": the tool's name and version and one hook message pasted by hand, with a warning to remove private content first. There is no recorder; a user who wants to help pastes one message
- `phaseproof hosts` shows 13 tools, each with a level, and the date the reference was read for the new ones. Fixtures with the page address and the date are in `tests/fixtures/hosts/`
- Message fields: the Copilot adapter reads both of its casings and arguments given as an object or a JSON string

## 0.12.0 - 2026-12-12

- The Codex CLI: `phaseproof install codex` puts the write gate into a project for Codex. It shows the files it will write, then writes `.codex/hooks.json` (phaseproof's two entries are added, anything already there stays), the skills in `.agents/skills/phaseproof-*/SKILL.md`, and a short marked section in `AGENTS.md`. Everything it wrote is recorded, with hashes, in `.phaseproof/approvals/hosts.json`, which the agent cannot write. `phaseproof uninstall codex` takes back exactly what is unchanged and names anything you edited; a project that had none of these files gets `git status` clean again. Both are owner only
- On Codex a file edit is refused before it happens: Codex sends the edit as patch text, and every path the patch names, the source and destination of a move included, is judged like any file write. A patch whose paths cannot be read is refused. A shell command that wrote code while the phase was closed is reported to the agent and the owner after it ran, as on Claude Code. Every file in `.phaseproof/reviews/` is closed to Codex's file edits and its shell
- The installed hook config is protected: file edits to it are refused, and `approve`, `gate`, `status` and `doctor` say when phaseproof's entry was removed or changed. `approve` and `gate` refuse then
- The first review, fetched by the script: `phaseproof review docs` and `review code` now also fetch the first review when a host other than Claude Code is installed, or when the role's first entry names a provider (a first entry with a `provider` was a config error in 0.11). It goes through `claude` by default (a ninth built-in provider, `claude -p` in plan mode, which the owner allows first like any other). The reply is saved as `phase-NN-docs.md` or `phase-NN-code.md` with a record of its hash, verdict and what it saw. In those projects `approve` and `gate` take a first review only when the script fetched it and the docs or code are unchanged since, or when Claude Code's after-write hook recorded a session saving that exact file. A hand-written review is refused with "not fetched by phaseproof". Claude Code skills pass `--outside-only` when no provider is named. A project with only Claude Code and no provider named keeps 0.11's behaviour for reviews
- `phaseproof` as a command: `bin/phaseproof.mjs` and a `bin` entry in package.json (the package stays private; run it from a clone or with a package runner pointed at the GitHub repo). Started by that name, `approve`, `allow`, `install` and `uninstall` refuse unless they are typed in a terminal. Started by the script path they behave as before
- A plain shell rule for the short name and for package runners: a command is refused when an unquoted word is `phaseproof` (or a path or package address ending in it) and a later word in the same command is an owner-only action. It reads quotes and the strings given to `sh -c` and `eval`, and with `xargs` looks anywhere in the pipeline. It is on for every host, Claude Code included, so the agent's `phaseproof approve` is refused there too; 0.10's script-path rule is untouched and now covers `approve`, `allow`, `install` and `uninstall` from one list. `/phaseproof:install` and `/phaseproof:uninstall` are owner-only skills. The README lists what it refuses by mistake and what it misses
- An indented header in a Codex patch counts like any other, and a patch that changed closed code is reported after it ran, like a shell write. A fetched first code review goes through the same comparison as one a session saved. `allow` records a program at the path found on PATH, so an update of the tool does not break it
- `phaseproof hosts` prints every tool phaseproof knows, how far each is supported and what to watch for. `doctor` and `status` name the installed hosts
- README and PRIVACY.md list the files `install` writes and say that on Codex the first review goes to the provider you allowed

## 0.11.0 - 2026-12-12

- Outside reviewers: a code or docs reviewer can now be an AI from another company, next to the Claude reviewer and never in its place. `code-reviewer` and `doc-reviewer` in `roles` take a list; the first entry is the tool's own reviewer and has no `provider`, the entries after it name a `provider`, the `model` to ask for, and `"required": true` if the gate needs its PASS. Advisory is the default. A one-entry list hashes like the entry alone, so a project that set a role in 0.10 keeps its approval
- Providers: a `providers` section in `.phaseproof/config.json`, and eight built-ins to copy and change: `codex` (the Codex CLI, read-only), `ollama`, `lmstudio`, `openai`, `deepseek`, `gemini`, `openrouter` and `groq` (anything that speaks the OpenAI chat format). They carry no model name and no price. A malformed entry is refused with its key. `phaseproof providers` lists each one: kind, where it points, allowed or not, changed since allowed, ready or not. It never prints a key
- `phaseproof allow <provider>` and `/phaseproof:allow`: owner only. It shows where the provider points and what it will see (for a command-line tool: "runs in your project folder and can read every file in it"), then records the provider's settings, and for a command the full path of the program, in `.phaseproof/approvals/providers.json`. The program that runs is the one at that path, not whatever is first on PATH. A provider that is not allowed, or whose settings changed since, is never called, so editing the config cannot send anything. `allow --remove <provider>` undoes it, and allowing again starts the round count for the phase afresh
- `phaseproof review docs` and `review code [--only <provider>]`: the script builds the brief (the reviewer's instructions, scope.md, tasks.md, the bound facts and, for code, the diff since the approval's base and the new files git does not ignore), calls each allowed outside reviewer, and saves each reply word for word to `.phaseproof/reviews/phase-NN-<kind>.<provider>.md` under one line it adds. HTTP reviewers get text only, with one call, a five minute limit, one retry after a 429 or 5xx, and clear messages for 401, 404 and a refused connection. Command reviewers run in the project folder with a fifteen minute limit, everything they started is stopped when it passes, and `git status` is compared before and after. Files that look like secrets and binary files are left out of the brief and named in it; a brief over the provider's `maxChars` is refused with its size and the three largest parts, never trimmed. Keys come from the environment variable the provider names and are never written or printed
- The script counts rounds by position, not by time. A reviewer is asked again only when what it reviews changed since its last call, and at most three times per phase and kind; after that `review` refuses until the owner allows the provider again. For each review the script records the provider, model, the hash of the saved file and a fingerprint of the code or docs in `.phaseproof/runs/outside-reviews.jsonl`, a chain of lines each holding the hash of the one before it, anchored by the line count and last hash in the allow record. A record file in `.phaseproof/` that was deleted, cut or edited makes `review` and `gate` refuse until the owner allows again. A rewind of the whole folder (checkout, reset) is not seen by that record, so the script also keeps a call count per phase, kind and provider in the git directory, which a reset does not rewind; the cap uses the larger count. Without git, or if that file is deleted, only the in-tree record is left
- `approve` prints each outside reviewer (name, model, where it runs, required or advisory), refuses a required reviewer that is not allowed, and needs a PASS from every required outside doc reviewer made against the current docs. Providers and reviewer lists are part of the approval's hash, only when present. `gate` needs, for each required outside code reviewer, a review file whose hash matches the record, a PASS, the signed model and settings, and a fingerprint equal to the current code, and names the reviewer that is missing or failing. An advisory FAIL is a gate warning with its first three blockers. `block` also applies when a required outside reviewer failed its third round. `status`, `report` and `doctor` show each reviewer
- The review files with a provider in the name and `approvals/providers.json` are script-only for file tools; the Claude review files stay writable. The shell rule for owner-only actions moved to one list (`scripts/lib/owner.mjs`, now `approve` and `allow`). It is 0.10's rule for the script path, extended to every action on the list: `phaseproof.mjs`, an optional quote, whitespace and the action refuse the command wherever they appear, and so does a pipeline with `xargs`, the script's file name and the action as a word. The short name and package runners are not guarded yet, because nothing installs the short name; that rule arrives with the command in phase 03
- The build and phase skills run `review code` and `review docs` after the Claude review when outside reviewers are set, send a required FAIL's blockers to the builder like any other, and stop with the one command for the owner when a provider is not allowed
- PRIVACY.md and the README now say what changed: phaseproof's own code makes a network request only when, and only to the provider, the owner has allowed. With nothing allowed it makes none, as before

## 0.10.0 - 2026-12-12

- Roles: a `roles` section in `.phaseproof/config.json` says which model and effort each of the seven agents runs on (researcher, explorer, builder, doc-reviewer, design-reviewer, code-reviewer, ship-verifier). A role you do not mention keeps its default: Haiku reads, Sonnet builds, Opus reviews, each with its effort written out. Models are the aliases `haiku`, `sonnet`, `opus` and `fable`; efforts are `low`, `medium`, `high`, `xhigh` and `max`. Full model IDs are refused, because Claude Code only takes aliases when it starts an agent
- `phaseproof roles` prints the table with the source of each value (default or config). `phaseproof roles set <role> <model> [--effort <level>]` changes one role. `phaseproof roles preset <name>` writes all seven: `default`, `lean` (everything on Sonnet or below, for plans without Opus) and `max` (builds on Opus, reviews on Fable)
- Fable is never a default, because on some plans it bills to usage credits
- The hook now also runs when an agent starts. In a project whose config has a `roles` section, it sets the model and effort of each phaseproof agent from the roles, on that call, so the setting does not depend on a prompt. It appends what it asked for to `.phaseproof/runs/roles-applied.jsonl`, and each review saved in `runs/reviews.jsonl` carries the model and effort that were applied. Claude Code may re-run a flagged request on an older model without saying so, so this records the model that was asked for, not a proof of the model that answered. In a project with no `roles` section the hook does nothing on agent starts, as before
- Roles are part of the owner's approval. `approve` prints the roles that differ from the defaults and warns, without refusing, when a reviewer is on a lower tier than the builder. It refuses a config with an unknown role, model or effort and names the key. Changing a role after approval closes code until the owner approves again, like changing a check command, and `roles set` and `roles preset` say so. Approvals made before 0.10 stay valid, and a project without a `roles` section is hashed exactly as before
- Approval stores the table of seven roles, and from then on the hook uses that table, not the live config, so a role edited and put back around a review cannot change which model reviews. The doc reviewer and design reviewer take their model from the config, since they work before a signature, and each start is recorded. `approve` prints the model of the last recorded doc-reviewer start and warns when it differs from the one being signed; this is information, not a refusal, and the model behind a docs or design review is not enforced in this release. The model that checks the code after approval is enforced. `gate` refuses a reviewer start that does not match the signed role, and roles with an unknown role, model or effort. The shell guard refuses any command that names `roles-applied.jsonl` or `.phaseproof/state.json`, in every tracked project and reads included (`cat`, `git diff --`, `git checkout --` on them, `git log -p` on `.phaseproof/runs/`), so look at them with the Read tool; its message no longer claims a write. `init` and `approve` also write `runs/roles-applied.jsonl -text` to `.phaseproof/.gitattributes`
- A project with a `roles` section no longer uses a copy of an agent in `~/.claude/agents/` for the model, because the hook sets it on each call. Projects without the section still do
- `doctor` warns when `CLAUDE_CODE_SUBAGENT_MODEL` or `CLAUDE_CODE_SUBAGENT_EFFORT` is set, reports roles problems and a reviewer below the builder, and names `roles preset lean` for the "model not available on your plan" failure. `status` shows a roles line when they differ from the defaults. The skills tell Claude to stop and point at `roles preset lean` on that failure instead of retrying
- Kickoff's first config has no `roles` section; its summary mentions `phaseproof roles`

## 0.9.1 - 2026-11-16

- README: the Why list covers facts bound to files and what comes back after a compact; the `facts` command is documented; "What it writes" shows `cache/`, `.gitignore` and `.gitattributes`; "What it runs and sends" now lists what the hooks read, run and write
- `facts --since` says "1 bound fact covers", not "cover"
- CI actions bumped: CodeQL 4.39.3, Scorecard 2.5.0, semantic-pull-request 6.1.2

## 0.9.0 - 2026-11-16

- Facts bound to files: a lesson in `docs/learnings.md` ending with `(applies to: <paths>)`, or an ADR with an `**Applies to:**` line, is shown to Claude along with its edit to one of those files, with its source line and whether a gate has checked it. Claude reads it right after the call, so it can correct a change that breaks the fact. The hook only adds context, never decides a permission, and adds nothing to a refused edit
- The code reviewer gets the facts that cover the changed code and rules on each one (holds, broken, outdated). by the fact's short id, so moving lines does not move a ruling. The gate refuses on a broken fact, warns on outdated and unruled ones, and records only the facts the review says hold as checked
- `phaseproof facts` lists facts, the facts for a file, or (`--since`) the facts that cover the changed code, and names facts whose paths match no file
- The build skill ends each new lesson with the files it is about, and the ADR template has an **Applies to:** line

## 0.8.0 - 2026-11-16

- After `/compact`, a resume, a fork or a new session, phaseproof puts back where the phase stands, not only which phase it is: open blockers from the last code review, the failing check and its last lines, and the next unticked task. It is read from the phase records, clipped, labelled as data, and only added while a phase is building (not while it is blocked or its approval is stale). Blockers and a failed run are marked when code was edited with Write or Edit after them. SessionStart runs no git for this

## 0.7.1 - 2026-11-15

- Ticking a box in tasks.md no longer closes code. Before, the builder's first `- [x]` made the approval stale and the gate refused with "scope changed". Only tasks.md boxes are folded; a box in scope.md or screens.md is still a scope change. CRLF line endings in the phase docs no longer count as a change. A 0.7.0 approval stays valid and can be re-approved as it is, but if it was made with boxes already ticked, or on CRLF files, the next tick closes code once and needs one more approval
- Every command and hook finds the project from a subfolder (the nearest `.phaseproof/state.json` above). Before, the CLI said "not tracked yet" after any `cd`, and following its advice made a second `.phaseproof/` inside the project. `init` now refuses there. This also means a Claude Code session opened in a subfolder of a tracked project is now gated, where before phaseproof did nothing there. `doctor` names the folder it is using
- `.phaseproof/` records are protected under every spelling the file system folds to that folder: any letter case (including the long s, `ſ`, which macOS folds to `s`), trailing dots or spaces, NTFS stream suffixes and the 8.3 short name on Windows. A path that spells the project folder itself differently (another letter case, or through a symlink such as `/tmp` for `/private/tmp`) now counts as inside the project, for code and records alike; before, it was treated as outside and allowed. A write through a symlink is judged by where it lands, even when the link's target does not exist yet, so `docs/notes.md` linked to `src/new.js` is code. A doc, review or config file that is hard-linked to another file is judged as code, and a `.phaseproof/` record linked to a file outside the project is still refused. Before, a write to `.PhaseProof/approvals/...` on macOS or Windows landed in `.phaseproof/` and was allowed. Reviews must be saved under the exact path `.phaseproof/reviews/`, with a lower-case file name
- A failing check prints its last 20 lines under the FAIL line
- A check is stopped after 10 minutes, together with every process it started, and counted as failed, instead of hanging the gate. Interrupting `check` or `gate` stops the running check too
- An empty or broken `state.json` gives a clear message pointing at `doctor` instead of a TypeError
- `approve` says when there is no git repository or no commit yet, and which protections are off because of it. Kickoff asks for a git repository with one commit
- The review parser reads `**VERDICT:** PASS` and `` `VERDICT: FAIL` ``, ignores the template line `VERDICT: PASS | FAIL`, reads `VERDICT: FAILED` as FAIL, and counts numbered and bold blockers. A review with a FAIL verdict line anywhere is a FAIL, even if another line says PASS
- `init` and `approve` write the `merge=union` rule for the review history to `.phaseproof/.gitattributes`, as the README already said
- `init` on a tracked project with `--check` says the checks were not changed and where to edit them
- The session context is put back after a fork (`/fork`, `/branch`, `--fork-session`) too
- `doctor` warns when `CLAUDE_CODE_SUBAGENT_MODEL_FORCE` makes Claude Code ignore the reviewers' `model: opus`

## 0.7.0 - 2026-10-27

- `/phaseproof:doctor` checks Node, git, the plugin's hooks, config, checks, the phase folder and scope, locked tests, a stale or lost approval, an ignored `.phaseproof/` and piles of untracked output, and says what to fix
- `/phaseproof:report` shows what the process caught, phase by phase: review rounds, failed reviews, blockers found and gate warnings. Review history is recorded from this version on, one line per review saved

## 0.6.0 - 2026-10-27

- `**Gate runs:**` in scope.md: phase commands the gate runs itself next to the project's checks, approved with the scope. Point one at the locked tests and a changed project test command cannot drop them (runner config still can; see the README)
- `**Budget:**` in scope.md (`300 lines, 8 files`): the gate warns when the phase's code outgrows it, `status` shows how much is used, and the code reviewer treats unjustified overruns as a major
- A Stop hook asks Claude to fix red checks, or say plainly that they are red, before it finishes a turn with a failed check run and no code changed since. It asks once per failed run, so it cannot re-block turn after turn
- Re-reviews start from the previous review's blockers and the diff since that review, so a fix round costs less than the first review

## 0.5.0 - 2026-10-26

- Locked tests: acceptance tests listed under `**Locked tests:**` in scope.md can be written while the phase is planned, are reviewed with the docs, and are closed to edits once the owner approves. Their contents are part of the approved scope, so changing or deleting them by any route closes code and the gate until the owner approves again, and the message names the file
- The gate refuses when the check commands or doc paths in `.phaseproof/config.json` changed after approval, and `approve` prints the commands it binds. Before, a builder could replace the test command and the gate would re-run that instead. What a command runs (an npm script, runner config) is not bound
- The gate refuses when reviewed code changed after the code review was saved, and names the files. Untracked files that only appear afterwards warn. The record is made when the review is saved with the Write or Edit tool
- Empty doc paths in config.json no longer make every file a doc
- Locked paths are matched without regard to case or Unicode form on every system, and through symlinks; `approve` names locks dropped since the previous approval
- If the review was recorded but the code cannot be read now (or git times out), the gate refuses and says why; files hidden with assume-unchanged or skip-worktree get a warning
- The gate record has a new `warnings` field with every warning; `testWarnings` keeps only the test guard's
- Approvals made before 0.5 have no config hash and are not checked against config changes
- The code reviewer reports each "Done when" criterion as verified or not, with the evidence, and treats code that special-cases locked tests as a blocker
- The doc reviewer checks that locked tests test what "Done when" promises

## 0.4.0 - 2026-10-20

- `/phaseproof:quick` for small changes: the owner approves with `approve --quick`, which skips the docs review; one code review and the gate still apply. Nothing in scope.md can make a phase quick
- Test guard: at gate time, tests that look deleted since the first approval and new skip or focus markers (JS/TS, Python, Go, Ruby, Rust, JVM, C#, Swift) are printed as warnings and recorded in gate.json. They do not block: after seven review rounds, every blocking version either had a bypass or refused legitimate work
- SessionStart hook re-states the current phase, its goal and whether code is open after startup, compact, clear and resume
- Existing codebases: kickoff maps the repo first and records the stack and conventions it actually has
- `docs/learnings.md`: each phase records what the reviewer caught; planning and both reviewers read it
- Code reviewer flags weakened tests and quick scopes that were really full phases

## 0.3.0 - 2026-10-20

- Shell guard: while code is closed, every Bash call is bracketed by a git snapshot and a diff. If the command changed, committed or wiped code, Claude is told which files and asked to stop and wait, and the owner gets a notice. Covers failing commands too (`PostToolUseFailure`)
- phaseproof never changes or deletes a file for this, and never suggests a destructive fix. An automatic rollback and an "undo it" message were built first and dropped after independent reviews found ways each could destroy uncommitted work
- Snapshots live in `.git/phaseproof/`, outside the working tree, so `git clean` and `git stash` cannot remove them and nothing is added to your project

## 0.2.2 - 2026-10-20

- Every agent gets a senior role and user-first checks: first five seconds, one primary action, plain copy, useful empty and error states, contrast and tap targets, failure behaviour the user sees, slow paths
- The design skill designs from the user's point of view

## 0.2.1 - 2026-10-20

- `init --phase NN` starts an existing project at the phase it is on
- kickoff adopts a project that already has a README and phases/ instead of rewriting them

## 0.2.0 - 2026-10-20

- A second failed code review blocks the phase: code closes and the gate refuses until the owner approves again
- Approval records a hash of scope.md, tasks.md and screens.md; editing them closes code, and re-approving needs a fresh docs review
- `status` shows a blocked phase and a stale approval

## 0.1.1 - 2026-10-20

- Plugin icon for the directory listing
- approve skill allows only its own command; status runs through the normal permission flow
- Hook reads only CLAUDE_PROJECT_DIR from the environment
- README lists what the plugin runs and sends

## 0.1.0 - 2026-10-20

- Gate script: init, status, approve, check, gate, next
- PreToolUse hook that keeps code closed until a phase is approved
- Skills: kickoff, phase, design, approve, build, ship, status
- Agents: researcher, explorer, builder, doc-reviewer, design-reviewer, code-reviewer, ship-verifier
- Templates for README, WORKLIST, ADR, phase scope, tasks, progress, gate, screens
