# Phase 05 tasks

## 1 · Fixture projects

- [x] `tests/fixtures/stacks/node-orders` (6 entries): Express service with MongoDB, Kafka, Redis, Elasticsearch, one own service (warehouse) and one outside payments API that has an OpenAPI file in the repo
- [x] `tests/fixtures/stacks/py-billing` (8 entries): FastAPI service with Postgres, Redis, RabbitMQ and its two channels described by an AsyncAPI file, one own service (ledger), one outside API called with plain HTTP and no spec, and the OpenAI SDK
- [x] `tests/fixtures/stacks/next-chat` (7 entries): Next.js app with a WebSocket server, one own backend service, Postgres, Redis, NATS and two outside APIs (Giphy by plain fetch, SendGrid by its SDK), deployed by a Kubernetes manifest and a Helm values file instead of compose
- [x] Each fixture has an `expected.json` listing what is planted (6 + 8 + 7 = 21 entries across the three) and one decoy: a package that is installed but never used
- [x] Each fixture stores an env file as `env.fixture` with fake secret values that must never appear in any output (a `.env*` name is blocked by the owner's deny rule; the test copies each fixture to a temp folder and writes the real `.env`, `.env.production` or `.env.local` there)

**Check:** `ls tests/fixtures/stacks/*/expected.json` prints three paths, and the entries in them add up to 21.

## 2 · The scanner

- [ ] `scripts/lib/stack.mjs`: one small reader per file type, each returning entries with kind, name and `file:line`
- [ ] Compose reader: services, images, ports, `depends_on`, and which service is built from the repo
- [ ] Manifest readers: map known client packages to a kind (for example a Kafka client means "queue: kafka"). The table of known packages lives in one data file so it is easy to extend
- [ ] Env reader: key names only. Names that look like connection settings (`*_URL`, `*_HOST`, `*_BROKERS`, `*_API_KEY`) become entries
- [ ] Spec reader: OpenAPI and AsyncAPI files give the API or channel name and the list of operations
- [ ] Import finder: for each client package, the first source line that imports or requires it, per language, skipping tests and vendored folders
- [ ] Merge entries that describe the same thing (a compose service and its client package) into one entry with both pieces of evidence
- [ ] `phaseproof stack` prints the table, writes `.phaseproof/stack.json`, and exits non-zero only when the project folder cannot be read
- [ ] Files over 1 MB and folders such as `node_modules`, `vendor`, `.git` and build output are skipped

**Check:** `node --test tests/stack.test.mjs` passes: 21 of 21 planted entries found, each fixture's decoy is listed as "installed, not used" and not as a dependency, zero entries outside `expected.json`, every `file:line` exists, and the fake secret value appears nowhere in stdout or `stack.json`.

## 3 · The skill and the page

- [ ] `skills/stack/SKILL.md`: run the scanner, send the explorer agent one entry group at a time, write `docs/stack.md` from `templates/stack.md`
- [ ] `templates/stack.md`: a table per kind with columns for name, what the code uses it for, and where; then "Outside APIs and their contracts"; then "Installed, not used"; then "Not sure about"
- [ ] The explorer brief asks for the calls the code actually makes to each outside API (method, path, the fields it sends and reads), each with `file:line`
- [ ] The skill never writes application code and says so

**Check:** In a copy of `node-orders`, running `/phaseproof:stack` with headless Claude Code produces `docs/stack.md` that names the payments API's two called endpoints with their source lines, and lists the decoy under "Installed, not used".

## 4 · Kickoff and doctor

- [ ] Kickoff's adopt path runs the stack skill after the explorer's first pass
- [ ] `doctor` says when `stack.json` is older than the newest compose file or manifest, so a stale map is visible
- [ ] README "What it writes" and PRIVACY.md "What it stores": add `stack.json` and `docs/stack.md`

**Check:** After editing a fixture's compose file, `phaseproof doctor` prints one warning that names `stack.json` and the changed file.

## Traps in this phase

- Lessons from phases 01 to 04: never use `.pathname` of a URL for a file path (use `fileURLToPath`); normalise `\r\n` before matching any file text, because CI checks files out with CRLF on Windows; timing limits in tests are seconds, not hundreds of milliseconds; count phaseproof's own tests with `node --test tests/*.test.mjs`, because a bare `node --test` also runs the tests in the git-excluded `_launch/` folder.
- A file reader that tries to be clever about a format grew a hole in every review so far. Read the plain, regular subset of each format and report "could not read" on anything else, instead of guessing.

- A package name is weak evidence. `pg` in a manifest does not mean the service talks to Postgres in production; the compose file or an env key name has to agree before the entry is anything more than "installed".
- Monorepos have many manifests. Report the folder with each entry, or two services' dependencies blur into one.
- Env files are where secrets live. Read the part before `=` and stop. The locked test plants a value and fails the phase if it shows up anywhere.
- YAML needs a parser and phaseproof has no dependencies. Compose and Kubernetes files use a small, regular subset: write a reader for that subset, and report "could not read" on anything it does not understand rather than guessing.
