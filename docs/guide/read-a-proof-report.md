---
title: Read a proof report
description: "What a tester looks at to trust a change without reading code, with two sample reports."
order: 6
---

# Read a proof report

You were handed a report and want to know whether to trust the change, without reading code.

Two real reports to open: [a chat page](../sample-proof/chat/index.html), with screenshots and video, and [an orders service](../sample-proof/orders/index.html), with 13 cases. GitHub shows those two files as source. There, download [chat.zip](../sample-proof/chat.zip) or [orders.zip](../sample-proof/orders.zip), unzip it and open `index.html`.

> The commands on this page use the short name `phaseproof`. With only the plugin installed, ask Claude to run them, or see [how to get the short name](../reference/commands.md).

## Make one

```
phaseproof proof
```

It runs every scenario the way `sim compare` does (old code twice, new code once) and writes `.phaseproof/proof/phase-01/index.html` with its pictures and videos beside it. Open the file in a browser. It works with the network off and loads nothing from the internet.

- `--zip` also writes `proof-phase-01.zip`, to send as one file.
- `--single-file` puts pictures and videos inside one HTML file when they total under 25 MB.
- `--out <folder>` writes a copy into a new or empty folder, or over an earlier report. A folder inside the project must be ignored by git, or the report would count as changed code.
- `--no-run` builds the page again from the last run, starts nothing and never writes a proof record.

## Read it from the top

The verdict comes first. This is the top of a real report for the chat example:

```
phaseproof report · phase 01
Chat: Send button under the text box
The Send button sits under the text box, so both fit a narrow screen.
PASSED 2 of 2 test cases passed.

Date         2026-12-22 12:29 UTC
Commit       ec7c23f6e50f
Test cases   2 passed, 0 failed
Sealed from the internet   Yes, checked at the start and the end
```

A failed one says why straight away. From a report on the orders example:

```
FAILED 12 of 13 test cases passed.
broker-restart did not pass: before run: step 1 failed (status)
```

That "before run" means the old code failed, so look at the case before you blame the change. See [simulate a system](simulate-a-system.md#5-compare-before-and-after) for a failure that is not the app's fault.

Check three things before anything else: the verdict, that it says sealed, and the commit, which should be the one you are being asked to accept. A report that ran only some scenarios says NOT COMPLETE, never PASSED, and names the rest.

## Then each case

Each case has the steps in plain words, what was expected, what happened, values before and after, screens and video where there are any, and a way to check it by hand:

```
Case 1 · 6 ms
A message sent over the WebSocket comes back to the room          Passed
The chat is a relay: a message that is sent must reach everyone who is connected,
the sender included.

Steps      Connect through the door, send a message, and wait for the relay to send it back.
Expected   A message back where type is "message", message.text is "hello from the realtime step", ...
Happened   It arrived (message 2 on the connection).

Value          Before                         After                          Result
relayed.name   realtime                       realtime                       Same
relayed.text   hello from the realtime step   hello from the realtime step   Same

Check it yourself
  Open the chat page.
  Type "hello from the realtime step" and press Send.
  The message appears in the list with the sender's name.
  [ ] I checked this and it behaved as described
```

A case that changed on purpose says "It changed, as the plan for this phase says it should." A change the plan does not list fails the report.

Tick the box for each case you check by hand. Ticks and notes stay in your browser and can be exported as a small file.

## Secrets

Secrets are replaced before the page is written, but only the ones it can recognise. Hidden, from 6 characters up: env-file values, passwords in `scheme://user:password@host` addresses, `${NAME:-default}` defaults, `name=value` parts whose name sounds secret (`?password=`, `;Password=`), header values such as `Authorization` and `Cookie`, and the texts under `redact` in `sim/sim.json`, also when written as JSON, in a URL or in base64. From env files, lines of a key and pieces that mix letters and digits are hidden from 8 characters up. An ordinary setting such as `QUEUE=payments` is hidden too; only a short list of common words such as `production`, and service names, stay.

Missed: a value nothing names or names unusually (unless it has 8 or more characters mixing letters and digits), a word inside a longer value, words after a value on the same line, `user:password` without `://`, a value under 6 characters, anything in a comment, and, when every line of a multi-line value ends in a backslash, a short last line. Shell code is not run; a value it cannot work out is named, by file and variable, so you can add it to `redact`. The page says how many replacements were made and what was skipped over a limit (2,000 values, 200 env files of 256 KB each). An invalid `sim.json` writes no page.

It cannot see inside a screenshot or a video. Look at them before you send the report on.

phaseproof never uploads it. Sharing it shares whatever your app showed on screen and answered.

## When the gate asks for it

A phase that says `**Proof:** required` cannot pass its gate without a proof record that passed, was sealed, was made from the code as it is now, with the signed `sim/`, under the current approval. The refusal says which is missing, and `status` shows a proof line. The gate looks again after its checks, so a check or build that rewrites code is refused: git has to ignore what it writes (and not track it), or the check has to stop writing it. Without that line in the scope, the gate is unchanged.

## What a proof record cannot rule out

- It trusts the `docker` program and daemon on the machine, so a replaced one can fake a run.
- The seal is checked when a run starts and ends, not in between.
- The record is a file the script wrote into a folder the agent's file tools cannot write. A shell command that hides the folder's name can, as with every record here.
- The scenarios prove only what they check.
