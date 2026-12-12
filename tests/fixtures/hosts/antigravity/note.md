# Antigravity CLI hook messages

- Read on 2026-12-13: https://antigravity.google/docs/hooks/ (one page for the app, the CLI and the IDE; no date on it), and https://antigravity.google/docs/cli/headless/. `https://antigravity.google/docs/hooks.md` returns a different, shorter text that points to `/docs/ide/extensions/acp#hooks`; it was not used.
- Event: `PreToolUse`, `PostToolUse` (failure arrives as an `error` field on PostToolUse). Config: `.agents/hooks.json` in the workspace; the top-level key is a hook name: `{"my-hook": {"PreToolUse": [{"matcher": "run_command", "hooks": [{"type": "command", "command": "...", "timeout": 10}]}]}}`. `timeout` is in seconds, default 30. `matcher` is a regex on the tool name.
- Message: `toolCall` with `id`, `name`, `args`; `stepIdx`, `hookEventName`, `cwd`, `conversationId`, `workspacePaths`, `modelName`.
- Refusal: stdout JSON `{"decision": "deny", "reason": "..."}`. The page documents `deny` ("hard blocks execution immediately") and its own example uses `ask`. It documents no exit codes and nothing for a crash, a timeout or invalid output, so the adapter uses the JSON route with exit code 0 and nothing else.
- Verbatim from the page: the `run_command` message (`CommandLine`, `WaitMsBeforeAsync`).
- Assembled: the two file messages. The page's tool list gives `write_file` the arguments `Path`, `Content`, and `edit_file` the arguments `Path`, `Target`, `Replacement`, in that capitalisation, but prints no message for them.
- Unclear: headless mode. The page says a tool action that needs approval it cannot get is soft-denied, the run continues and exits 0; it says nothing about a hook's `deny`. The research lead said headless runs exit 0 after a refusal; the page does not state that for hooks.
