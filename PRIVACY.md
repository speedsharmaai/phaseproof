# Privacy

phaseproof has no server, no account and no telemetry. It collects nothing. It makes a network request only when you have allowed an outside reviewer with `phaseproof allow`, and then only to that reviewer.

## What it stores

Files inside your project, under `.phaseproof/`, and one small file in the git directory (below):

- `config.json`: the check commands you chose, and the model and effort for each agent if you set any
- `state.json`: the current phase number
- `reviews/`: reviewer reports written during a session
- `approvals/` and `gates/`: `approvals/providers.json` (the outside reviewers you allowed: their settings, the name of the key's environment variable, never a key, and where the record of outside reviews stands), timestamps, the git commit hash, check exit codes, hashes of the review files, of the check commands and doc paths, the paths and hashes of locked tests, and in `gates/` any warnings (file paths, and for tests up to 120 characters of the flagged line)
- `runs/`: the last output lines of your check commands, the paths and content hashes of the code the code review saw, and a review history (phase, kind, verdict, number of blockers, time and a hash of each review, and the model and effort the hook applied to that reviewer)
- `runs/outside-reviews.jsonl` and the saved replies in `reviews/`: only after you allowed an outside reviewer: the phase, kind, provider, model, verdict, a hash of the reply and a fingerprint of the code or docs it saw
- `approvals/hosts.json`: only after `phaseproof install <tool>`: the files install wrote and their hashes
- `cache/host-messages.jsonl` and `cache/record.json`: only while `phaseproof hosts --record <tool>` runs, and the messages stay after `--stop` until you delete them. Each line is one message the tool's hooks received. Tool names, key names, numbers, true and false, and string values up to 40 characters stay; every longer string value, at any depth (file contents, patches, commands, long paths, anything that looks like a secret), is replaced by its length. Tool arguments sent as a JSON string are opened one level so their keys stay; nothing inside them is parsed. A short value, such as a short path, a short command or a short token, is not cut. Trimming happens before the line is written. A line still over 2,000 characters is cut to its tool name and key names. Nothing is sent anywhere; `cache/` is kept out of git. Read the file before you paste it into an issue
- `runs/roles-applied.jsonl`: only in a project whose config has a `roles` section, one line each time a phaseproof agent starts: the time, phase, role, and the model and effort the hook asked for

None of these contain names, emails or other personal data unless you put them there. You can delete the folder at any time.

Outside `.phaseproof/`, it writes one file that stays, and short-lived records. The file that stays exists only after you have allowed an outside reviewer: `outside-rounds.json` in `phaseproof/` inside the repository's common git directory (`.git/phaseproof/outside-rounds.json`, shared by linked worktrees). It holds the phase, the kind of review, the provider's name and a number, for each outside reviewer asked, so a checkout of `.phaseproof/` does not give a reviewer its rounds back. It holds nothing from your project, stays until you run `phaseproof allow` for that provider (which clears its entries) or delete it, and a project without git has none. The short-lived records go to `phaseproof/` inside the git directory (`.git/phaseproof/`, or the worktree's or submodule's git dir) while code is closed: file paths, sizes, modification times, hashes and symlink targets around each shell command, never file contents. Each record is removed after its command. A record left by a command that never ran (denied or interrupted) is pruned by a later snapshot in the same repository once it is a day old.

At gate time the test comparison only reads git history and your working tree; the gate itself writes its record under `.phaseproof/gates/` and runs the check commands you configured.

## What `install copilot`, `gemini` and `antigravity` write outside `.phaseproof/`

Only inside your project, and only when you run it: one hook config file each, `.github/hooks/phaseproof.json` (Copilot CLI), `.gemini/settings.json` (Gemini CLI, phaseproof's entry added to what is there) or `.agents/hooks.json` (Antigravity CLI). `uninstall` removes what is unchanged and names anything you edited. `phaseproof hosts --record <tool>` adds a logging hook to that tool's config (`.devin/hooks.v1.json` for Devin CLI, `.codex/hooks.json` for Codex) until `--stop`.

## What `install codex` writes outside `.phaseproof/`

Only inside your project, never in your home folder, and only when you run it: `.codex/hooks.json` (phaseproof's two hook entries, added to what is there), `.agents/skills/phaseproof-<name>/SKILL.md` (nine skills in Codex's format) and a marked section in `AGENTS.md`. `phaseproof uninstall codex` removes what is unchanged and names anything you edited. Codex keeps its own record of which hooks you trusted, in your own Codex settings; phaseproof does not read or write it.

## What it sends

With no outside reviewer allowed, the plugin's own code (the hook and `scripts/phaseproof.mjs`) makes no network requests.

After you run `phaseproof allow <provider>` (only you can; Claude cannot, and a provider that is only written in the config is never called), `phaseproof review docs` or `review code` sends that provider the reviewer's instructions, the phase's `scope.md` and `tasks.md`, the facts bound to the changed files, and for a code review the diff since the approval's base and the contents of new files that git does not ignore. Files that look like secrets (`.env*`, `credentials*`, anything under `.aws/`, `.npmrc`, `.netrc`, `id_rsa*` and the other `id_*` keys, and `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.crt`, `*.cer`, `*.jks`, `*.keystore`, `*.kdbx`) and binary files are left out, and the brief names them. It goes to the address in the provider's `baseUrl` (for the built-ins: `localhost` for Ollama and LM Studio, `api.openai.com`, `api.deepseek.com`, `generativelanguage.googleapis.com`, `openrouter.ai`, `api.groq.com`) with a key read from the environment variable the provider names, or to the command-line tool you allowed (for example the Codex CLI), which runs in your project folder, can read every file in it, and sends what it likes to its own service under its own terms. phaseproof never writes or prints a key. On Codex, where no Claude agent exists, the first review (docs and code) is fetched by the script the same way: the phase docs and the diff go to the provider you allowed for it (`claude`, the Claude command-line tool, unless the role's first entry names another), and to nobody else. What each company does with the text is in its own privacy terms, not here. `allow --remove <provider>` takes the permission away.

Two agents can use Claude Code's built-in WebSearch and WebFetch tools when a skill asks them to: `researcher` for public docs and references, and `ship-verifier` for your own deployed URL. Those requests are made by Claude Code under your normal permission settings.

## Contact

Questions: open an issue at https://github.com/speedsharmaai/phaseproof/issues
