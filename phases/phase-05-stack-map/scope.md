# Phase 05 - stack map

**Goal:** In a project that already has code, one command tells the owner everything the system talks to (databases, queues, realtime channels, outside APIs), with the file and line that proves each one.

**Done when:** On the three fixture projects in `tests/fixtures/stacks/`, `phaseproof stack` finds each of the 21 planted things, 19 as dependencies and 2 as candidates (an env key name alone never makes a dependency), and lists nothing else as a dependency, lists the one unused package per fixture separately as "installed, not used", and every `file:line` it prints points at a line that exists.

## Who this is for

A developer who joins a project they did not build, or who is about to let an AI agent change one. Today they find out the service also writes to a Kafka topic when the change breaks it. After this phase they read one page first.

## In scope

| Item | Notes |
|---|---|
| `phaseproof stack` | A scanner in the script. It reads files only: no network, no Docker, nothing installed |
| What it reads | Compose files, package manifests (npm, pip and pyproject, Go, Maven and Gradle, Composer, Bundler), the names of keys in env files, OpenAPI and AsyncAPI specs, Kubernetes and Helm manifests |
| Use in the code | For each client package it finds, the scanner looks for the first line in the source that imports it. A package with no import line is "installed, not used" |
| What it reports | One entry per thing the system depends on: its kind (database, cache, queue, realtime, outside API, own service), its name, and the evidence as `file:line` |
| `.phaseproof/stack.json` | The scanner's result, so later phases can read it without scanning again |
| `/phaseproof:stack` skill | Runs the scanner, then sends the explorer agent to confirm each entry in the code: where the client is created, which topics, queues or tables it uses, which endpoints of each outside API are called |
| What it writes | `.phaseproof/stack.json` and `docs/stack.md`. README "What it writes" and PRIVACY.md gain a line for each in this release |
| `docs/stack.md` | The page a person reads. One short table per kind, then "Not sure about" for anything the explorer could not confirm |
| Contracts | For each outside API: where its contract comes from (a spec file in the repo, the SDK's types, or "worked out from the calls"), and the exact calls the code makes |
| Kickoff | When kickoff adopts an existing project, it runs the stack skill before the first phase is planned |

## Runtime sections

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

A dependency-looking line anywhere else gets no entry, and a line the reader cannot parse inside one of these sections gets a "could not read" note.

## Out of scope

- Writing mocks or starting containers. Phase 07 does that from this map.
- Reading the values in env files. The scanner reads key names only, and a test proves a planted secret never reaches its output.
- Languages outside the six manifest types above. They are reported as "manifest not recognised", not guessed.
- Running the project's code to discover dependencies at runtime.

**Removes tests:** none

**Locked tests:** tests/stack.test.mjs

**Gate runs:** node --test tests/stack.test.mjs

**Budget:** 3,100 lines, 40 files (code, tests and fixture files together, as phaseproof counts them; the three fixture projects are many small files; raised from 2,200 after eight code reviews, the hostile-input performance test and the hand-written scanners that replaced backtracking regexes, whose findings each became a test, and the runtime-sections table)

## Decisions

- The scanner only proposes. It can tell that a package is imported; it cannot tell what the code does with it. An entry counts as confirmed when the explorer finds the code that uses it, and anything the explorer cannot confirm goes under "Not sure about", because a wrong map is worse than a short one.
- Evidence is always a line in the repo. No entry is added from what a model remembers about a framework.
- `stack.json` holds names and file positions only, so it is safe to commit.
- The six manifest types cover the stacks the owner works in daily (Node, Python, Go, Java, PHP, Ruby). More are added when someone asks with a real repo.
