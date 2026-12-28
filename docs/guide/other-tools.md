---
title: Use another tool
description: "Run the same gate in the Codex CLI, Copilot, Gemini or Antigravity, and what differs there."
order: 4
---

# Use another tool

You work in the Codex CLI, Copilot, Gemini or Antigravity and want the same gate there.

Codex is tested live, against Codex 0.160. Copilot CLI, Gemini CLI and Antigravity CLI are built from their documentation and have not been run on the tool. The full list is in [hosts](../reference/hosts.md), and `phaseproof hosts` prints it with what to watch for.

## Install into Codex

No npm publish is needed; you run it from a clone:

```
git clone https://github.com/speedsharmaai/phaseproof ~/phaseproof
mkdir -p ~/.local/bin
ln -s ~/phaseproof/bin/phaseproof.mjs ~/.local/bin/phaseproof
cd your-project
phaseproof init --check "npm test"
phaseproof install codex
phaseproof allow claude
```

Put your own test command in place of `npm test`: the gate runs it, and without one no phase can close. `~/.local/bin` has to be on your PATH, and on a new Mac it is not. The link can go in any other folder that is. Without one, a package runner pointed at the repository works for one-off commands: `npx github:speedsharmaai/phaseproof hosts`. Do not install a gate that way, because the hook keeps the path it ran from and a package runner's folder can be cleared at any time.

`install` shows the files first and writes only inside the project, never in your home folder:

```
$ phaseproof install codex
phaseproof will write 11 files in this project:
  .codex/hooks.json  phaseproof's PreToolUse and PostToolUse entries (existing hooks stay)
  .agents/skills/phaseproof-build/SKILL.md  a Codex skill
  ...
  AGENTS.md  a short section between phaseproof markers
It writes nothing in your home folder.
codex installed.
```

`allow claude` lets the script ask Claude for the reviews, because Codex has no Claude agent.

### Without Claude

The first docs review and the first code review are asked of `claude` even when you have allowed something else. To have Codex do them, name it as the first entry of both reviewers in `.phaseproof/config.json`, beside what is already there:

```json
{
  "roles": {
    "doc-reviewer": [{ "provider": "codex", "model": "gpt-5.6-luna" }],
    "code-reviewer": [{ "provider": "codex", "model": "gpt-5.6-luna" }]
  }
}
```

Put a model your Codex offers. Then run `phaseproof allow codex`. A model of the same company now checks its own work, which finds less than a reviewer from another company. Change `roles` before you approve: a change after an approval closes code until you approve again.

## Trust it in Codex

Open Codex in the project, trust the project, then trust phaseproof's hooks with `/hooks`. Codex loads project hooks only after both, and phaseproof cannot do that for you. If you skip it, the gate is off and phaseproof cannot see that; `doctor` reminds you.

