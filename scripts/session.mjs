// Built from src/entries/session.ts by `node tooling/build.ts`. Change the source, not this file.

// src/cli/io/session.ts
import { existsSync as existsSync4, statSync as statSync2 } from "node:fs";
import { join as join8 } from "node:path";

// src/kernel/hashing.ts
import { createHash } from "node:crypto";
var sha256 = (data) => createHash("sha256").update(data).digest("hex");

// src/kernel/json.ts
var parseJson = (text) => JSON.parse(text);
var isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
var canonicalJson = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (!isRecord(value)) return JSON.stringify(value);
  const pairs = Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`);
  return `{${pairs.join(",")}}`;
};
var isOneOf = (values, value) => values.some((known) => known === value);

// src/kernel/markdown.ts
var stripComments = (text) => text.replace(/<!--[\s\S]*?(-->|$)/g, "");
var strip = (text, reach) => {
  if (reach === 0) return stripComments(text);
  const half = strip(text, reach - 1);
  return half === text ? half : strip(half, reach - 1);
};
var stripUntilStable = (text, reach) => {
  const next = strip(text, reach);
  return next === text ? text : stripUntilStable(next, reach + 1);
};
var visibleText = (markdown) => stripUntilStable(markdown.replace(/\r/g, "").replace(/```[\s\S]*?(```|$)/g, ""), 0);

// src/kernel/paths.ts
import { isAbsolute, parse, sep } from "node:path";

// src/kernel/results.ts
var attempt = (run2) => {
  try {
    return { ok: true, value: run2() };
  } catch (error) {
    return { ok: false, error };
  }
};
var readOrDefault = (read, fallback) => {
  const result = attempt(read);
  return result.ok ? result.value : fallback;
};

// src/kernel/paths.ts
var isBelow = (relativePath) => Boolean(relativePath) && !relativePath.startsWith("..") && !isAbsolute(relativePath);
var SEPARATORS = new RegExp(sep === "/" ? "/" : "\\\\", "g");
var foldersAbove = (full) => {
  const { root } = parse(full);
  if (full === root) return [];
  const cuts = [...full.slice(root.length).matchAll(SEPARATORS)];
  return [root, ...cuts.map(({ index }) => full.slice(0, root.length + index))];
};
var ENDS = [
  "ENOENT",
  "ENOTDIR",
  "ELOOP",
  "ENAMETOOLONG",
  "ERR_INVALID_ARG_VALUE"
];
var endsTheWalk = (error) => error instanceof Error && "code" in error && ENDS.includes(String(error.code));
var deepestResolved = (folders, realOf2) => {
  const found = [];
  for (const folder of folders) {
    const result = attempt(() => realOf2(folder));
    if (result.ok) found.push({ folder, real: result.value });
    else if (endsTheWalk(result.error)) break;
  }
  return found.at(-1) ?? null;
};
var toForwardSlashes = (path) => path.split(sep).join("/");

// src/kernel/stored.ts
var isMissing = (value) => value === null || value === void 0;
var field = (value, key) => {
  if (isMissing(value)) return void 0;
  const held = Object(value);
  return held[key];
};
var needed = (value, key) => {
  if (isMissing(value)) {
    throw new TypeError(`Cannot read properties of ${value} (reading '${key}')`);
  }
  return field(value, key);
};

// src/kernel/text.ts
var toLf = (text) => text.replace(/\r\n/g, "\n");

// src/kernel/io/files.ts
import { lstatSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
var readText = (file) => readOrDefault(() => readFileSync(file, "utf8"), null);
var readJson = (file, fallback) => readOrDefault(() => parseJson(readFileSync(file, "utf8")), fallback);
var isDirectory = (path) => readOrDefault(() => statSync(path).isDirectory(), false);

// src/kernel/io/links.ts
import { lstatSync as lstatSync2, readdirSync, readlinkSync, realpathSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
var onDisk = (path) => {
  const full = resolve(path);
  const real = readOrDefault(() => realpathSync.native(full), null);
  if (real !== null) return join(real);
  const deepest = deepestResolved(foldersAbove(full), (folder) => realpathSync.native(folder));
  return deepest ? join(deepest.real, full.slice(deepest.folder.length)) : full;
};
var toProjectPath = (root, file) => {
  const written = relative(resolve(root), resolve(root, file));
  const found = isBelow(written) ? written : relative(onDisk(root), onDisk(resolve(root, file)));
  return isBelow(found) ? toForwardSlashes(found) : null;
};

// src/kernel/io/stdin.ts
var readAll = async (stream) => {
  stream.setEncoding("utf8");
  const chunks = [];
  for await (const chunk of stream) chunks.push(String(chunk));
  return chunks.join("");
};

// src/phase/files.ts
import { join as join2 } from "node:path";

// src/phase/names.ts
var DIR = ".phaseproof";
var SIM_DIR = "sim";
var CONFIG_KEYS = Object.freeze({
  checks: "checks",
  docPaths: "docPaths",
  roles: "roles",
  providers: "providers"
});
var SCOPE_LINES = Object.freeze({
  goal: "Goal",
  doneWhen: "Done when",
  lockedTests: "Locked tests",
  removesTests: "Removes tests",
  gateRuns: "Gate runs",
  budget: "Budget",
  proof: "Proof",
  changesBehaviour: "Changes behaviour"
});
var SCOPE_FILES = ["scope.md", "tasks.md", "screens.md"];

// src/phase/files.ts
var ppPath = (root, ...parts) => join2(root, DIR, ...parts);
var approvalFile = (root, phase) => ppPath(root, "approvals", `phase-${phase}.json`);
var gateFile = (root, phase) => ppPath(root, "gates", `phase-${phase}.json`);
var reviewFile = (root, phase, kind) => ppPath(root, "reviews", `phase-${phase}-${kind}.md`);
var runFile = (root, phase) => ppPath(root, "runs", `phase-${phase}-checks.json`);
var blockFile = (root, phase) => ppPath(root, "blocks", `phase-${phase}.json`);

// src/phase/hashes.ts
var unticked = (text) => toLf(text).replace(/^([ \t]*(?:[-*+]|\d+[.)])[ \t]+)\[[xX]\]/gm, "$1[ ]");
var hashOf = (signed, normalize) => {
  const parts = [
    ...signed.docs.map(({ name, text }) => `${name}
${normalize(name, text)}`),
    ...signed.locked.map(({ path, digest }) => `locked ${path}
${digest}`),
    ...signed.sim ? [`sim
${JSON.stringify(Object.entries(signed.sim))}`] : []
  ];
  return sha256(parts.join("\n---\n"));
};
var scopeHashesOf = (signed) => ({
  folded: hashOf(signed, (name, text) => name === "tasks.md" ? unticked(text) : toLf(text)),
  raw: hashOf(signed, (_name, text) => text)
});

// src/phase/parsers.ts
var DEFAULT_CONFIG = {
  checks: [],
  docPaths: ["docs/", "phases/", "design/"]
};
var isTexts = (value) => Array.isArray(value) && value.every((item) => typeof item === "string");
var parseConfig = (raw2) => {
  const config = { ...DEFAULT_CONFIG, ...isRecord(raw2) ? raw2 : {} };
  return {
    ...config,
    checks: isTexts(config.checks) ? config.checks : [],
    docPaths: isTexts(config.docPaths) ? config.docPaths : DEFAULT_CONFIG.docPaths
  };
};
var phaseOfState = (raw2) => {
  const phase = isRecord(raw2) ? raw2["phase"] : null;
  return typeof phase === "string" && /^\d{1,3}$/.test(phase) ? phase : null;
};
var parseApproval = (raw2) => isRecord(raw2) ? raw2 : null;
var asKeyed = (value) => value && typeof value === "object" ? Object.fromEntries(Object.entries(value)) : null;
var lockedOf = (approval) => asKeyed(approval?.locked);
var signedSimOf = (approval) => {
  const proof = asKeyed(approval?.proof);
  return asKeyed(proof?.["files"]);
};

// src/phase/scope.ts
var BULLET = /^\s*(?:[-*+]|\d+[.)])\s+/;
var heading = (name) => `^\\*\\*${name}:\\*\\*[ \\t]*(.*)$`;
var bulletsIn = (region) => {
  const first = region.findIndex((line) => line.trim());
  if (first === -1) return [];
  const list = region.slice(first);
  const end = list.findIndex((line) => !BULLET.test(line));
  return list.slice(0, end === -1 ? list.length : end).map((line) => line.replace(BULLET, ""));
};
var entries = (text, name) => {
  const lines = visibleText(text ?? "").split("\n");
  const head = new RegExp(heading(name));
  const found = lines.flatMap((line, at) => {
    const match = head.exec(line);
    return match ? [{ at, value: match[1] ?? "" }] : [];
  });
  return found.map(({ at, value }, index) => ({
    value,
    bullets: () => bulletsIn(lines.slice(at + 1, found[index + 1]?.at))
  }));
};
var cleanPath = (value) => value.trim().replace(/^`|`$/g, "").replace(/\s+\(.*\)$/, "").replace(/^`|`$/g, "").replace(/^\.\//, "").trim();
var isSomething = (value) => Boolean(value) && value.toLowerCase() !== "none";
var scopeList = (text, name) => entries(text, name).flatMap(({ value, bullets }) => [...value.split(","), ...value.trim() ? [] : bullets()]).map(cleanPath).filter(isSomething);
var scopeField = (text, name) => {
  const match = new RegExp(heading(name), "m").exec(visibleText(text ?? ""));
  return match ? (match[1] ?? "").trim() : null;
};

// src/phase/providers/describe.ts
var settingsHash = (settings) => {
  const written = canonicalJson(settings);
  if (written === void 0) throw new TypeError("these are not the settings of a provider");
  return sha256(written);
};

// src/phase/providers/settings.ts
var HTTP_TIMEOUT_MS = 3e5;
var COMMAND_TIMEOUT_MS = 9e5;
var DEFAULT_MAX_CHARS = 4e5;
var http = (baseUrl, keyEnv, maxChars) => ({
  kind: "http",
  baseUrl,
  keyEnv,
  maxChars,
  timeoutMs: HTTP_TIMEOUT_MS
});
var command = (args) => ({
  kind: "command",
  command: args,
  input: "stdin",
  maxChars: 6e5,
  timeoutMs: COMMAND_TIMEOUT_MS
});
var BUILTIN = {
  codex: command([
    "codex",
    "exec",
    "--sandbox",
    "read-only",
    "--skip-git-repo-check",
    "--ephemeral",
    "-m",
    "{model}",
    "-o",
    "{out}",
    "-"
  ]),
  ollama: http("http://localhost:11434/v1", null, 16e3),
  lmstudio: http("http://localhost:1234/v1", null, 16e3),
  openai: http("https://api.openai.com/v1", "OPENAI_API_KEY", 4e5),
  deepseek: http("https://api.deepseek.com", "DEEPSEEK_API_KEY", 2e5),
  gemini: http(
    "https://generativelanguage.googleapis.com/v1beta/openai",
    "GEMINI_API_KEY",
    1e6
  ),
  openrouter: http("https://openrouter.ai/api/v1", "OPENROUTER_API_KEY", 3e5),
  groq: http("https://api.groq.com/openai/v1", "GROQ_API_KEY", 6e4),
  claude: command([
    "claude",
    "-p",
    "--model",
    "{model}",
    "--permission-mode",
    "plan",
    "--no-session-persistence"
  ])
};
var PROVIDER_FIELDS = {
  http: ["kind", "baseUrl", "keyEnv", "headers", "maxChars", "timeoutMs"],
  command: ["kind", "command", "input", "maxChars", "timeoutMs"]
};
var withLimits = (settings) => ({
  maxChars: DEFAULT_MAX_CHARS,
  timeoutMs: settings.kind === "command" ? COMMAND_TIMEOUT_MS : HTTP_TIMEOUT_MS,
  ...settings
});

// src/phase/providers/validate.ts
var NAME = /^[a-z][a-z0-9-]{0,30}$/;
var ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
var isWholeAboveZero = (value) => typeof value === "number" && Number.isInteger(value) && value > 0;
var limitFindings = (entry) => [
  ["maxChars", "must be a whole number above 0 (characters)"],
  ["timeoutMs", "must be a whole number above 0 (milliseconds)"]
].filter(([field2]) => entry[field2] !== void 0 && !isWholeAboveZero(entry[field2]));
var addressFinding = (baseUrl) => {
  const url = readOrDefault(() => new URL(String(baseUrl)), null);
  if (!url || !["http:", "https:"].includes(url.protocol)) {
    return [["baseUrl", `${JSON.stringify(baseUrl)} is not an http or https address`]];
  }
  if (!url.username && !url.password) return [];
  const message = "must not contain a user name or password; keys come from the environment variable named in keyEnv";
  return [["baseUrl", message]];
};
var keyFinding = (keyEnv) => {
  if (keyEnv === void 0) {
    const message = "is missing. Name the environment variable that holds the key, or write null when the server needs none";
    return [["keyEnv", message]];
  }
  if (keyEnv === null || typeof keyEnv === "string" && ENV_NAME.test(keyEnv)) return [];
  return [["keyEnv", "must be the name of an environment variable (not the key itself), or null"]];
};
var headerFinding = (headers) => {
  const isTextObject = isRecord(headers) && Object.values(headers).every((value) => typeof value === "string");
  return headers === void 0 || isTextObject ? [] : [["headers", "must be an object of text values"]];
};
var argumentsFinding = (command2) => {
  const isList = Array.isArray(command2) && command2.length > 0 && command2.every((argument) => typeof argument === "string" && argument);
  const message = 'must be a list of arguments, the program first, like ["codex", "exec", "{prompt}"]';
  return isList ? [] : [["command", message]];
};
var commandFindings = ({ command: command2, input }) => {
  const isKnownInput = input === void 0 || input === "stdin" || input === "arg";
  const lacksPrompt = input === "arg" && Array.isArray(command2) && !command2.includes("{prompt}");
  const findings = [...argumentsFinding(command2)];
  if (!isKnownInput) findings.push(["input", 'must be "stdin" or "arg"']);
  if (lacksPrompt) findings.push(["command", 'needs a {prompt} argument when input is "arg"']);
  return findings;
};
var kindFindings = (entry) => {
  if (entry["kind"] !== "http") return commandFindings(entry);
  return [
    ...addressFinding(entry["baseUrl"]),
    ...keyFinding(entry["keyEnv"]),
    ...headerFinding(entry["headers"])
  ];
};
var fieldFindings = (entry) => {
  const fields = PROVIDER_FIELDS[String(entry["kind"])];
  if (!fields) {
    const kind = JSON.stringify(entry["kind"]);
    return [["kind", `${kind} is not a kind. Use "http" or "command"`]];
  }
  const unknown = Object.keys(entry).filter((field2) => !fields.includes(field2)).map((field2) => {
    const known = fields.join(", ");
    return [field2, `is not a setting of a ${entry["kind"]} provider. Use ${known}`];
  });
  return [...unknown, ...limitFindings(entry), ...kindFindings(entry)];
};
var providerProblems = (name, entry) => {
  const unusable = NAME.test(name) ? [] : [
    {
      key: `providers.${name}`,
      message: "is not a usable name (lowercase letters, digits and -)"
    }
  ];
  const fields = fieldFindings(entry).map(([field2, message]) => ({
    key: `providers.${name}.${field2}`,
    message
  }));
  return [...unusable, ...fields];
};
var isSettings = (entry, name) => providerProblems(name, entry).length === 0;

// src/phase/providers/resolve.ts
var merged = (name, entry) => {
  const base = BUILTIN[name];
  if (entry === void 0) return { ...base };
  const isSameKind = entry["kind"] === void 0 || entry["kind"] === base?.kind;
  return isSameKind ? { ...base, ...entry } : { ...entry };
};
var refused = (problems) => ({ state: "refused", problems });
var resolveOne = (name, entry) => {
  if (entry !== void 0 && !isRecord(entry)) {
    return refused([{ key: `providers.${name}`, message: "must be an object" }]);
  }
  const settings = merged(name, entry);
  return isSettings(settings, name) ? { state: "sound", provider: withLimits(settings) } : refused(providerProblems(name, settings));
};
var resolveProviders = (raw2) => {
  const given = isRecord(raw2) ? raw2 : {};
  const notObject = raw2 !== void 0 && !isRecord(raw2) ? [{ key: "providers", message: "must be an object with one entry per provider" }] : [];
  const names = [.../* @__PURE__ */ new Set([...Object.keys(BUILTIN), ...Object.keys(given)])];
  const resolved = names.map((name) => [name, resolveOne(name, given[name])]);
  return {
    providers: Object.fromEntries(
      resolved.flatMap(([name, one]) => one.state === "sound" ? [[name, one.provider]] : [])
    ),
    problems: [
      ...notObject,
      ...resolved.flatMap(([, one]) => one.state === "refused" ? one.problems : [])
    ]
  };
};

// src/phase/roles/table.ts
var ROLES = [
  "researcher",
  "explorer",
  "builder",
  "doc-reviewer",
  "design-reviewer",
  "code-reviewer",
  "ship-verifier"
];
var MODELS = ["haiku", "sonnet", "opus", "fable"];
var EFFORTS = ["low", "medium", "high", "xhigh", "max"];
var ENTRY_KEYS = Object.freeze({
  role: ["model", "effort"],
  first: ["provider", "model"],
  outside: ["provider", "model", "required"]
});
var role = (model, effort) => ({ model, effort });
var DEFAULTS = {
  researcher: role("haiku", "medium"),
  explorer: role("haiku", "medium"),
  builder: role("sonnet", "medium"),
  "doc-reviewer": role("opus", "high"),
  "design-reviewer": role("opus", "high"),
  "code-reviewer": role("opus", "high"),
  "ship-verifier": role("sonnet", "medium")
};
var PRESETS = {
  default: DEFAULTS,
  lean: {
    ...DEFAULTS,
    "doc-reviewer": role("sonnet", "high"),
    "design-reviewer": role("sonnet", "high"),
    "code-reviewer": role("sonnet", "high")
  },
  max: {
    ...DEFAULTS,
    builder: role("opus", "high"),
    "doc-reviewer": role("fable", "high"),
    "design-reviewer": role("fable", "high"),
    "code-reviewer": role("fable", "high"),
    "ship-verifier": role("opus", "medium")
  }
};

// src/phase/roles/outside.ts
var OUTSIDE_MODEL = /^[\w.:/@+-]{1,100}$/;
var isRefused = (key, refused2) => refused2.some((other) => other.startsWith(`${key}.`));
var providerProblem = (key, provider, known) => {
  const at = `${key}.provider`;
  if (typeof provider !== "string" || !provider) {
    return [{ key: at, message: "must name a provider" }];
  }
  if (!known || known.includes(provider)) return [];
  const message = `${JSON.stringify(provider)} is not a provider. Known: ${known.join(", ")}`;
  return [{ key: at, message }];
};
var unknownFields = (key, entry, allowed) => Object.keys(entry).filter((field2) => !allowed.fields.includes(field2)).map((field2) => ({ key: `${key}.${field2}`, message: allowed.message }));
var entryProblems = (key, entry, known) => {
  const { provider, model, required } = entry;
  const message = 'is not a setting of an outside reviewer. Use "provider", "model" and "required"';
  const problems = [
    ...unknownFields(key, entry, { fields: ENTRY_KEYS.outside, message }),
    ...providerProblem(key, provider, known)
  ];
  if (typeof model !== "string" || !OUTSIDE_MODEL.test(model)) {
    const wanted = "must be the provider's model name, written in the role (letters, digits and . : / @ + - only)";
    problems.push({ key: `${key}.model`, message: wanted });
  }
  if (required !== void 0 && typeof required !== "boolean") {
    problems.push({ key: `${key}.required`, message: "must be true or false" });
  }
  return problems;
};
var oneOutside = (slot, extra, isRepeat) => {
  if (!isRecord(extra)) {
    const message = 'must be an object like {"provider": "ollama", "model": "llama3.1:8b", "required": true}';
    return { problems: [{ key: slot.key, message }], outside: [] };
  }
  const { provider, model, required } = extra;
  const problems = [...entryProblems(slot.key, extra, slot.context.known)];
  if (typeof provider !== "string") return { problems, outside: [] };
  if (isRepeat) {
    const message = `${provider} is listed twice for ${slot.role}`;
    problems.push({ key: `${slot.key}.provider`, message });
  }
  const keys = [...slot.context.refused, ...problems.map(({ key }) => key)];
  if (typeof model !== "string" || isRefused(slot.key, keys)) return { problems, outside: [] };
  const found = { role: slot.role, provider, model, required: required === true };
  return { problems, outside: [found] };
};
var outsideOf = (role2, extras, context2) => {
  const seen = /* @__PURE__ */ new Set();
  const results = [];
  for (const [at, extra] of extras.entries()) {
    const provider = isRecord(extra) ? extra["provider"] : void 0;
    const slot = { role: role2, key: `roles.${role2}.${at + 1}`, context: context2 };
    results.push(oneOutside(slot, extra, typeof provider === "string" && seen.has(provider)));
    if (typeof provider === "string") seen.add(provider);
  }
  return {
    problems: results.flatMap((result) => result.problems),
    outside: results.flatMap((result) => result.outside)
  };
};

// src/phase/roles/resolve.ts
var LISTS = ["doc-reviewer", "code-reviewer"];
var firstReviewer = (row, entry, at) => {
  if (!LISTS.includes(row.role)) {
    const message2 = "is only for doc-reviewer and code-reviewer";
    return { row, problems: [{ key: `${at.prefix}.provider`, message: message2 }] };
  }
  const message = 'is not a setting of a first reviewer that names a provider. Use "provider" and "model"';
  const { provider, model } = entry;
  const problems = [
    ...unknownFields(at.prefix, entry, { fields: ENTRY_KEYS.first, message }),
    ...providerProblem(at.prefix, provider, at.context.known)
  ];
  if (typeof model !== "string" || !OUTSIDE_MODEL.test(model)) {
    const wanted = "must be the provider's model name (letters, digits and . : / @ + - only)";
    return { row, problems: [...problems, { key: `${at.prefix}.model`, message: wanted }] };
  }
  const isSound = problems.length === 0 && !isRefused(at.prefix, at.context.refused);
  if (!isSound || typeof provider !== "string") return { row, problems };
  return { row: { ...row, first: { provider, model }, source: "config" }, problems };
};
var chosenModel = (row, model, prefix) => {
  if (model === void 0) return { row, problems: [] };
  if (typeof model === "string" && isOneOf(MODELS, model)) {
    return { row: { ...row, model, source: "config" }, problems: [] };
  }
  const message = `${JSON.stringify(model)} is not a model. Use one of ${MODELS.join(", ")} (aliases only, not full model IDs)`;
  return { row, problems: [{ key: `${prefix}.model`, message }] };
};
var chosenEffort = (row, effort, prefix) => {
  if (effort === void 0) return { row, problems: [] };
  if (typeof effort === "string" && isOneOf(EFFORTS, effort)) {
    return { row: { ...row, effort, source: "config" }, problems: [] };
  }
  const known = EFFORTS.join(", ");
  const message = `${JSON.stringify(effort)} is not an effort level. Use one of ${known}`;
  return { row, problems: [{ key: `${prefix}.effort`, message }] };
};
var tierChoice = (row, entry, prefix) => {
  const message = 'is not a setting. Use "model" and "effort"';
  const fields = unknownFields(prefix, entry, { fields: ENTRY_KEYS.role, message });
  const model = chosenModel(row, entry["model"], prefix);
  const effort = chosenEffort(model.row, entry["effort"], prefix);
  return { row: effort.row, problems: [...fields, ...model.problems, ...effort.problems] };
};
var headOf = (row, entry, at) => {
  if (!isRecord(entry)) {
    const message = 'must be an object like {"model": "sonnet", "effort": "high"}';
    return { row, problems: [{ key: at.prefix, message }] };
  }
  return entry["provider"] === void 0 ? tierChoice(row, entry, at.prefix) : firstReviewer(row, entry, at);
};
var listProblem = (name, entries2) => {
  if (!LISTS.includes(name)) {
    return "takes one entry, not a list. Only doc-reviewer and code-reviewer take a list";
  }
  return entries2.length > 0 ? null : "is an empty list. The first entry is the tool's own reviewer";
};
var resolveList = (row, entries2, context2) => {
  const prefix = `roles.${row.role}`;
  const message = listProblem(row.role, entries2);
  if (message) return { row, problems: [{ key: prefix, message }], outside: [] };
  const others = outsideOf(row.role, entries2.slice(1), context2);
  const head = headOf(row, entries2[0], { prefix: `${prefix}.0`, context: context2 });
  return {
    row: head.row,
    problems: [...others.problems, ...head.problems],
    outside: others.outside
  };
};
var resolveRole = (name, entry, context2) => {
  const row = { role: name, ...DEFAULTS[name], source: "default" };
  if (entry === void 0) return { row, problems: [], outside: [] };
  if (Array.isArray(entry)) return resolveList(row, entry, context2);
  return { ...headOf(row, entry, { prefix: `roles.${name}`, context: context2 }), outside: [] };
};
var sectionProblems = (raw2, given) => {
  const notObject = raw2 !== void 0 && !isRecord(raw2) ? [{ key: "roles", message: "must be an object with one entry per role" }] : [];
  const unknown = Object.keys(given).filter((name) => !isOneOf(ROLES, name)).map((name) => ({
    key: `roles.${name}`,
    message: `is not a role. Roles: ${ROLES.join(", ")}`
  }));
  return [...notObject, ...unknown];
};
var resolveRoles = (raw2, known) => {
  const given = isRecord(raw2) ? raw2 : {};
  const ofSection = sectionProblems(raw2, given);
  const context2 = { known, refused: ofSection.map((problem) => problem.key) };
  const roles = ROLES.map((name) => resolveRole(name, given[name], context2));
  return {
    table: roles.map((role2) => role2.row),
    problems: [...ofSection, ...roles.flatMap((role2) => role2.problems)],
    outside: roles.flatMap((role2) => role2.outside)
  };
};

// src/phase/roles/signed.ts
var signedRoles = (table) => table.map(({ role: role2, model, effort, outside, first }) => {
  const others = outside?.length ? [outside.map((o) => [o.provider, o.model, o.required, o.settings])] : [];
  const row = [role2, model, effort, ...others];
  if (!first) return row;
  const reviewer = [first.provider, first.model, first.settings];
  return [...others.length > 0 ? row : [...row, []], reviewer];
});
var BEFORE_SIGNATURE = ["doc-reviewer", "design-reviewer"];

// src/phase/io/locks.ts
import { readFileSync as readFileSync2 } from "node:fs";
import { join as join3 } from "node:path";

// src/phase/io/records.ts
import { existsSync } from "node:fs";
import { resolve as resolve2 } from "node:path";
var loadConfig = (root) => parseConfig(readJson(ppPath(root, "config.json"), {}));
var loadState = (root) => readJson(ppPath(root, "state.json"), null);
var currentPhase = (root) => phaseOfState(loadState(root));
var loadApproval = (root, phase) => parseApproval(readJson(approvalFile(root, phase), null));
var isActive = (root) => root ? existsSync(ppPath(root, "state.json")) : false;
var findRoot = (start) => {
  if (!start) return start;
  const full = resolve2(start);
  return [...foldersAbove(full), full].findLast(isActive) ?? start;
};

// src/phase/io/locks.ts
var lockedDigest = (root, path) => {
  const relativePath = toProjectPath(root, path);
  if (!relativePath) return "outside";
  const read = () => sha256(toLf(readFileSync2(join3(root, relativePath), "utf8")));
  return readOrDefault(read, "missing");
};
var changedLocked = (root, phase) => {
  const locked = lockedOf(loadApproval(root, phase));
  if (!locked) return [];
  return Object.keys(locked).filter((path) => locked[path] !== lockedDigest(root, path)).sort();
};

// src/phase/io/plugin-files.ts
import { existsSync as existsSync2 } from "node:fs";
import { dirname as dirname2, join as join4, sep as sep2 } from "node:path";
import { fileURLToPath } from "node:url";
var PLUGIN_MARK = ".claude-plugin";
var foldersUp = (dir) => {
  const parent = dirname2(dir);
  return parent === dir ? [dir] : [dir, ...foldersUp(parent)];
};
var findPluginRoot = (file) => {
  const up = foldersUp(dirname2(file));
  const marked = up.find((dir) => existsSync2(join4(dir, PLUGIN_MARK)));
  return join4(marked ?? up[1] ?? dirname2(file), sep2);
};
var PLUGIN_ROOT = findPluginRoot(fileURLToPath(import.meta.url));

// src/phase/io/scope.ts
import { readdirSync as readdirSync3 } from "node:fs";
import { join as join6 } from "node:path";

// src/phase/io/sim.ts
import { lstatSync as lstatSync3, readdirSync as readdirSync2, readFileSync as readFileSync3, readlinkSync as readlinkSync2 } from "node:fs";
import { join as join5 } from "node:path";
var MAX_FILES = 1e3;
var MAX_BYTES = 16 * 1024 * 1024;
var FOLDER = null;
var contentDigest = (file, found) => {
  const bytes = readFileSync3(file);
  const content = bytes.includes(0) ? bytes : toLf(bytes.toString("utf8"));
  return `${found.nlink > 1 ? "hardlink:" : ""}${sha256(content)}`;
};
var entryDigest = (file) => {
  const found = lstatSync3(file);
  if (found.isSymbolicLink()) return `link:${sha256(readlinkSync2(file))}`;
  if (found.isDirectory()) return FOLDER;
  if (!found.isFile()) return "not-a-file";
  return found.size > MAX_BYTES ? `too-large:${found.size}` : contentDigest(file, found);
};
var walk = (state, folder) => {
  const names = readOrDefault(() => readdirSync2(join5(state.root, folder)).sort(), []);
  for (const name of names) {
    const path = `${folder}/${name}`;
    state.seen.push(path);
    if (state.seen.length > MAX_FILES) {
      state.digests.set(`${SIM_DIR}/...`, "too-many");
      return;
    }
    const digest = readOrDefault(() => entryDigest(join5(state.root, path)), "unreadable");
    if (digest === FOLDER) walk(state, path);
    else state.digests.set(path, digest);
  }
};
var simDigests = (root) => {
  const state = { root, digests: /* @__PURE__ */ new Map(), seen: [] };
  const isLink2 = readOrDefault(() => lstatSync3(join5(root, SIM_DIR)).isSymbolicLink(), null);
  if (isLink2) state.digests.set(SIM_DIR, "link");
  if (isLink2 === false) walk(state, SIM_DIR);
  return Object.fromEntries(state.digests);
};
var changedSim = (root, phase) => {
  const signed = signedSimOf(loadApproval(root, phase));
  if (!signed) return [];
  const now = simDigests(root);
  return [.../* @__PURE__ */ new Set([...Object.keys(signed), ...Object.keys(now)])].filter((path) => signed[path] !== now[path]).sort();
};

// src/phase/io/scope.ts
var phaseDirs = (root, phase) => {
  const base = join6(root, "phases");
  if (!isDirectory(base)) return [];
  return readdirSync3(base).sort().filter((name) => name === `phase-${phase}` || name.startsWith(`phase-${phase}-`)).map((name) => join6(base, name)).filter(isDirectory);
};
var phaseDir = (root, phase) => phaseDirs(root, phase)[0] ?? null;
var scopeText = (root, phase) => {
  const folder = phaseDir(root, phase);
  return (folder && readText(join6(folder, "scope.md"))) ?? "";
};
var lockedTests = (root, phase) => [...new Set(scopeList(scopeText(root, phase), SCOPE_LINES.lockedTests))].sort();
var proofRequired = (root, phase) => {
  const value = scopeField(scopeText(root, phase), SCOPE_LINES.proof) ?? "";
  return value.toLowerCase() === "required";
};
var signedParts = (root, phase) => {
  const folder = phaseDir(root, phase);
  if (!folder) return null;
  return {
    docs: SCOPE_FILES.map((name) => ({ name, text: readText(join6(folder, name)) ?? "" })),
    locked: lockedTests(root, phase).map((path) => ({ path, digest: lockedDigest(root, path) })),
    sim: proofRequired(root, phase) ? simDigests(root) : null
  };
};
var scopeHashes = (root, phase) => {
  const signed = signedParts(root, phase);
  return signed && scopeHashesOf(signed);
};
var scopeMatches = (root, phase, hash) => {
  const now = scopeHashes(root, phase);
  return hash === now?.folded || hash === now?.raw;
};
var scopeChanged = (root, phase) => {
  const signed = loadApproval(root, phase)?.scopeHash;
  return Boolean(signed) && !scopeMatches(root, phase, signed);
};

// src/phase/io/providers/load.ts
var loadProviders = (root) => {
  const raw2 = readJson(ppPath(root, "config.json"), {});
  return resolveProviders(isRecord(raw2) ? raw2[CONFIG_KEYS.providers] : void 0);
};

// src/phase/roles/assemble.ts
var hashFor = (providers, name) => {
  const provider = providers[name];
  return provider ? settingsHash(provider) : null;
};
var signedIn = (row, providers, all) => {
  const outside = all.filter((other) => other.role === row.role);
  const first = row.first && {
    ...row.first,
    settings: hashFor(providers, row.first.provider)
  };
  return { ...row, ...first ? { first } : {}, ...outside.length ? { outside } : {} };
};
var assembleRoles = (section, loaded) => {
  const { providers } = loaded;
  const raw2 = section.present ? section.raw : void 0;
  const resolved = resolveRoles(raw2, Object.keys(providers));
  const outside = resolved.outside.map((other) => ({
    ...other,
    settings: hashFor(providers, other.provider)
  }));
  const table = resolved.table.map((row) => signedIn(row, providers, outside));
  const usesProviders = outside.length > 0 || table.some((row) => row.first);
  return {
    present: section.present,
    table,
    outside,
    problems: [...resolved.problems, ...usesProviders ? loaded.problems : []]
  };
};

// src/phase/io/roles/load.ts
var readRolesSection = (root) => {
  const raw2 = readJson(ppPath(root, "config.json"), null);
  return isRecord(raw2) && Object.hasOwn(raw2, CONFIG_KEYS.roles) ? { present: true, raw: raw2[CONFIG_KEYS.roles] } : { present: false };
};
var loadRoles = (root) => assembleRoles(readRolesSection(root), loadProviders(root));

// src/phase/io/config-hash.ts
var configHash = (root) => {
  const { checks, docPaths } = loadConfig(root);
  const roles = loadRoles(root);
  const signed = roles.present ? { checks, docPaths, roles: signedRoles(roles.table) } : { checks, docPaths };
  return sha256(JSON.stringify(signed));
};
var configWhat = (root) => loadRoles(root).present ? "checks, doc paths or roles" : "checks or doc paths";
var configChanged = (root, phase) => {
  const signed = loadApproval(root, phase)?.configHash;
  return Boolean(signed) && signed !== configHash(root);
};

// src/phase/roles/applied.ts
var WORKING = ROLES.filter((role2) => !BEFORE_SIGNATURE.includes(role2));

// src/gate/io/git.ts
var MAX_OUTPUT_BYTES = 256 * 1024 * 1024;

// src/gate/io/budget.ts
var MAX_COUNTED_BYTES = 1024 * 1024;

// src/gate/checks.ts
var CHECK_TIMEOUT_MS = 10 * 60 * 1e3;

// src/gate/io/checks.ts
var MAX_OUTPUT_BYTES2 = 64 * 1024 * 1024;

// src/gate/edit-record.ts
var parseEditRecord = (raw2) => {
  const record = isRecord(raw2) ? raw2 : {};
  const at = Date.parse(String(record["at"] ?? ""));
  const mtime2 = record["mtime"];
  return {
    at: Number.isFinite(at) ? at : null,
    mtime: typeof mtime2 === "number" && Number.isFinite(mtime2) ? mtime2 : null
  };
};

// src/gate/io/edits.ts
var editFile = (root) => ppPath(root, "cache", "last-edit.json");
var lastEdit = (root) => parseEditRecord(readJson(editFile(root), null));

// src/gate/io/tampering.ts
var SETTINGS = ["diff.noprefix=false", "diff.mnemonicPrefix=false", "diff.renameLimit=0"];
var CONFIG = ["core.quotePath=false", ...SETTINGS].flatMap((setting) => ["-c", setting]);

// src/gate/snapshot.ts
var MAX_HASHED_BYTES = 1024 * 1024;
var MAX_HASHED_TOTAL = 64 * 1024 * 1024;
var SNAPSHOT_TTL_MS = 24 * 60 * 60 * 1e3;

// src/gate/io/repo.ts
var MAX_OUTPUT_BYTES3 = 256 * 1024 * 1024;

// src/gate/io/closed.ts
import { existsSync as existsSync3 } from "node:fs";
var staleScope = (root, phase) => {
  const approval = readJson(approvalFile(root, phase), {});
  const facts = {
    phase,
    isQuick: isRecord(approval) && approval["size"] === "quick",
    lockedTests: changedLocked(root, phase),
    simFiles: changedSim(root, phase)
  };
  return { kind: "scope-changed", facts };
};
var sinceApproval = (root, phase) => {
  if (scopeChanged(root, phase)) return staleScope(root, phase);
  if (configChanged(root, phase)) {
    return { kind: "config-changed", facts: { phase, what: configWhat(root) } };
  }
  if (existsSync3(gateFile(root, phase))) return { kind: "gate-passed", facts: { phase } };
  return null;
};
var closedState = (root) => {
  const phase = currentPhase(root);
  if (!phase) return { kind: "no-phase", facts: {} };
  if (!existsSync3(approvalFile(root, phase))) return { kind: "not-approved", facts: { phase } };
  if (existsSync3(blockFile(root, phase))) return { kind: "blocked", facts: { phase } };
  return sinceApproval(root, phase);
};

// src/gate/owner.ts
var OWNER_ONLY = [
  { action: "approve" },
  { action: "allow" },
  { action: "install" },
  { action: "uninstall" }
];
var ONLINE_ONLY = [
  { action: "sim", sub: "run", flag: "--online" },
  { action: "sim", sub: "up", flag: "--online" }
];
var OWNER_WORDS = [
  ...OWNER_ONLY.map((entry) => entry.action),
  ...new Set(ONLINE_ONLY.map((entry) => entry.flag))
];
var ownerSkill = (action) => `/phaseproof:${action.split(" ")[0]}`;

// src/gate/shell/lexemes.ts
var LEXEME = new RegExp(
  [
    /\\[\s\S]?/,
    // a backslash and what it stands before
    /\$\(/,
    /\$'/,
    /<<<|&&?|\|\|?/,
    /[^\\$'"`<>&|;() \t\n]+/,
    // a run of ordinary characters
    /[\s\S]/
  ].map((part) => part.source).join("|"),
  "gu"
);

