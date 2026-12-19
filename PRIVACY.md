# Privacy

phaseproof has no server, no account and no telemetry. It collects nothing. It makes a network request only when you have allowed an outside reviewer with `phaseproof allow`, and then only to that reviewer.

## What it stores

Files inside your project, under `.phaseproof/`, and one small file in the git directory (below):

- `config.json`: the check commands you chose, and the model and effort for each agent if you set any
- `state.json`: the current phase number
- `stack.json`: only after `phaseproof stack`: what your project depends on (kind, name, folder), each with the file paths and line numbers that show it, the env key names that might name a dependency, and the list of files it read. Env files are read for key names only, never values
- `reviews/`: reviewer reports written during a session
- `approvals/` and `gates/`: `approvals/providers.json` (the outside reviewers you allowed: their settings, the name of the key's environment variable, never a key, and where the record of outside reviews stands), timestamps, the git commit hash, check exit codes, hashes of the review files, of the check commands and doc paths, the paths and hashes of locked tests, and in `gates/` any warnings (file paths, and for tests up to 120 characters of the flagged line)
- `runs/phase-NN-sim.json`: only after `phaseproof sim up`: whether the simulation was sealed, each container's name and networks, and the result of the four probe checks
- `runs/sim/<run>.json` and `runs/sim/compare-<id>.json`: only after `phaseproof sim run` or `sim compare`: the code fingerprints before and after, the image ids, both seal results, and for each step its start, duration, outcome and a hash of what it saw. No response bodies, no messages, no headers. Committed with the rest of `runs/`
- `cache/sim/<run>/`: only after `sim run` or `sim compare`: what each step saw (the answer, the command output, the message), after credential-looking keys and values and the secrets in the services' environment are replaced. It is kept out of git, and can still hold anything your app returns that does not look like a credential
- `cache/sim/<run>/<scenario>/calls-<api>.json`: after `sim run` against a mocked API: for each call the mock saw, its method, path without the query, status and the two JSON bodies, after the same replacement. Never a header, cookie or address. `phaseproof sim drift` reads them
- `runs/sim-faults.json`: only while a `fault` step is active (and after a run that was killed): which fault, on which service or mock, since when
- `runs/sim/<run>.json` also holds, after a `browser` step, the evidence list (kind, the name the test gave, scenario, step, file name, size, sha256) and which browser ran, sealed in a container or on the host
- `cache/sim/<run>/evidence/`: after a `browser` step: the video, the screenshots, their difference images and the trace of a failed step, exactly as the browser made them, so they show whatever your app showed on screen. Kept out of git; the last 3 runs of a phase keep theirs
- `cache/phase-NN-sim.compose.json`: only after `phaseproof sim up`: the compose model that ran, which Docker filled in from your compose files and your environment, so it can hold values from them. `cache/` is kept out of git
- `runs/`: the last output lines of your check commands, the paths and content hashes of the code the code review saw, and a review history (phase, kind, verdict, number of blockers, time and a hash of each review, and the model and effort the hook applied to that reviewer)
- `runs/outside-reviews.jsonl` and the saved replies in `reviews/`: only after you allowed an outside reviewer: the phase, kind, provider, model, verdict, a hash of the reply and a fingerprint of the code or docs it saw
- `approvals/hosts.json`: only after `phaseproof install <tool>`: the files install wrote and their hashes
- `runs/roles-applied.jsonl`: only in a project whose config has a `roles` section, one line each time a phaseproof agent starts: the time, phase, role, and the model and effort the hook asked for

`/phaseproof:stack` also writes `docs/stack.md`, a page for people with the same names and `file:line` positions plus what the explorer agent found in your code. Nothing in `docs/stack.md` or `stack.json` comes from a network call: the scan reads files only.

`phaseproof sim init` also writes `sim/` in your project (not under `.phaseproof/`): `sim.json`, `compose.sim.yml` and WireMock stubs. Stubs hold shapes: header values and anything that looks like a credential are replaced with `<redacted>` before a stub is written.

None of these contain names, emails or other personal data unless you put them there. You can delete the folder at any time.

Outside `.phaseproof/`, it writes one file that stays, and short-lived records. The file that stays exists only after you have allowed an outside reviewer: `outside-rounds.json` in `phaseproof/` inside the repository's common git directory (`.git/phaseproof/outside-rounds.json`, shared by linked worktrees). It holds the phase, the kind of review, the provider's name and a number, for each outside reviewer asked, so a checkout of `.phaseproof/` does not give a reviewer its rounds back. It holds nothing from your project, stays until you run `phaseproof allow` for that provider (which clears its entries) or delete it, and a project without git has none. The short-lived records go to `phaseproof/` inside the git directory (`.git/phaseproof/`, or the worktree's or submodule's git dir) while code is closed: file paths, sizes, modification times, hashes and symlink targets around each shell command, never file contents. Each record is removed after its command. A record left by a command that never ran (denied or interrupted) is pruned by a later snapshot in the same repository once it is a day old.

At gate time the test comparison only reads git history and your working tree; the gate itself writes its record under `.phaseproof/gates/` and runs the check commands you configured.

## What `sim run --online` sends

Nothing, unless the owner types `phaseproof sim run --online` (or `sim up --online`) in a terminal; the agent's shell and a run without a terminal are refused when typed the plain way; a spelling hidden on purpose (an alias, a variable, a copy of the script, a faked terminal) is not stopped, and an online run is never proof and records the addresses it calls. It runs the scenarios with the network on, so the app and the mock container send real requests, with the real keys your environment gives the app, to the addresses in the variable the app reads each API's address from (`mocks.<api>.env` in `sim.json`). Before it starts it prints those addresses, says that with the network on the containers can reach anything the machine can reach, and waits for you to type `yes`. An address with a user name, password, query or fragment is refused, so a key never lands in a record. The record (`runs/sim/<run>.json`) holds the addresses and says the run was not sealed. It never holds a header. The compose model Docker fills in from your environment, which can hold real keys, is removed when the run ends. `phaseproof sim drift` only reads what earlier runs kept.

## What `sim` runs

Only when you or the agent run `phaseproof sim`. It runs the `docker` command on your machine, with an argument list and never a shell, inside your project: `sim up` pulls the images your compose files name from their registries, builds the images they build, creates the containers, inspects them, starts them, and runs one throwaway container to try to reach the internet, the host and the outside by way of the proxy, all of which have to fail. Pulling and building happen with the network on, before the seal exists, and a Dockerfile can fetch anything. phaseproof itself sends nothing anywhere and reads no secrets; what Docker sends to a registry is under Docker's own terms. `sim run` and `sim compare` do the same, build the images with the network on, play the scenarios through the door and with `docker compose exec` inside the named containers, and with `--ref base` create a temporary `git worktree` of the approval's base commit in your temp folder (git's own command, with an argument list, hooks switched off for that one call) and remove it afterwards. When a phase's scope says `**Proof:** required`, `approve` also reads `docker info` and `docker context inspect` and records the full path of `docker`, its endpoint and the daemon's id in the approval, and a hash of every file under `sim/`. `sim down` removes only the containers, networks and volumes of the simulation's own compose project. A `browser` step also runs `docker build` (an image from Playwright's official image plus the packages in `sim/browser/package-lock.json`, installed with `npm ci --ignore-scripts`, with the network on), `create`, `cp`, `start`, `kill` and `rm` on its own container. The official image, `mcr.microsoft.com/playwright:v1.65.2-noble` (about 1 GB), is pulled only by `phaseproof sim pull-browser`, which the `/phaseproof:simulate` skill runs only after the owner says yes; `sim run` never pulls it. With `"mode": "host"` it runs the command `sim.json` names on your machine, with no seal. `doctor` runs `docker version`, `docker compose version` and `docker info` only in a project that has `sim/sim.json`, and checks free disk before the browser image is pulled.

## What `install copilot`, `gemini` and `antigravity` write outside `.phaseproof/`

Only inside your project, and only when you run it: one hook config file each, `.github/hooks/phaseproof.json` (Copilot CLI), `.gemini/settings.json` (Gemini CLI, phaseproof's entry added to what is there) or `.agents/hooks.json` (Antigravity CLI). `uninstall` removes what is unchanged and names anything you edited.

## What `install codex` writes outside `.phaseproof/`

Only inside your project, never in your home folder, and only when you run it: `.codex/hooks.json` (phaseproof's two hook entries, added to what is there), `.agents/skills/phaseproof-<name>/SKILL.md` (nine skills in Codex's format) and a marked section in `AGENTS.md`. `phaseproof uninstall codex` removes what is unchanged and names anything you edited. Codex keeps its own record of which hooks you trusted, in your own Codex settings; phaseproof does not read or write it.

## What it sends

With no outside reviewer allowed, the plugin's own code (the hook and `scripts/phaseproof.mjs`) makes no network requests.

After you run `phaseproof allow <provider>` (only you can; Claude cannot, and a provider that is only written in the config is never called), `phaseproof review docs` or `review code` sends that provider the reviewer's instructions, the phase's `scope.md` and `tasks.md`, the facts bound to the changed files, and for a code review the diff since the approval's base and the contents of new files that git does not ignore. Files that look like secrets (`.env*`, `credentials*`, anything under `.aws/`, `.npmrc`, `.netrc`, `id_rsa*` and the other `id_*` keys, and `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.crt`, `*.cer`, `*.jks`, `*.keystore`, `*.kdbx`) and binary files are left out, and the brief names them. It goes to the address in the provider's `baseUrl` (for the built-ins: `localhost` for Ollama and LM Studio, `api.openai.com`, `api.deepseek.com`, `generativelanguage.googleapis.com`, `openrouter.ai`, `api.groq.com`) with a key read from the environment variable the provider names, or to the command-line tool you allowed (for example the Codex CLI), which runs in your project folder, can read every file in it, and sends what it likes to its own service under its own terms. phaseproof never writes or prints a key. On Codex, where no Claude agent exists, the first review (docs and code) is fetched by the script the same way: the phase docs and the diff go to the provider you allowed for it (`claude`, the Claude command-line tool, unless the role's first entry names another), and to nobody else. What each company does with the text is in its own privacy terms, not here. `allow --remove <provider>` takes the permission away.

Two agents can use Claude Code's built-in WebSearch and WebFetch tools when a skill asks them to: `researcher` for public docs and references, and `ship-verifier` for your own deployed URL. Those requests are made by Claude Code under your normal permission settings.

## Contact

Questions: open an issue at https://github.com/speedsharmaai/phaseproof/issues
