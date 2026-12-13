# Stack map

Written by `/phaseproof:stack` from `.phaseproof/stack.json` and the code. Every row ends with a `file:line` that exists. Anything the code did not confirm is under "Not sure about".

## Databases

| Name | What the code uses it for | Where |
|---|---|---|
| <name> | <tables or collections it reads and writes> | `file:line` |

## Caches

| Name | What the code uses it for | Where |
|---|---|---|
| <name> | <keys it stores, and for how long> | `file:line` |

## Queues and topics

| Name | What the code uses it for | Where |
|---|---|---|
| <name> | <topics or queues it publishes to or reads from> | `file:line` |

## Realtime

| Name | What the code uses it for | Where |
|---|---|---|
| <name> | <channels or events> | `file:line` |

## Own services

| Name | What the code uses it for | Where |
|---|---|---|
| <name> | <which of its endpoints this project calls> | `file:line` |

## Outside APIs and their contracts

### <api name>

**Contract:** <a spec file in the repo (path) | the SDK's types (package) | worked out from the calls>

| Method | Path | Sends | Reads | Where |
|---|---|---|---|---|
| <GET> | <path> | <fields> | <fields> | `file:line` |

## Installed, not used

| Package | Would be | Where |
|---|---|---|
| <package> | <kind: name> | `file:line` |

## Not sure about

- <entry or file, and what the explorer could not confirm>
