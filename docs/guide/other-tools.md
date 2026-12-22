# Other tools

## Other tools

phaseproof also holds the write gate in the **Codex CLI** (tested live against Codex 0.160), and, at a lower level, in three more tools. `phaseproof hosts` prints every tool it knows, its level and what to watch for. There are three levels, and nothing is called supported because it ought to work:

| Tool | Level | The hook config `install` writes |
|---|---|---|
| Claude Code | tested live | the plugin's own hooks |
| Codex CLI | tested live | `.codex/hooks.json` |
| GitHub Copilot CLI | built from the docs (read 2026-12-13) | `.github/hooks/phaseproof.json` |
| Gemini CLI | built from the docs (read 2026-12-13) | `.gemini/settings.json` |
| Antigravity CLI | built from the docs (read 2026-12-13) | `.agents/hooks.json` |
| Devin CLI | not supported yet: its hook reference prints no file-write message and does not name the keys of its write, edit and apply_patch tools | none |
| Mistral Vibe | not supported yet: its docs call the hook `pre_tool`, a release note calls an experimental one `before_tool` | none |
| Cursor, Windsurf | not supported yet: their hook docs redirect to other products | none |
| Cline, Roo Code | not supported yet: two config formats disagree | none |
| opencode | not supported yet: an open bug in how its hooks see subagent calls | none |
| Aider | advisory: it has no hook that can refuse a write, so reviews and the gate work and nothing blocks | none |

"Built from the docs" means the adapter was written from the tool's published hook reference, tested against messages taken or assembled from it (`tests/fixtures/hosts/<tool>/note.md` says which are which, and the page address), and has not been run on a live install. Gemini's and Antigravity's references print no example for a file write, so those messages are assembled from the field names and the tool pages. Copilot's reference does not list the keys inside a file tool's arguments; phaseproof reads `path`, `file_path`, `filePath` and `paths`, and reads `apply_patch` as patch text. Its file tools (`create`, `edit`, `str_replace_editor`) are judged by those path keys alone: file contents are never read, a key it does not know that holds an object is refused, and a key it does not know that holds plain text is ignored. `apply_patch` reads patch text from its patch values only and refuses any key it does not know. A Copilot tool that names its file under a key phaseproof does not read is therefore judged without that file; the adapter learns new keys when someone reports a real message.

To help move a tool up a level:

- Paste one hook message into an issue using "My tool's hook messages". Remove file contents, tokens and paths you want to keep private first; phaseproof does not record or trim anything for you.
- Say what differed: a write that was not refused, or a message the adapter did not read.

Install it into a repo from a clone (no npm publish needed):

```
git clone https://github.com/speedsharmaai/phaseproof ~/phaseproof
ln -s ~/phaseproof/bin/phaseproof.mjs ~/.local/bin/phaseproof    # once: nothing else puts the short name on your PATH
cd your-project && phaseproof init && phaseproof install codex
phaseproof allow claude        # the owner, in a terminal; see below
```

The link can go in any folder that is on your PATH; instead of it you can use a package runner pointed at the repository (`npx github:speedsharmaai/phaseproof <command>`). `install` shows the files it will write first and writes only inside the project, never in your home folder. Then open Codex in the project, trust it, and trust phaseproof's hooks with `/hooks`: Codex loads project hooks only for a trusted project and only after you review them, and phaseproof cannot do that for you. When you do, Codex itself records the trust in your `~/.codex/config.toml` (a `[projects."<path>"]` entry and the hook's trusted hash). `install` never writes there, and neither does the end-to-end test, which passes trust to Codex for one run on the command line.

What changes on Codex:

- A file edit is refused before it happens. Codex sends edits as patch text; every path the patch names (the source and the destination of a move too) is judged like a file write, and a patch whose paths cannot be read is refused.
- A shell command is reported after it ran if it wrote code while the phase was closed: the agent is told, and so is the owner. Nothing is undone.
- There is no Claude agent, so the script fetches the first review itself: `phaseproof review docs` and `phaseproof review code` ask a provider the owner allowed (`claude`, the Claude CLI, by default; or the one the role's first entry names) and write `phase-NN-docs.md` or `-code.md` with a record. In a project with Codex installed, `approve` and `gate` take a first review only when the script fetched it and what it saw is unchanged, or when Claude Code's own hook recorded a session saving that exact file. Every file in `.phaseproof/reviews/` is closed to Codex's file edits and shell. On Codex the first review, the phase docs and the diff, goes to the provider the owner allowed, and nowhere else.
- Only the owner approves: `phaseproof approve NN`, typed in their own terminal. Started by that name, `approve`, `allow`, `install` and `uninstall` refuse unless standard input and output are a terminal. Codex's own shell has no terminal, so an owner-only action run there by the short name is refused by the terminal rule as well as by the hook's text rule.

Limits, in plain words:

- A hook that times out, errors or cannot start lets the call through on Codex (a patch went through a hook that hung past its limit). The hook command is `node` and an absolute path to this clone, so a repo checked out elsewhere needs `uninstall codex` and `install codex` again, and `node` has to be on the PATH Codex runs hooks with.
- A patch is read line by line with leading whitespace ignored, and only exact header lines (`*** Add File: `, `*** Delete File: `, `*** Update File: `, `*** Move to: `) count as paths; any other line is content. A context line inside a hunk that is shaped exactly like a header (` *** Add File: src/x.js`) is judged as a path too, which can only refuse an honest edit, never let one through.
- The hook matches `apply_patch` and shell commands. A file written by an MCP tool is not seen. A shell write is caught after it happens, and only for code that was closed when the command started.
- The stop nudge and the session note are Claude Code features and are not ported.
- `allow` records a command provider's program as found on your PATH, not the file behind a link, so an update of `claude` or `codex` that moves the real file into a new version folder keeps working. `phaseproof doctor` then says the program behind the path changed since it was allowed (it names the old and the new file); nothing else changes and nothing asks you to allow again. A different program put at that path is not noticed.
- Codex's trust steps (project and hooks) are yours. If hooks are not trusted, the gate is off and phaseproof cannot see that; `doctor` reminds you.
- The shell rule for the short name and for package runners reads a command as words and honours quotes: it refuses when an unquoted word is `phaseproof` (or a path or package address ending in it) and a later word in the same command is `approve`, `allow`, `install` or `uninstall`, including inside `sh -c` and `eval` strings, and with `xargs` anywhere in the pipeline. It refuses by mistake an unquoted `echo phaseproof approve`, another script given those two words as bare arguments, `grep -l phaseproof *.md | xargs grep approve` (the xargs rule looks anywhere in the pipeline) and `pnpm --filter phaseproof install`. It also reads a `phaseproof` address with a `#ref` or `.git` ending, `phaseproof.cmd`, `.js`, `.mjs` and `.exe`, `bash -c --` and `$'...'` strings, a quoted string piped into `sh`, `bash` or `zsh`, and the words inside `$(...)` and backticks. It misses a word built by a variable (`p=phaseproof; $p approve`), a program that fakes a terminal, and anything that does not name the tool. `"phase""proof"` and `$(echo phaseproof) approve` are caught. The words inside `$(...)` and backticks count both as a command of their own and as part of the command around them, so `echo $(phaseproof status) approve` is refused by mistake. Past 64 KB a command is not read word by word: it is refused if it holds `phaseproof` and an owner-only word anywhere, and allowed otherwise. It stops habit, not intent. It is on for every host, Claude Code included, and heredoc bodies are not read as commands (a command piped into a shell from a heredoc is a miss). The script-path rule from 0.10 is unchanged and covers the same four actions.
- The installed hook config is protected from file edits and checked by `approve`, `gate`, `status` and `doctor`, but a shell command that edits it without naming `.phaseproof/` is a text-match miss. `AGENTS.md` is advice: the agent may edit it, and losing the section does not open the gate.
- Two installs in one repo (Claude Code's plugin and Codex's hook) each use their own adapter, named on the command line; nothing is detected from the shape of a message.
- A rewind of the whole `.phaseproof/` folder (checkout, reset) can bring back an older `hosts.json`. A phase approved with Codex installed refuses to pass its gate if the record no longer lists it.
- The `claude` provider (`claude -p --permission-mode plan`) ran once for real, on 2026-12-12, on a tiny docs review (haiku, a two-line scope: it answered in 14 seconds with a FAIL and two blockers). It has had no wider use; the tests use a fake program.
- Windows: the hook command is written for a POSIX shell and was not run there.

What changes on Copilot CLI, Gemini CLI and Antigravity CLI, and what does not:

- `install <copilot|gemini|antigravity>` writes one file, that tool's hook config (see the table), adding to what is there, and records it in `approvals/hosts.json`. No skills and no `AGENTS.md`: you run phaseproof's commands in a terminal. `uninstall` takes it back; `git status` is clean again. Both are owner only. The hook is named on the command line (`--host copilot`), so one tool's message is never judged as another's.
- A file edit by the tool's own file tools is refused before it happens, with the same rules as on Claude Code and Codex. A file tool whose path cannot be read is refused, open or closed, with a message naming the tool. The first review is fetched by the script as on Codex, and every file in `.phaseproof/reviews/` is closed.
- A shell command that writes a file is not seen on these three tools, and nothing is reported after the fact. That report stays on Claude Code and Codex. A shell command that names an owner-only action (`approve`, `allow`, `install`, `uninstall`) or the records in `.phaseproof/` is refused before it runs. The installed hook config is protected from the tool's file tools, and `approve`, `gate`, `status` and `doctor` say when phaseproof's entry was removed or changed (`approve` and `gate` then refuse); but a shell command such as `rm .github/hooks/phaseproof.json` or `echo {} > .gemini/settings.json` is not stopped, since it names neither an owner-only action nor `.phaseproof/`.
- Copilot only runs repository hooks after workspace admission, and managed settings (`allowManagedHooksOnly`, `strictPluginOnlyCustomization`) can block them; without admission there is no gate, and phaseproof cannot see that. In a sandboxed session a hook may read only the folder its config was loaded from, so the command, which points at the plugin's folder, may crash, and on Copilot a crash refuses every call. The reference says a hook can read the folder it was loaded from, so copying the hook scripts under `.github/hooks/` would be the remedy; this release does not build it.
- Copilot CLI lets a call through when a hook times out (30 s here). A hook that crashes or exits non-zero refuses every call, so the file `install` writes names a path on this machine: do not commit it, because Copilot's cloud agent and a teammate's clone read the same folder and would then refuse every edit. Copilot also reads `.claude/settings.json`; phaseproof does not rely on that.
- Gemini CLI refuses on exit code 2 only; any other failure is a warning and the call goes ahead. Its page does not say what a timeout does. A project hook that changes is untrusted until you accept it in Gemini. It is being replaced by Antigravity CLI for unpaid-tier and Google One users.
- Antigravity CLI's page documents a JSON refusal and no exit code, and nothing about a crash or a timeout. Its headless page says an action that needs approval it cannot get is soft-denied and the run exits 0; it does not say what a hook's refusal does there.
- Measured on a repository of 30,000 tracked files the hook took 0.04 to 0.05 s per call (macOS, Node 22), far under each tool's limit.