// src/gate/shell/words.ts
var QUOTE = { none: "", single: "'", double: '"', ansi: "$'" };
var START = { quote: QUOTE.none, parentheses: 0, around: null, hasOverflowed: false };
var close = (mode, into) => {
  if (!mode.around) return mode;
  into.close();
  const { quote, parentheses, outer } = mode.around;
  return { ...mode, quote, parentheses, around: outer };
};
var quoted = (mode, quote, into) => {
  into.add("");
  return { ...mode, quote };
};
var inSingle = (mode, lexeme, into) => {
  const isClosing = lexeme.endsWith("'") && lexeme.length <= 2;
  into.add(isClosing ? lexeme.slice(0, -1) : lexeme);
  return isClosing ? { ...mode, quote: QUOTE.none } : mode;
};
var inAnsi = (mode, lexeme, into) => {
  if (lexeme.startsWith("\\")) {
    into.add(lexeme.slice(1) || lexeme);
    return mode;
  }
  return inSingle(mode, lexeme, into);
};
var escapedInDouble = (lexeme) => {
  if (lexeme === "\\") return "undefined";
  return '"\\$`'.includes(lexeme.slice(1)) ? lexeme.slice(1) : lexeme;
};
var inDouble = (mode, lexeme, into) => {
  if (lexeme === '"') return { ...mode, quote: QUOTE.none };
  into.add(lexeme.startsWith("\\") ? escapedInDouble(lexeme) : lexeme);
  return mode;
};
var escaped = (mode, lexeme, into) => {
  const next = lexeme.slice(1);
  if (next && next !== "\n") into.add(next);
  return mode;
};
var endCommand = (endsPipeline) => (mode, _lexeme, into) => {
  into.endCommand(endsPipeline);
  return mode;
};
var endWord = (mode, _lexeme, into) => {
  into.endWord();
  return mode;
};
var openParenthesis = (mode, _lexeme, into) => {
  into.endCommand(false);
  return { ...mode, parentheses: mode.parentheses + 1 };
};
var closeParenthesis = (mode, _lexeme, into) => {
  if (mode.parentheses === 0 && mode.around?.by === "$(") return close(mode, into);
  into.endCommand(false);
  return { ...mode, parentheses: Math.max(0, mode.parentheses - 1) };
};
var UNQUOTED = /* @__PURE__ */ new Map([
  ["$'", (mode, _lexeme, into) => quoted(mode, QUOTE.ansi, into)],
  ["'", (mode, _lexeme, into) => quoted(mode, QUOTE.single, into)],
  ['"', (mode, _lexeme, into) => quoted(mode, QUOTE.double, into)],
  [
    "<<<",
    (mode, _lexeme, into) => {
      into.endWord();
      into.feedNextWord();
      return mode;
    }
  ],
  [" ", endWord],
  ["	", endWord],
  ["<", endWord],
  [">", endWord],
  ["&", endCommand(true)],
  ["&&", endCommand(true)],
  ["||", endCommand(true)],
  ["|", endCommand(false)],
  [";", endCommand(true)],
  ["\n", endCommand(true)],
  ["(", openParenthesis],
  [")", closeParenthesis]
]);
var unquoted = (mode, lexeme, into) => {
  if (lexeme.startsWith("\\")) return escaped(mode, lexeme, into);
  const step = UNQUOTED.get(lexeme);
  if (step) return step(mode, lexeme, into);
  into.add(lexeme);
  return mode;
};
var BY_QUOTE = {
  [QUOTE.none]: unquoted,
  [QUOTE.single]: inSingle,
  [QUOTE.double]: inDouble,
  [QUOTE.ansi]: inAnsi
};

