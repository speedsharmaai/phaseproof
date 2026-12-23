// Built from src/entries/stop.ts by `node tooling/build.ts`. Change the source, not this file.

// src/cli/stop.mjs
import { existsSync as existsSync4 } from "node:fs";

// src/lib/decide.mjs
import { existsSync as existsSync3, lstatSync as lstatSync5, realpathSync as realpathSync2 } from "node:fs";

// src/kernel/hashing.ts
import { createHash } from "node:crypto";
var sha256 = (data) => createHash("sha256").update(data).digest("hex");

// src/kernel/json.ts
var parseJson = (text) => JSON.parse(text);
var isRecord = (value2) => Boolean(value2) && typeof value2 === "object" && !Array.isArray(value2);
var canonicalJson = (value2) => {
  if (Array.isArray(value2)) return `[${value2.map(canonicalJson).join(",")}]`;
  if (!isRecord(value2)) return JSON.stringify(value2);
  const pairs = Object.keys(value2).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value2[key])}`);
  return `{${pairs.join(",")}}`;
};
var isOneOf = (values, value2) => values.some((known) => known === value2);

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
var attempt = (run) => {
  try {
    return { ok: true, value: run() };
  } catch (error) {
    return { ok: false, error };
  }
};
var readOrDefault = (read, fallback) => {
  const result = attempt(read);
  return result.ok ? result.value : fallback;
};

// src/kernel/paths.ts
var nfc = (text) => text.normalize("NFC");
var foldName = (name) => nfc(name).toUpperCase().toLowerCase();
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

// src/kernel/text.ts
var toLf = (text) => text.replace(/\r\n/g, "\n");

// src/kernel/io/files.ts
import { lstatSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
var readText = (file) => readOrDefault(() => readFileSync(file, "utf8"), null);
var readJson = (file, fallback) => readOrDefault(() => parseJson(readFileSync(file, "utf8")), fallback);
var writeText = (file, text) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};
var writeJson = (file, data) => writeText(file, `${JSON.stringify(data, null, 2)}
`);
var isDirectory = (path) => readOrDefault(() => statSync(path).isDirectory(), false);

// src/kernel/io/links.ts
import { lstatSync as lstatSync2, readdirSync, readlinkSync, realpathSync } from "node:fs";
import { basename, dirname as dirname2, join, relative, resolve } from "node:path";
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
var inStateDir = (relativePath) => {
  const [segment = ""] = relativePath.split("/");
  const [stem = ""] = foldName(segment).split(":");
  const name = stem.replace(/[. ]+$/, "");
  return name === DIR || /^phasep~\d+$/.test(name);
};

// src/phase/files.ts
var ppPath = (root, ...parts) => join2(root, DIR, ...parts);
var approvalFile = (root, phase) => ppPath(root, "approvals", `phase-${phase}.json`);
var gateFile = (root, phase) => ppPath(root, "gates", `phase-${phase}.json`);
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

// src/phase/hosts.ts
var HOST_PLACES = {
  codex: { path: ".codex/hooks.json", at: ["hooks"], event: "PreToolUse" },
  copilot: {
    path: ".github/hooks/phaseproof.json",
    at: ["hooks"],
    base: { version: 1 },
    event: "preToolUse"
  },
  gemini: { path: ".gemini/settings.json", at: ["hooks"], event: "BeforeTool" },
  antigravity: { path: ".agents/hooks.json", at: ["phaseproof"], event: "PreToolUse" }
};

// src/phase/parsers.ts
var DEFAULT_CONFIG = {
  checks: [],
  docPaths: ["docs/", "phases/", "design/"]
};
var isTexts = (value2) => Array.isArray(value2) && value2.every((item) => typeof item === "string");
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
var asKeyed = (value2) => value2 && typeof value2 === "object" ? Object.fromEntries(Object.entries(value2)) : null;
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
  return found.map(({ at, value: value2 }, index) => ({
    value: value2,
    bullets: () => bulletsIn(lines.slice(at + 1, found[index + 1]?.at))
  }));
};
var cleanPath = (value2) => value2.trim().replace(/^`|`$/g, "").replace(/\s+\(.*\)$/, "").replace(/^`|`$/g, "").replace(/^\.\//, "").trim();
var isSomething = (value2) => Boolean(value2) && value2.toLowerCase() !== "none";
var scopeList = (text, name) => entries(text, name).flatMap(({ value: value2, bullets }) => [...value2.split(","), ...value2.trim() ? [] : bullets()]).map(cleanPath).filter(isSomething);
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
var isWholeAboveZero = (value2) => typeof value2 === "number" && Number.isInteger(value2) && value2 > 0;
var limitFindings = (entry) => [
  ["maxChars", "must be a whole number above 0 (characters)"],
  ["timeoutMs", "must be a whole number above 0 (milliseconds)"]
].filter(([field]) => entry[field] !== void 0 && !isWholeAboveZero(entry[field]));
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
  const isTextObject = isRecord(headers) && Object.values(headers).every((value2) => typeof value2 === "string");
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
    const kind2 = JSON.stringify(entry["kind"]);
    return [["kind", `${kind2} is not a kind. Use "http" or "command"`]];
  }
  const unknown = Object.keys(entry).filter((field) => !fields.includes(field)).map((field) => {
    const known = fields.join(", ");
    return [field, `is not a setting of a ${entry["kind"]} provider. Use ${known}`];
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
  const fields = fieldFindings(entry).map(([field, message]) => ({
    key: `providers.${name}.${field}`,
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
var unknownFields = (key, entry, allowed) => Object.keys(entry).filter((field) => !allowed.fields.includes(field)).map((field) => ({ key: `${key}.${field}`, message: allowed.message }));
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
var oneOutside = (listed, extra, isRepeat) => {
  if (!isRecord(extra)) {
    const message = 'must be an object like {"provider": "ollama", "model": "llama3.1:8b", "required": true}';
    return { problems: [{ key: listed.key, message }], outside: [] };
  }
  const { provider, model, required } = extra;
  const problems = [...entryProblems(listed.key, extra, listed.context.known)];
  if (typeof provider !== "string") return { problems, outside: [] };
  if (isRepeat) {
    const message = `${provider} is listed twice for ${listed.role}`;
    problems.push({ key: `${listed.key}.provider`, message });
  }
  const keys = [...listed.context.refused, ...problems.map(({ key }) => key)];
  if (typeof model !== "string" || isRefused(listed.key, keys)) return { problems, outside: [] };
  const found = { role: listed.role, provider, model, required: required === true };
  return { problems, outside: [found] };
};
var outsideOf = (role2, extras, context) => {
  const seen = /* @__PURE__ */ new Set();
  const results = [];
  for (const [at, extra] of extras.entries()) {
    const provider = isRecord(extra) ? extra["provider"] : void 0;
    const listed = { role: role2, key: `roles.${role2}.${at + 1}`, context };
    results.push(oneOutside(listed, extra, typeof provider === "string" && seen.has(provider)));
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
var resolveList = (row, entries2, context) => {
  const prefix = `roles.${row.role}`;
  const message = listProblem(row.role, entries2);
  if (message) return { row, problems: [{ key: prefix, message }], outside: [] };
  const others = outsideOf(row.role, entries2.slice(1), context);
  const head = headOf(row, entries2[0], { prefix: `${prefix}.0`, context });
  return {
    row: head.row,
    problems: [...others.problems, ...head.problems],
    outside: others.outside
  };
};
var resolveRole = (name, entry, context) => {
  const row = { role: name, ...DEFAULTS[name], source: "default" };
  if (entry === void 0) return { row, problems: [], outside: [] };
  if (Array.isArray(entry)) return resolveList(row, entry, context);
  return { ...headOf(row, entry, { prefix: `roles.${name}`, context }), outside: [] };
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
  const context = { known, refused: ofSection.map((problem) => problem.key) };
  const roles = ROLES.map((name) => resolveRole(name, given[name], context));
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
import { dirname as dirname3, join as join4, sep as sep2 } from "node:path";
import { fileURLToPath } from "node:url";
var PLUGIN_MARK = ".claude-plugin";
var foldersUp = (dir) => {
  const parent = dirname3(dir);
  return parent === dir ? [dir] : [dir, ...foldersUp(parent)];
};
var findPluginRoot = (file) => {
  const up = foldersUp(dirname3(file));
  const marked = up.find((dir) => existsSync2(join4(dir, PLUGIN_MARK)));
  return join4(marked ?? up[1] ?? dirname3(file), sep2);
};
var PLUGIN_ROOT = findPluginRoot(fileURLToPath(import.meta.url));
var pluginFile = (...parts) => join4(PLUGIN_ROOT, ...parts);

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
  const isLink = readOrDefault(() => lstatSync3(join5(root, SIM_DIR)).isSymbolicLink(), null);
  if (isLink) state.digests.set(SIM_DIR, "link");
  if (isLink === false) walk(state, SIM_DIR);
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
  const value2 = scopeField(scopeText(root, phase), SCOPE_LINES.proof) ?? "";
  return value2.toLowerCase() === "required";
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

// src/lib/owner.mjs
var OWNER_ONLY = [{ action: "approve" }, { action: "allow" }, { action: "install" }, { action: "uninstall" }];
var ONLINE_ONLY = [{ action: "sim", sub: "run", flag: "--online" }, { action: "sim", sub: "up", flag: "--online" }];

// src/lib/words.mjs
var OWNER_WORDS = [...OWNER_ONLY.map((e) => e.action), ...new Set(ONLINE_ONLY.map((e) => e.flag))];
var MAX_READ = 64 * 1024;

// src/lib/drift.mjs
import { lstatSync as lstatSync4, readlinkSync as readlinkSync3, rmSync } from "node:fs";
import { join as join7 } from "node:path";
import { spawnSync } from "node:child_process";

// src/lib/install.mjs
var plain = (cmd, matcher) => ({ ...matcher === void 0 ? {} : { matcher }, hooks: [{ type: "command", command: cmd, timeout: 30 }] });
var gemini = (cmd, matcher) => ({ ...matcher === void 0 ? {} : { matcher }, hooks: [{ name: "phaseproof", type: "command", command: cmd, timeout: 3e4 }] });
var copilot = (cmd, matcher) => ({ type: "command", ...matcher === void 0 ? {} : { matcher }, bash: cmd, powershell: cmd, timeoutSec: 30 });
var HOST_CONFIG = {
  codex: { ...HOST_PLACES.codex, entry: plain },
  copilot: { ...HOST_PLACES.copilot, entry: copilot },
  gemini: { ...HOST_PLACES.gemini, entry: gemini },
  antigravity: { ...HOST_PLACES.antigravity, entry: plain }
};

// src/lib/drift.mjs
var TIMEOUT_MS = 2e4;
var git = (root, args, input) => spawnSync("git", ["--no-optional-locks", "--literal-pathspecs", "-c", "core.quotePath=false", ...args], {
  cwd: root,
  input,
  encoding: "utf8",
  maxBuffer: 256 * 1024 * 1024,
  timeout: TIMEOUT_MS
});
var zlist = (r) => r.status === 0 ? r.stdout.split("\0").filter(Boolean) : null;
var isCode = (rel, docPaths) => !inStateDir(rel) && !isDoc(rel, docPaths);
var timedOut = (r) => Boolean(r.error || r.signal);
function contentHashes(root, paths, why) {
  const out = /* @__PURE__ */ Object.create(null);
  const regular = [];
  for (const path of paths) {
    try {
      const st = lstatSync4(join7(root, path));
      if (st.isSymbolicLink()) out[path] = `link:${sha256(readlinkSync3(join7(root, path)))}`;
      else if (st.isFile()) regular.push(path);
      else out[path] = "not-a-file";
    } catch {
      out[path] = "deleted";
    }
  }
  if (!regular.length) return out;
  if (regular.some((p) => p.includes("\n"))) return null;
  const r = git(root, ["hash-object", "--no-filters", "--stdin-paths"], `${regular.map((p) => join7(root, p)).join("\n")}
