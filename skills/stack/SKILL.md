---
name: stack
description: Map everything this project talks to - databases, caches, queues, realtime channels, outside APIs, its own services - with the file and line that proves each one, and write docs/stack.md. Use when joining a project you did not build, before changing one with an AI agent, or when kickoff adopts existing code.
---

Map the stack of the project in the current directory. This skill never writes application code. It writes `docs/stack.md` and nothing else; `.phaseproof/stack.json` is written by the script.

Never open an env file, in any step, yourself or through an agent: that is any file named `.env`, `.env.*` or `*.env`, and any other file that holds secrets. The scanner has already read their key names, and every env line in `stack.json` is checked by key name only.

1. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs" stack`. It reads files only: compose files, package manifests, the names of keys in env files, OpenAPI and AsyncAPI files, Kubernetes and Helm files. Show its output. If it refuses, say why and stop. Lines that say "could not read" or "manifest not recognised" go into "Not sure about" later.
2. Read `.phaseproof/stack.json`. Every entry has a kind, a name, a folder and evidence as `file:line`. The scanner only proposes: a package name or an env key is not proof that the code uses the thing.
3. Send `phaseproof:explorer` one kind at a time (databases, then caches, queues, realtime, own services, outside APIs), each time with the entries of that kind and their evidence. Tell it never to open an env file or any other file that holds secrets, and to answer from the code, with `file:line` for every claim. Ask for:
   - where the client is created
   - which tables, collections, keys, topics, queues or channels the code uses
   - for each outside API: every call the code makes, as method, path, the fields it sends and the fields it reads, each with `file:line`
   - for anything it cannot find in the code: say so, never guess
4. Write `docs/stack.md` from `${CLAUDE_PLUGIN_ROOT}/templates/stack.md`, keeping its headings. Only entries the explorer confirmed go into the kind tables. Anything it could not confirm, every "could not read" line and every spec the scanner matched to nothing and every item in `candidates` (a guess from an env key name alone) goes under "Not sure about". Copy "Installed, not used" from the `unused` list in `stack.json`. For each outside API, "Contract" is the `contract` the scanner found: a spec file in the repo, the SDK's types (name the package), or "worked out from the calls", followed by the calls the explorer listed.
5. Check that every `file:line` you wrote in a source file, compose file, manifest or spec points at a line that exists, by reading source files only. Env evidence is not opened: it is kept by key name from `stack.json`. Remove a row you cannot check rather than keep it.
6. Tell the owner in three lines: how many things the project talks to, what is under "Not sure about", and that `phaseproof doctor` will say when `stack.json` is older than a compose file or manifest, which is when to run this again.

A wrong map is worse than a short one: if the code does not show it, it is not in the tables.