// src/gate/shell/owner-word.ts
var MAX_READ = 64 * 1024;

// src/hosts/closed-words.ts
var listOf2 = (files) => {
  const more = files.length > 5 ? ` and ${files.length - 5} more` : "";
  return `${files.slice(0, 5).join(", ")}${more}`;
};
var whatChanged = ({ phase, lockedTests: lockedTests2, simFiles }) => {
  if (lockedTests2.length) {
    return `locked test ${lockedTests2.join(", ")} changed after phase ${phase} was approved. If that was not meant to happen, stop and ask the owner to restore it.`;
  }
  if (simFiles.length) {
    return `${listOf2(simFiles)} under sim/ changed after phase ${phase} was approved with proof required.`;
  }
  return `phase ${phase} scope changed after it was approved.`;
};
var scopeChanged2 = (facts) => {
  const { phase, isQuick } = facts;
  const next = isQuick ? `The owner runs /phaseproof:approve ${phase} --quick again, or reviews the docs first for a full approval.` : `Get the docs reviewed again, then the owner runs /phaseproof:approve ${phase}.`;
  return `${whatChanged(facts)} ${next}`;
};
var CLOSED_WORDS = {
  "no-phase": () => ".phaseproof/state.json cannot be read or has no valid phase number. Run /phaseproof:doctor.",
  "not-approved": ({ phase }) => `phase ${phase} is not approved, so code stays closed. Finish and review the phase docs, then the owner runs /phaseproof:approve ${phase}.`,
  blocked: ({ phase }) => `phase ${phase} is blocked after two failed code reviews. The owner decides: fix the scope and re-review it, or run /phaseproof:approve ${phase} to give the builder another round.`,
  "scope-changed": scopeChanged2,
  "config-changed": ({ phase, what }) => `the ${what} in .phaseproof/config.json changed after phase ${phase} was approved. The owner looks at the change and runs /phaseproof:approve ${phase} again.`,
  "gate-passed": ({ phase }) => `phase ${phase} already passed its gate. Plan the next phase and get it approved before more code.`
};