`);
  if (timedOut(r)) why.reason = "git took longer than 20 seconds to hash the changed files";
  const oids = r.status === 0 ? r.stdout.trim().split("\n") : [];
  if (oids.length !== regular.length) return null;
  regular.forEach((p, i) => {
    out[p] = oids[i];
  });
  return out;
}
function codeFingerprint(root, base, why = {}) {
  if (typeof base !== "string" || !/^[0-9a-f]{7,64}$/.test(base)) return null;
  const { docPaths } = loadConfig(root);
  const diff = git(root, ["diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--relative", "--name-only", "-z", base, "--", "."]);
  const others = git(root, ["ls-files", "--others", "--exclude-standard", "-z", "--", "."]);
  if (timedOut(diff) || timedOut(others)) why.reason = "git took longer than 20 seconds to list the changed files";
  const tracked = zlist(diff);
  const untracked = zlist(others);
  if (!tracked || !untracked) return null;
  const t = contentHashes(root, tracked.filter((p) => isCode(p, docPaths)), why);
  const u = contentHashes(root, untracked.filter((p) => isCode(p, docPaths)), why);
  return t && u ? { tracked: t, untracked: u } : null;
}
var isMap = (v) => v !== null && typeof v === "object" && !Array.isArray(v) && Object.values(v).every((x) => typeof x === "string");
var isFingerprint = (fp) => fp !== null && typeof fp === "object" && isMap(fp.tracked) && isMap(fp.untracked);
var kind = (fp, p) => Object.hasOwn(fp.tracked, p) ? "tracked" : Object.hasOwn(fp.untracked, p) ? "untracked" : null;
var value = (fp, p) => Object.hasOwn(fp.tracked, p) ? fp.tracked[p] : fp.untracked[p];
function driftSince(before, now) {
  const changed = [];
  const fresh = [];
  const paths = new Set([before, now].flatMap((fp) => [...Object.keys(fp.tracked), ...Object.keys(fp.untracked)]));
  for (const p of [...paths].sort()) {
    const was = kind(before, p);
    const is = kind(now, p);
    if (was && is && value(before, p) === value(now, p)) continue;
    (was || is === "tracked" ? changed : fresh).push(p);
  }
  return { changed, fresh };
}

// src/lib/tests-guard.mjs
var ORDER = pluginFile("scripts", "lib", "empty.order");
var DIFF = ["--no-ext-diff", "--no-textconv", "--text", "--no-color", "--src-prefix=a/", "--dst-prefix=b/", "--relative", `-O${ORDER}`];

// src/lib/decide.mjs
var usableDocPath = (p) => typeof p === "string" && p.replace(/^[./\\\s]+$/, "") !== "";
var isDoc = (rel, docPaths) => rel.toLowerCase().endsWith(".md") || docPaths.filter(usableDocPath).some((p) => rel === p.replace(/\/$/, "") || rel.startsWith(p));
function closedReason(root) {
  const phase = currentPhase(root);
  if (!phase) return ".phaseproof/state.json cannot be read or has no valid phase number. Run /phaseproof:doctor.";
  if (!existsSync3(approvalFile(root, phase))) {
    return `phase ${phase} is not approved, so code stays closed. Finish and review the phase docs, then the owner runs /phaseproof:approve ${phase}.`;
  }
  if (existsSync3(blockFile(root, phase))) {
    return `phase ${phase} is blocked after two failed code reviews. The owner decides: fix the scope and re-review it, or run /phaseproof:approve ${phase} to give the builder another round.`;
  }
  if (scopeChanged(root, phase)) {
    const quick = readJson(approvalFile(root, phase), {}).size === "quick";
    const locked = changedLocked(root, phase);
    const sim = changedSim(root, phase);
    const what = locked.length ? `locked test ${locked.join(", ")} changed after phase ${phase} was approved. If that was not meant to happen, stop and ask the owner to restore it.` : sim.length ? `${sim.slice(0, 5).join(", ")}${sim.length > 5 ? ` and ${sim.length - 5} more` : ""} under sim/ changed after phase ${phase} was approved with proof required.` : `phase ${phase} scope changed after it was approved.`;
    return `${what} ${quick ? `The owner runs /phaseproof:approve ${phase} --quick again, or reviews the docs first for a full approval.` : `Get the docs reviewed again, then the owner runs /phaseproof:approve ${phase}.`}`;
  }
  if (configChanged(root, phase)) {
    return `the ${configWhat(root)} in .phaseproof/config.json changed after phase ${phase} was approved. The owner looks at the change and runs /phaseproof:approve ${phase} again.`;
  }
  if (existsSync3(gateFile(root, phase))) {
    return `phase ${phase} already passed its gate. Plan the next phase and get it approved before more code.`;
  }
  return null;
}

// src/cli/stop.mjs
var nudgeFile = (root, phase) => ppPath(root, "runs", `phase-${phase}-stop.json`);
function nudge(root, input) {
  if (input.stop_hook_active === true) return null;
  if (Array.isArray(input.background_tasks) && input.background_tasks.length) return null;
  if (!isActive(root)) return null;
  const phase = loadState(root)?.phase;
  if (typeof phase !== "string" || !/^\d{1,3}$/.test(phase)) return null;
  if (!existsSync4(approvalFile(root, phase)) || existsSync4(blockFile(root, phase)) || existsSync4(gateFile(root, phase)) || closedReason(root)) return null;
  const run = readJson(runFile(root, phase), null);
  const failing = Array.isArray(run?.results) ? run.results.filter((r) => r?.code !== 0).map((r) => String(r?.cmd)) : [];
  if (!failing.length || !isFingerprint(run.fingerprint)) return null;
  const now = codeFingerprint(root, run.base);
  if (!now) return null;
  const { changed, fresh } = driftSince(run.fingerprint, now);
  if (changed.length || fresh.length) return null;
  if (readJson(nudgeFile(root, phase), null)?.ranAt === run.ranAt) return null;
  try {
    writeJson(nudgeFile(root, phase), { phase, ranAt: run.ranAt, nudgedAt: (/* @__PURE__ */ new Date()).toISOString() });
  } catch {
    return null;
  }
  return `phaseproof: the last check run for phase ${phase} failed (${failing.slice(0, 3).join(", ")}) and no code has changed since. Fix it before you finish, or tell the owner plainly that the checks are red and why you are stopping.`;
}
function respond(raw2, projectDir = process.env.CLAUDE_PROJECT_DIR) {
  try {
    const input = JSON.parse(raw2);
    const reason = nudge(findRoot(projectDir || input.cwd), input);
    return reason ? JSON.stringify({ decision: "block", reason }) : "";
  } catch {
    return "";
  }
}

// src/entries/stop.ts
var raw = await readAll(process.stdin);
process.stdout.write(respond(raw));