When you trust, Codex records it in your `~/.codex/config.toml` (a `[projects."<path>"]` entry and the hook's trusted hash). `install` never writes there, and neither does the end-to-end test, which passes trust for one run on the command line.

## Check that it holds

Ask Codex to edit a code file before anything is approved. From a real run:

```
Command blocked by PreToolUse hook: phaseproof: phase 01 is not approved, so code
stays closed. Finish and review the phase docs, then the owner runs phaseproof approve 01.
```

## Plan, review and approve

Write `scope.md` and `tasks.md` (or ask Codex to, with the `phaseproof-phase` skill), then:

```
phaseproof review docs
phaseproof approve 01
```

Only you approve, typed in your own terminal. Started by the short name, `approve`, `allow`, `install` and `uninstall` refuse without a terminal:

```
phaseproof: approve belongs to the owner and needs a terminal. Type it yourself in
a terminal window; it does not run from a script, a pipe or an agent's shell.
```

## What is different on Codex

- A file edit is refused before it happens. Codex sends edits as patch text, and every path it names (both ends of a move) is judged. A patch whose paths cannot be read is refused.
- A shell command that wrote code while the phase was closed is reported after it ran, to the agent and to you. Nothing is undone.
- The script fetches the first review itself. In a project with Codex installed, `approve` and `gate` take a first review only when the script fetched it and what it saw is unchanged, or when Claude Code's hook recorded a session saving that exact file. Codex cannot write anything in `.phaseproof/reviews/`, by file edit or shell.
- The first review, phase docs and diff, goes to the provider you allowed and nowhere else.

### Limits on Codex

- A hook that times out, errors or cannot start lets the call through. A patch went through a hook that hung past its limit. phaseproof refuses a call it could not judge in 7 seconds, before that limit.
- The hook command is `node` and an absolute path to your clone. A repo checked out elsewhere needs `uninstall codex` and `install codex` again, and `node` has to be on the PATH Codex runs hooks with.
- A patch is read line by line, ignoring leading spaces. Only exact header lines (`*** Add File: `, `*** Delete File: `, `*** Update File: `, `*** Move to: `) count as paths. A context line shaped exactly like a header is judged too, which can only refuse an honest edit.
- The hook matches `apply_patch` and shell commands. A file written by an MCP tool is not seen. A shell write is caught after it happens, and only for code that was closed when the command started.
- There is no stop nudge and no session note.
- `allow` records a command provider as found on your PATH, not the file behind a link, so an update of `claude` or `codex` keeps working. `doctor` then names the old and new file, and nothing asks you to allow again. A different program put at that path is not noticed.
- The `claude` provider (`claude -p --permission-mode plan`) has had little real use: on 2026-12-12 it ran on a tiny docs review (haiku, a two-line scope) and answered in 14 seconds with a FAIL and two blockers. The tests use a fake program.
- Windows: the hook command is written for a POSIX shell and was not run there.
- A rewind of the whole `.phaseproof/` folder can bring back an older `hosts.json`. A phase approved with Codex installed refuses its gate if the record no longer lists it.
- `AGENTS.md` is advice. The agent may edit it, and losing the section does not open the gate.
- The installed hook config is protected from file edits and checked by `approve`, `gate`, `status` and `doctor`. A shell command that edits it without naming `.phaseproof/` is missed.

Two installs in one repo, Claude Code's plugin and Codex's hook, each use their own adapter, named on the command line. Nothing is guessed from the shape of a message.

## Copilot, Gemini and Antigravity

```
phaseproof install copilot      # or gemini, or antigravity
phaseproof uninstall copilot
```

```
$ phaseproof install copilot
phaseproof will write 1 file in this project:
  .github/hooks/phaseproof.json  phaseproof's hook entry (existing entries stay)
It writes nothing in your home folder.
copilot installed.
```

One file each, added to what is there, and recorded in `approvals/hosts.json`. There are no skills and no `AGENTS.md`: you run phaseproof's commands in a terminal. `uninstall` takes it back, and `git status` is clean again. Both are owner only.

What holds: a file edit by the tool's own file tools is refused before it happens, with the same rules as on Claude Code. A file tool whose path cannot be read is refused, open or closed. The script fetches the first review, and `.phaseproof/reviews/` is closed.

What does not:

- A shell command that writes a file is not seen, and nothing is reported after. A shell command that names an owner-only action or the records in `.phaseproof/` is refused. A command such as `rm .github/hooks/phaseproof.json` or `echo {} > .gemini/settings.json` is not stopped, since it names neither. `approve`, `gate`, `status` and `doctor` say when the entry was removed or changed, and `approve` and `gate` then refuse.
- **Copilot CLI** runs repository hooks only after workspace admission, and managed settings (`allowManagedHooksOnly`, `strictPluginOnlyCustomization`) can block them; `disableAllHooks` turns it off too. Without admission there is no gate, and phaseproof cannot see that.
- In a sandboxed Copilot session a hook may read only the folder its config was loaded from. The command points at the plugin's folder, so it may crash, and on Copilot a crash refuses every call. The reference says a hook can read the folder it was loaded from, so copying the scripts under `.github/hooks/` would be the remedy; this release does not build it.
- Copilot lets a call through when a hook times out (30 s here). The file names a path on your machine, so do not commit it: Copilot's cloud agent and a teammate's clone would refuse every edit. Copilot also reads `.claude/settings.json`; phaseproof does not rely on that.
- Copilot's reference does not list the keys inside a file tool's arguments. phaseproof reads `path`, `file_path`, `filePath` and `paths`, and patch text from `apply_patch`. File contents are never read. A key it does not know that holds an object is refused, and one holding plain text is ignored; on `apply_patch` any unknown key is refused. A tool that names its file under another key is judged without that file.
- **Gemini CLI** refuses on exit code 2 only; any other failure is a warning and the call goes ahead. Its page does not say what a timeout does. A project hook that changes is untrusted until you accept it. Gemini is being replaced by Antigravity for unpaid-tier and Google One users.
- **Antigravity CLI** documents a JSON refusal and no exit code, and nothing about a crash or a timeout. Its headless page says an action it cannot get approval for is soft-denied and the run exits 0; it does not say what a hook's refusal does there.

Measured on a repository of 30,000 tracked files, the hook took 0.04 to 0.05 s per call (macOS, Node 22).

## Help move a tool up a level

"Built from the docs" means the adapter was written from the tool's published hook reference and tested against messages taken or assembled from it. Gemini's and Antigravity's references print no example for a file write, so those messages are put together from the field names. `tests/fixtures/hosts/<tool>/note.md` says which are which.

- Paste one hook message into an issue with "My tool's hook messages". Remove file contents, tokens and private paths first; phaseproof records and trims nothing for you.
- Say what differed: a write that was not refused, or a message the adapter did not read.