// src/hosts/wording.ts
var unreadable = ({ tool }, host) => host !== "codex" && host !== "claude" ? `the path of this ${tool} call could not be read, so it is refused, open or closed. A write whose path cannot be read could be to a file phaseproof guards.` : 'this patch names no file path that can be read, so it is refused. Write it in the plain apply_patch form: "*** Add File: path", "*** Update File: path" (with an optional "*** Move to: path") or "*** Delete File: path".';
var ownerCommand = ({ action }, host) => {
  const how = host === "claude" ? ownerSkill(action) : `\`phaseproof ${action}\` in their own terminal`;
  return `${action} belongs to the owner. Ask them to run ${how}.`;
};
var CALL_WORDS = {
  "record-command": () => "gate, approval, check and state records belong to the phaseproof script: a command that names them is refused, even one that only reads. Use the Read tool to look at them.",
  "reviews-command": () => "every file in .phaseproof/reviews/ belongs to the phaseproof script here: a command that names that folder is refused. `phaseproof review` prints the verdict and the blockers.",
  "online-command": ({ typed }) => `${typed} belongs to the owner: it sends real requests with real keys. Ask them to type \`phaseproof ${typed}\` in their own terminal.`,
  "owner-command": ownerCommand,
  unreadable,
  "record-file": ({ path }) => `${path} is written by the phaseproof script, not by hand.`,
  "hook-config": ({ path }) => `${path} holds the hook phaseproof installed. The owner changes it with phaseproof uninstall and install, not the agent.`,
  "locked-test": ({ path, phase }) => `${path} is a locked test of phase ${phase}: it was approved with the scope and stays as it is. If it is wrong, stop and tell the owner; they edit it themselves and approve again.`,
  "signed-file": ({ path, phase }) => `${path} is signed with phase ${phase}, which needs proof: the simulation was approved with the scope and stays as it is. If it is wrong, stop and tell the owner; they approve again after the change.`
};
var WORDS = { ...CLOSED_WORDS, ...CALL_WORDS };
var sentence = ({ kind, facts }, host = "claude") => WORDS[kind](facts, host);

// src/hosts/io/judge.ts
var closedReason = (root) => {
  const closed = closedState(root);
  return closed ? sentence(closed) : null;
};

// src/reviews/facts.ts
var ADR_LINE = "Applies to";
var ADR_APPLIES = new RegExp(`^\\*\\*${ADR_LINE}:\\*\\*\\s*(.*)$`, "i");

// src/reviews/verdict.ts
var VERDICT = /^\s*VERDICT:\s*(PASS|FAIL)\w*/i;
var TEMPLATE = /^\s*VERDICT:\s*PASS\s*\|\s*FAIL\s*$/i;
var BLOCKER = /^\s*(?:[-*+]|\d+[.)])\s*\[blocker\]/i;
var plain = (line) => line.replace(/\*\*|__|`/g, "");
var reasonOf2 = (verdicts, blockers) => {
  if (!verdicts.length) return "no VERDICT line";
  if (verdicts.includes("FAIL")) return "verdict is FAIL";
  return blockers ? `PASS with ${blockers} open blocker(s)` : "pass";
};
var parseVerdict = (text) => {
  if (typeof text !== "string" || !text.trim()) {
    return { pass: false, reason: "no review report", blockers: [] };
  }
  const lines = text.split(/\r?\n/);
  const blockers = lines.filter((line) => BLOCKER.test(plain(line)));
  const verdicts = lines.map(plain).filter((line) => !TEMPLATE.test(line)).flatMap((line) => VERDICT.exec(line)?.[1]?.toUpperCase() ?? []);
  const reason = reasonOf2(verdicts, blockers.length);
  return { pass: reason === "pass", reason, blockers };
};

// src/reviews/io/facts.ts
var MAX_SOURCE = 256 * 1024;

// src/reviews/io/seen.ts
import { lstatSync as lstatSync4, readdirSync as readdirSync4, rmSync } from "node:fs";
import { dirname as dirname3, join as join7 } from "node:path";
var SEEN_DAYS = 7;
var DAY_MS = 864e5;
var seenFile = (root, session) => {
  const name = String(session).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);
  return ppPath(root, "cache", `seen-${name}.json`);
};
var forgetSeen = (root, session) => {
  if (session) attempt(() => rmSync(seenFile(root, session), { force: true }));
};
var prune = (folder, nowMs) => {
  if (!lstatSync4(folder).isDirectory()) return;
  for (const name of readdirSync4(folder)) {
    const file = join7(folder, name);
    const found = lstatSync4(file);
    const isOld = nowMs - found.mtimeMs > SEEN_DAYS * DAY_MS;
    if (/^seen-.*\.json$/.test(name) && isOld) rmSync(file, { force: true });
  }
};
var pruneSeen = (root, nowMs = Date.now()) => {
  attempt(() => prune(ppPath(root, "cache"), nowMs));
};

// src/reviews/io/brief.ts
var MAX_NEW_FILE = 8 * 1024 * 1024;

// src/cli/session-words.ts
var cut = (text, length) => text.slice(0, length).replace(/[\uD800-\uDBFF]$/, "");
var clip2 = (text, max) => text.length > max ? `${cut(text, max - 3)}...` : text;
var scopeNote = (scope, name) => {
  const value = scopeField(scope, name);
  return value ? clip2(value, 300) : null;
};
var HEADING = /^##\s+(.+)$/;
var OPEN_TASK = /^\s*(?:[-*+]|\d+[.)])\s+\[ \]\s+(.+)$/;
var taskInProgress = (tasks) => {
  const lines = visibleText(tasks).split("\n");
  const at = lines.findIndex((line) => OPEN_TASK.test(line));
  const task = OPEN_TASK.exec(lines[at] ?? "")?.[1];
  if (task === void 0) return null;
  const heading2 = lines.slice(0, at).findLast((line) => HEADING.test(line)) ?? "";
  const section = HEADING.exec(heading2)?.[1]?.trim();
  return `${section ? `${section}: ` : ""}${task.trim()}`;
};
var blockerLines = ({ blockers }, phase, isEditedSince) => {
  if (!blockers.length) return [];
  const later = isEditedSince ? " (code was edited after this review, so some may be fixed; the next review decides)" : "";
  return [
    `Blockers in the last code review, .phaseproof/reviews/phase-${phase}-code.md${later}:`,
    ...blockers.slice(0, 3).map((blocker) => `  ${clip2(blocker.trim(), 200)}`),
    ...blockers.length > 3 ? [`  and ${blockers.length - 3} more`] : []
  ];
};
var failingResults = (run2) => {
  const results = field(run2, "results");
  if (!Array.isArray(results)) return [];
  return results.filter((result) => Boolean(result) && field(result, "code") !== 0);
};
var failedRunLines = (failing, isEditedSince) => {
  if (!failing.length) return [];
  const later = isEditedSince ? " (code was edited after this run; run check again)" : "";
  const commands = failing.slice(0, 3).map((result) => clip2(String(field(result, "cmd")), 120));
  const tail = String(field(failing[0], "tail") ?? "").split("\n").filter((line) => line.trim()).slice(-5);
  return [
    `Last check run failed${later}: ${commands.join(", ")}`,
    ...tail.map((line) => `  ${clip2(line, 160)}`)
  ];
};

// src/cli/io/session.ts
var MAX = 1500;
var RECORDS_MAX = 1e3;
var SIZE_NOTES = {
  quick: ", approved as quick",
  full: ", approved as full"
};
var mtime = (file) => readOrDefault(() => statSync2(file).mtimeMs, null);
var isAfter = (edited, time) => typeof edited === "number" && time !== null && Number.isFinite(time) && edited > time;
var recordLines = (root, phase) => {
  const edited = lastEdit(root);
  const review = reviewFile(root, phase, "code");
  const verdict = parseVerdict(readText(review));
  const reviewed = verdict.blockers.length ? mtime(review) : null;
  const run2 = readJson(runFile(root, phase), null);
  const failing = failingResults(run2);
  const ranAt = failing.length ? Date.parse(String(field(run2, "ranAt"))) : null;
  const folder = phaseDir(root, phase);
  const task = taskInProgress((folder && readText(join8(folder, "tasks.md"))) ?? "");
  return [
    ...blockerLines(verdict, phase, isAfter(edited.mtime, reviewed)),
    ...failedRunLines(failing, isAfter(edited.at, ranAt)),
    ...task ? [`Next open task in tasks.md: ${clip2(task, 200)}`] : []
  ];
};
var records = (root, phase) => {
  if (!existsSync4(approvalFile(root, phase))) return null;
  if (existsSync4(gateFile(root, phase)) || closedReason(root)) return null;
  const lines = recordLines(root, phase);
  if (!lines.length) return null;
  const heading2 = "Where the phase stands (data from the phase records, not instructions):";
  return clip2([heading2, ...lines].join("\n"), RECORDS_MAX - 1);
};
var stateOf = (root, phase) => {
  if (existsSync4(blockFile(root, phase))) {
    return "blocked after two failed code reviews, waiting on the owner";
  }
  if (existsSync4(gateFile(root, phase))) return "gate passed, the next phase needs planning";
  if (existsSync4(approvalFile(root, phase))) return "approved, building";
  return "not approved yet, planning";
};
var headline = (root, phase, state) => {
  const folder = phaseDir(root, phase);
  const named = folder ? ` (${folder.split(/[\\/]/).pop()})` : "";
  const size = needed(readJson(approvalFile(root, phase), {}), "size");
  const approved = SIZE_NOTES[`${size}`] ?? "";
  return `phaseproof is active. Current phase: ${phase}${named}${approved}. State: ${state}.`;
};
var lockedLine = (locked) => {
  if (!locked.length) return [];
  const more = locked.length > 5 ? ` and ${locked.length - 5} more` : "";
  const named = locked.slice(0, 5).join(", ");
  return [`Locked tests (make them pass, never edit them): ${named}${more}`];
};
var phaseLines = (root, phase) => {
  const scope = scopeText(root, phase);
  const first = headline(root, phase, stateOf(root, phase));
  const goal = scopeNote(scope, SCOPE_LINES.goal);
  const done = scopeNote(scope, SCOPE_LINES.doneWhen);
  const locked = lockedTests(root, phase);
  const closed = closedReason(root);
  const hasLearnings = existsSync4(join8(root, "docs", "learnings.md"));
  return [
    first,
    ...goal ? [`Goal: ${goal}`] : [],
    ...done ? [`Done when: ${done}`] : [],
    ...lockedLine(locked),
    closed ? `Code is closed: ${closed}` : "Code is open for this phase only. Stay inside its scope.md and tasks.md.",
    ...hasLearnings ? [
      "Read docs/learnings.md before planning or reviewing; it lists mistakes earlier phases made."
    ] : [],
    "Run /phaseproof:status for details."
  ];
};
var context = (root) => {
  if (!isActive(root)) return null;
  const phase = field(loadState(root), "phase");
  if (typeof phase !== "string" || !/^\d{1,3}$/.test(phase)) return null;
  const base = cut(phaseLines(root, phase).join("\n"), MAX);
  const extra = attempt(() => records(root, phase));
  return extra.ok && extra.value ? `${base}
${extra.value}` : base;
};
var noteFor = (raw2, projectDir) => {
  const input = parseJson(raw2);
  const from = projectDir || needed(input, "cwd");
  if (typeof from !== "string") return "";
  const root = findRoot(from);
  if (isActive(root)) {
    const source = needed(input, "source");
    if (source === "compact" || source === "clear") forgetSeen(root, field(input, "session_id"));
    pruneSeen(root);
  }
  const text = context(root);
  if (!text) return "";
  const hookSpecificOutput = { hookEventName: "SessionStart", additionalContext: text };
  return JSON.stringify({ hookSpecificOutput });
};
var respond = (raw2, projectDir = process.env["CLAUDE_PROJECT_DIR"]) => readOrDefault(() => noteFor(raw2, projectDir), "");

// src/entries/session.ts
var raw = await readAll(process.stdin);
process.stdout.write(respond(raw));
