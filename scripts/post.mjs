// Built from src/entries/post.ts by `node tooling/build.ts`. Change the source, not this file.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name6 in all)
    __defProp(target, name6, { get: all[name6], enumerable: true });
};

// src/kernel/hashing.ts
import { createHash } from "node:crypto";
var sha256 = (data) => createHash("sha256").update(data).digest("hex");

// src/kernel/json.ts
var parseJson = (text2) => JSON.parse(text2);
var isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
var canonicalJson = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (!isRecord(value)) return JSON.stringify(value);
  const pairs = Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`);
  return `{${pairs.join(",")}}`;
};
var MAX_LEVELS = 1e3;
var heldIn = (value) => (value !== null && typeof value === "object" ? Object.values(value) : []).filter(
  (held) => typeof held === "object" && held !== null
);
var goesDeeper = (level, left) => {
  if (!level.length) return false;
  return left === 0 || goesDeeper(level.flatMap(heldIn), left - 1);
};
var isTooDeep = (value) => goesDeeper([value], MAX_LEVELS);
var isOneOf = (values, value) => values.some((known) => known === value);

// src/kernel/markdown.ts
var stripComments = (text2) => text2.replace(/<!--[\s\S]*?(-->|$)/g, "");
var strip = (text2, reach) => {
  if (reach === 0) return stripComments(text2);
  const half = strip(text2, reach - 1);
  return half === text2 ? half : strip(half, reach - 1);
};
var MAX_READ = 5e7;
var stripUntilStable = (text2, reach) => {
  const next = strip(text2, reach);
  const isEnough = next === text2 || 2 ** reach * text2.length > MAX_READ;
  return isEnough ? next : stripUntilStable(next, reach + 1);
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
var readOrDefault = (read6, fallback) => {
  const result = attempt(read6);
  return result.ok ? result.value : fallback;
};

// src/kernel/paths.ts
var nfc = (text2) => text2.normalize("NFC");
var foldName = (name6) => nfc(name6).toUpperCase().toLowerCase();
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
var deepestResolved = (folders, realOf) => {
  const found = [];
  for (const folder of folders) {
    const result = attempt(() => realOf(folder));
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

// src/kernel/text.ts
var toLf = (text2) => text2.replace(/\r\n/g, "\n");
var endWithNewline = (text2) => text2 && !text2.endsWith("\n") ? `${text2}
` : text2;

// src/kernel/io/deadline.ts
import { runInNewContext } from "node:vm";
var OVER = "ERR_SCRIPT_EXECUTION_TIMEOUT";
var withinTime = (timeoutMs, run, late) => {
  const done = [];
  const start = () => void done.push(attempt(run));
  const ended = attempt(
    () => runInNewContext("start()", { start }, { timeout: timeoutMs })
  );
  const [result] = done;
  if (result?.ok) return result.value;
  if (!ended.ok && field(ended.error, "code") === OVER) return late;
  throw result ? result.error : new Error("it did not run");
};

// src/kernel/io/files.ts
import { lstatSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
var refuseSpecial = (file, found) => {
  if (!found.isFile() && !found.isDirectory()) throw new Error(`${file} is not a file`);
};
var readFile = (file, maxBytes = Infinity) => {
  const found = statSync(file);
  refuseSpecial(file, found);
  if (found.size > maxBytes) throw new Error(`${file} is too long`);
  return readFileSync(file, "utf8");
};
var readText = (file) => readOrDefault(() => readFile(file), null);
var isOver = (file, bytes) => readOrDefault(() => statSync(file).size > bytes, false);
var loadJson = (file, maxBytes = Infinity) => {
  const value = parseJson(readFile(file, maxBytes));
  if (isTooDeep(value)) throw new Error("nested too deep");
  return value;
};
var MAX_SETTINGS = 5e6;
var loadSettings = (file) => loadJson(file, MAX_SETTINGS);
var readSettings = (file, fallback) => readOrDefault(() => loadSettings(file), fallback);
var writeText = (file, text2) => {
  mkdirSync(dirname(file), { recursive: true });
  const found = attempt(() => statSync(file));
  if (found.ok) refuseSpecial(file, found.value);
  writeFileSync(file, text2);
};
var jsonText = (data) => `${JSON.stringify(data, null, 2)}
`;
var writeJson = (file, data) => writeText(file, jsonText(data));
var isDirectory = (path) => readOrDefault(() => statSync(path).isDirectory(), false);
var canTakeLine = (file) => {
  const found = attempt(() => lstatSync(file).isFile());
  if (found.ok) return found.value;
  return isRecord(found.error) && found.error["code"] === "ENOENT";
};
var ensureLine = (file, line) => {
  if (!canTakeLine(file)) return;
  const text2 = readText(file) ?? "";
  if (text2.split(/\r?\n/).some((existing) => existing.trim() === line)) return;
  writeText(file, `${endWithNewline(text2)}${line}
`);
};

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

// src/phase/documents.ts
var usableDocPath = (path) => typeof path === "string" && path.replace(/^[./\\\s]+$/, "") !== "";
var isDoc = (relativePath, docPaths) => relativePath.toLowerCase().endsWith(".md") || docPaths.filter(usableDocPath).some((path) => relativePath === path.replace(/\/$/, "") || relativePath.startsWith(path));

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
  changesBehaviour: "Changes behaviour",
  // The files the phase may change: paths, folders, patterns, or `any`.
  touches: "Touches",
  // The files that depend on what it changes, each with an optional (reason).
  usedBy: "Used by"
});
var SCOPE_FILES = ["scope.md", "tasks.md", "screens.md"];
var padPhase = (id) => {
  const written = String(id ?? "").trim();
  const number = written.replace(/^phase-/, "");
  if (!/^\d{1,3}$/.test(number)) throw new Error(`not a phase number: ${id}`);
  return number.padStart(2, "0");
};
var inStateDir = (relativePath) => {
  const [segment = ""] = relativePath.split("/");
  const [stem = ""] = foldName(segment).split(":");
  const name6 = stem.replace(/(?<![. ])[. ]+$/, "");
  return name6 === DIR || /^phasep~\d+$/.test(name6);
};

// src/phase/files.ts
var ppPath = (root, ...parts) => join2(root, DIR, ...parts);
var approvalFile = (root, phase) => ppPath(root, "approvals", `phase-${phase}.json`);
var gateFile = (root, phase) => ppPath(root, "gates", `phase-${phase}.json`);
var reviewFile = (root, phase, kind) => ppPath(root, "reviews", `phase-${phase}-${kind}.md`);
var blockFile = (root, phase) => ppPath(root, "blocks", `phase-${phase}.json`);

// src/phase/hashes.ts
var unticked = (text2) => toLf(text2).replace(/^([ \t]*(?:[-*+]|\d+[.)])[ \t]+)\[[xX]\]/gm, "$1[ ]");
var hashOf = (signed, normalize) => {
  const parts = [
    ...signed.docs.map(({ name: name6, text: text2 }) => `${name6}
${normalize(name6, text2)}`),
    ...signed.locked.map(({ path, digest }) => `locked ${path}
${digest}`),
    ...signed.sim ? [`sim
${JSON.stringify(Object.entries(signed.sim))}`] : []
  ];
  return sha256(parts.join("\n---\n"));
};
var scopeHashesOf = (signed) => ({
  folded: hashOf(signed, (name6, text2) => name6 === "tasks.md" ? unticked(text2) : toLf(text2)),
  raw: hashOf(signed, (_name, text2) => text2)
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
var isPath = (value) => typeof value === "string" && value !== "";
var isTouches = (value) => value === "any" || Array.isArray(value) && value.length > 0 && value.every(isPath);
var isReader = (value) => isRecord(value) && isPath(value["path"]) && (value["reason"] === null || typeof value["reason"] === "string");
var hasBadLines = (approval) => {
  const { touches, usedBy } = approval;
  if (Object.hasOwn(approval, "touches") && !isTouches(touches)) return true;
  return Object.hasOwn(approval, "usedBy") && !(Array.isArray(usedBy) && usedBy.every(isReader));
};
var parseApproval = (raw2) => isRecord(raw2) && !hasBadLines(raw2) ? raw2 : null;
var asKeyed = (value) => value && typeof value === "object" ? Object.fromEntries(Object.entries(value)) : null;
var lockedOf = (approval) => asKeyed(approval?.locked);
var signedSimOf = (approval) => {
  const proof = asKeyed(approval?.proof);
  return asKeyed(proof?.["files"]);
};

// src/phase/scope.ts
var BULLET = /^\s*(?:[-*+]|\d+[.)])\s+/;
var heading = (name6) => `^\\*\\*${name6}:\\*\\*[ \\t]*(.*)$`;
var bulletsIn = (region) => {
  const first = region.findIndex((line) => line.trim());
  if (first === -1) return [];
  const list2 = region.slice(first);
  const end = list2.findIndex((line) => !BULLET.test(line));
  return list2.slice(0, end === -1 ? list2.length : end).map((line) => line.replace(BULLET, ""));
};
var entries = (text2, name6) => {
  const lines = visibleText(text2 ?? "").split("\n");
  const head = new RegExp(heading(name6));
  const found = lines.flatMap((line, at) => {
    const match = head.exec(line);
    return match ? [{ at, value: match[1] ?? "" }] : [];
  });
  return found.map(({ at, value }, index) => {
    const region = () => lines.slice(at + 1, found[index + 1]?.at);
    return { value, region, bullets: () => bulletsIn(region()) };
  });
};
var splitNote = (value) => {
  const whole = { path: value, note: "" };
  if (!value.endsWith(")")) return whole;
  const from = Math.max(value.search(/(?<!.).*$/) - 1, 0);
  const space = value.slice(from).search(/\s\(/);
  if (space === -1) return whole;
  return { path: value.slice(0, from + space).trimEnd(), note: value.slice(from + space).trim() };
};
var unquoted = (value) => value.replace(/^`|`$/g, "");
var readerOf = (value) => {
  const { path, note } = splitNote(unquoted(value.trim()));
  return {
    path: unquoted(path).replace(/^\.\//, "").trim(),
    reason: note.slice(1, -1).trim() || null
  };
};
var cleanPath = (value) => readerOf(value).path;
var isSomething = (value) => Boolean(value) && value.toLowerCase() !== "none";
var scopeList = (text2, name6) => entries(text2, name6).flatMap(({ value, bullets }) => [...value.split(","), ...value.trim() ? [] : bullets()]).map(cleanPath).filter(isSomething);
var scopeField = (text2, name6) => {
  const match = new RegExp(heading(name6), "m").exec(visibleText(text2 ?? ""));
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
  const { kind } = entry;
  const isKind = typeof kind === "string" && Object.hasOwn(PROVIDER_FIELDS, kind);
  const fields = isKind ? PROVIDER_FIELDS[kind] : void 0;
  if (!fields) {
    return [["kind", `${JSON.stringify(kind)} is not a kind. Use "http" or "command"`]];
  }
  const unknown = Object.keys(entry).filter((field2) => !fields.includes(field2)).map((field2) => {
    const known = fields.join(", ");
    return [field2, `is not a setting of a ${kind} provider. Use ${known}`];
  });
  return [...unknown, ...limitFindings(entry), ...kindFindings(entry)];
};
var providerProblems = (name6, entry) => {
  const unusable = NAME.test(name6) ? [] : [
    {
      key: `providers.${name6}`,
      message: "is not a usable name (lowercase letters, digits and -)"
    }
  ];
  const fields = fieldFindings(entry).map(([field2, message]) => ({
    key: `providers.${name6}.${field2}`,
    message
  }));
  return [...unusable, ...fields];
};
var isSettings = (entry, name6) => providerProblems(name6, entry).length === 0;

// src/phase/providers/resolve.ts
var merged = (name6, entry) => {
  const base = BUILTIN[name6];
  if (entry === void 0) return { ...base };
  const isSameKind = entry["kind"] === void 0 || entry["kind"] === base?.kind;
  return isSameKind ? { ...base, ...entry } : { ...entry };
};
var refused = (problems) => ({ state: "refused", problems });
var resolveOne = (name6, entry) => {
  if (entry !== void 0 && !isRecord(entry)) {
    return refused([{ key: `providers.${name6}`, message: "must be an object" }]);
  }
  const settings = merged(name6, entry);
  return isSettings(settings, name6) ? { state: "sound", provider: withLimits(settings) } : refused(providerProblems(name6, settings));
};
var resolveProviders = (raw2) => {
  const given = isRecord(raw2) ? raw2 : {};
  const notObject = raw2 !== void 0 && !isRecord(raw2) ? [{ key: "providers", message: "must be an object with one entry per provider" }] : [];
  const names = [.../* @__PURE__ */ new Set([...Object.keys(BUILTIN), ...Object.keys(given)])];
  const resolved = names.map((name6) => [name6, resolveOne(name6, given[name6])]);
  return {
    providers: Object.fromEntries(
      resolved.flatMap(([name6, one]) => one.state === "sound" ? [[name6, one.provider]] : [])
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
var outsideOf = (role2, extras, context) => {
  const seen = /* @__PURE__ */ new Set();
  const results = [];
  for (const [at, extra] of extras.entries()) {
    const provider = isRecord(extra) ? extra["provider"] : void 0;
    const slot = { role: role2, key: `roles.${role2}.${at + 1}`, context };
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
var listProblem = (name6, entries2) => {
  if (!LISTS.includes(name6)) {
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
var resolveRole = (name6, entry, context) => {
  const row = { role: name6, ...DEFAULTS[name6], source: "default" };
  if (entry === void 0) return { row, problems: [], outside: [] };
  if (Array.isArray(entry)) return resolveList(row, entry, context);
  return { ...headOf(row, entry, { prefix: `roles.${name6}`, context }), outside: [] };
};
var sectionProblems = (raw2, given) => {
  const notObject = raw2 !== void 0 && !isRecord(raw2) ? [{ key: "roles", message: "must be an object with one entry per role" }] : [];
  const unknown = Object.keys(given).filter((name6) => !isOneOf(ROLES, name6)).map((name6) => ({
    key: `roles.${name6}`,
    message: `is not a role. Roles: ${ROLES.join(", ")}`
  }));
  return [...notObject, ...unknown];
};
var resolveRoles = (raw2, known) => {
  const given = isRecord(raw2) ? raw2 : {};
  const ofSection = sectionProblems(raw2, given);
  const context = { known, refused: ofSection.map((problem) => problem.key) };
  const roles = ROLES.map((name6) => resolveRole(name6, given[name6], context));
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
var isChoice = (row) => isRecord(row) && isOneOf(MODELS, row["model"]) && isOneOf(EFFORTS, row["effort"]);
var BEFORE_SIGNATURE = ["doc-reviewer", "design-reviewer"];

// src/phase/io/host-record.ts
import { existsSync } from "node:fs";
var hostsFile = (root) => ppPath(root, "approvals", "hosts.json");
var readHosts = (root) => {
  if (readText(hostsFile(root)) === null) {
    return { hosts: {}, damaged: existsSync(hostsFile(root)) };
  }
  const raw2 = readSettings(hostsFile(root), null);
  const hosts = isRecord(raw2) ? raw2["hosts"] : null;
  return isRecord(hosts) ? { hosts, damaged: false } : { hosts: {}, damaged: true };
};
var hostsOther = (root) => {
  const { hosts, damaged } = readHosts(root);
  return damaged || Object.keys(hosts).length > 0;
};

// src/phase/io/locks.ts
import { join as join3 } from "node:path";

// src/phase/io/records.ts
import { existsSync as existsSync2 } from "node:fs";
import { resolve as resolve2 } from "node:path";
var loadConfig = (root) => parseConfig(readSettings(ppPath(root, "config.json"), {}));
var loadState = (root) => readSettings(ppPath(root, "state.json"), null);
var currentPhase = (root) => phaseOfState(loadState(root));
var loadApproval = (root, phase) => parseApproval(readSettings(approvalFile(root, phase), null));
var isActive = (root) => root ? existsSync2(ppPath(root, "state.json")) : false;
var findRoot = (start) => {
  if (!start) return start;
  const full = resolve2(start);
  return [...foldersAbove(full), full].findLast(isActive) ?? start;
};

// src/phase/io/locks.ts
var MAX_LOCKED_BYTES = 16 * 1024 * 1024;
var isTooLongToLock = (root, path) => isOver(join3(root, path), MAX_LOCKED_BYTES);
var lockedDigest = (root, path) => {
  const relativePath = toProjectPath(root, path);
  if (!relativePath) return "outside";
  if (isTooLongToLock(root, relativePath)) return "too-large";
  const read6 = () => sha256(toLf(readFile(join3(root, relativePath))));
  return readOrDefault(read6, "missing");
};
var changedLocked = (root, phase) => {
  const locked = lockedOf(loadApproval(root, phase));
  if (!locked) return [];
  return Object.keys(locked).filter((path) => locked[path] !== lockedDigest(root, path)).sort();
};

// src/phase/io/scope.ts
import { readdirSync as readdirSync3 } from "node:fs";
import { join as join6 } from "node:path";

// src/phase/io/documents.ts
import { join as join4 } from "node:path";
var MAX_DOCUMENT_BYTES = 1e7;
var documentText = (file) => isOver(file, MAX_DOCUMENT_BYTES) ? "" : readText(file) ?? "";
var longDocument = (folder) => SCOPE_FILES.find((name6) => isOver(join4(folder, name6), MAX_DOCUMENT_BYTES)) ?? null;

// src/phase/io/sim.ts
import { lstatSync as lstatSync3, readdirSync as readdirSync2, readFileSync as readFileSync2, readlinkSync as readlinkSync2 } from "node:fs";
import { join as join5 } from "node:path";
var MAX_FILES = 1e3;
var MAX_BYTES = 16 * 1024 * 1024;
var FOLDER = null;
var contentDigest = (file, found) => {
  const bytes = readFileSync2(file);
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
  for (const name6 of names) {
    const path = `${folder}/${name6}`;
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
  return readdirSync3(base).sort().filter((name6) => name6 === `phase-${phase}` || name6.startsWith(`phase-${phase}-`)).map((name6) => join6(base, name6)).filter(isDirectory);
};
var phaseDir = (root, phase) => phaseDirs(root, phase)[0] ?? null;
var scopeText = (root, phase) => {
  const folder = phaseDir(root, phase);
  return folder ? documentText(join6(folder, "scope.md")) : "";
};
var lockedTests = (root, phase) => [...new Set(scopeList(scopeText(root, phase), SCOPE_LINES.lockedTests))].sort();
var proofRequired = (root, phase) => {
  const value = scopeField(scopeText(root, phase), SCOPE_LINES.proof) ?? "";
  return value.toLowerCase() === "required";
};
var signedParts = (root, phase) => {
  const folder = phaseDir(root, phase);
  if (!folder || longDocument(folder) !== null) return null;
  return {
    docs: SCOPE_FILES.map((name6) => ({ name: name6, text: documentText(join6(folder, name6)) })),
    locked: lockedTests(root, phase).map((path) => ({ path, digest: lockedDigest(root, path) })),
    sim: proofRequired(root, phase) ? simDigests(root) : null
  };
};
var scopeHashes = (root, phase) => {
  const signed = signedParts(root, phase);
  return signed && scopeHashesOf(signed);
};
var scopeHash = (root, phase) => scopeHashes(root, phase)?.folded ?? null;
var scopeMatches = (root, phase, hash) => {
  const now = scopeHashes(root, phase);
  return hash === now?.folded || hash === now?.raw;
};
var scopeChanged = (root, phase) => {
  const signed = loadApproval(root, phase)?.scopeHash;
  return Boolean(signed) && !scopeMatches(root, phase, signed);
};
var approvedAs = (root, phase) => {
  const names = readOrDefault(() => readdirSync3(ppPath(root, "approvals")), []);
  const isFor = (name6) => /^phase-\d{1,3}\.json$/.test(name6) && Number(name6.slice(6, -5)) === Number(phase);
  return names.some(isFor);
};
var simZone = (root, relativePath, phase = currentPhase(root)) => {
  const [first = ""] = foldName(relativePath).split("/");
  if (!phase || first !== SIM_DIR || !proofRequired(root, phase)) return null;
  if (approvedAs(root, phase)) return "signed";
  return relativePath.split("/")[0] === SIM_DIR ? "open" : null;
};

// src/phase/io/providers/load.ts
var loadProviders = (root) => {
  const raw2 = readSettings(ppPath(root, "config.json"), {});
  return resolveProviders(isRecord(raw2) ? raw2[CONFIG_KEYS.providers] : void 0);
};

// src/phase/roles/assemble.ts
var hashFor = (providers, name6) => {
  const provider = providers[name6];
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
  const raw2 = readSettings(ppPath(root, "config.json"), null);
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
var startIn = (line) => {
  const entry = readOrDefault(() => parseJson(line), null);
  return isRecord(entry) ? entry : null;
};
var WORKING = ROLES.filter((role2) => !BEFORE_SIGNATURE.includes(role2));
var lastStartOf = (text2, role2, phase) => {
  const starts = text2.split("\n").map(startIn);
  const found = starts.findLast(
    (entry) => entry?.["role"] === role2 && entry["phase"] === phase && isChoice(entry)
  );
  return isChoice(found) ? { model: found.model, effort: found.effort } : null;
};

// src/phase/io/roles/applied.ts
var appliedFile = (root) => ppPath(root, "runs", "roles-applied.jsonl");
var appliedFor = (root, role2, phase) => {
  const text2 = readText(appliedFile(root));
  return text2 === null ? null : lastStartOf(text2, role2, phase);
};

// src/gate/git-output.ts
var nulList = (output) => output.split("\0").filter(Boolean);
var statusPaths = (output) => {
  const records = nulList(output).values();
  const paths = [];
  for (const record of records) {
    paths.push(record.slice(3));
    if (/[RC]/.test(record.slice(0, 2))) paths.push(records.next().value ?? "");
  }
  return paths;
};

// src/gate/tampering.ts
var isCommitId = (base) => typeof base === "string" && /^[0-9a-f]{7,64}$/.test(base);

// src/gate/io/git.ts
import { spawnSync } from "node:child_process";
var NO_PLANTED_REPOSITORY = ["-c", "safe.bareRepository=explicit"];
var MAX_OUTPUT_BYTES = 256 * 1024 * 1024;
var GIT_TIMEOUT_MS = 2e4;
var spawnGit = (cwd, args, { input, timeoutMs = GIT_TIMEOUT_MS, env } = {}) => spawnSync("git", ["--no-optional-locks", ...NO_PLANTED_REPOSITORY, ...args], {
  cwd,
  input,
  env,
  encoding: "utf8",
  maxBuffer: MAX_OUTPUT_BYTES,
  timeout: timeoutMs
});
var LITERAL = ["--literal-pathspecs", "-c", "core.quotePath=false"];

// src/gate/io/edits.ts
import { lstatSync as lstatSync4, statSync as statSync2 } from "node:fs";
import { dirname as dirname3, join as join7 } from "node:path";
var editFile = (root) => ppPath(root, "cache", "last-edit.json");
var canWrite = (file) => {
  if (readOrDefault(() => lstatSync4(dirname3(file)).isSymbolicLink(), false)) return false;
  const found = attempt(() => lstatSync4(file).isFile());
  if (found.ok) return found.value;
  return isRecord(found.error) && found.error["code"] === "ENOENT";
};
var writeEdit = (root, file, now) => {
  if (!isActive(root)) return;
  const path = toProjectPath(root, String(file ?? ""));
  if (!path || inStateDir(path) || isDoc(path, loadConfig(root).docPaths)) return;
  if (!canWrite(editFile(root))) return;
  ensureLine(ppPath(root, ".gitignore"), "cache/");
  const mtime = readOrDefault(() => statSync2(join7(root, path)).mtimeMs, null);
  writeJson(editFile(root), { at: now.toISOString(), mtime, file: path });
};
var recordEdit = (root, file, now = /* @__PURE__ */ new Date()) => {
  attempt(() => writeEdit(root, file, now));
};

// src/gate/io/fingerprint.ts
import { lstatSync as lstatSync5, readlinkSync as readlinkSync3 } from "node:fs";
import { join as join8 } from "node:path";

// src/gate/fingerprint.ts
var isCodeFile = (relativePath, docPaths) => !inStateDir(relativePath) && !isDoc(relativePath, docPaths);
var firstFew = (paths, shown) => `${paths.slice(0, shown).join(", ")}${paths.length > shown ? ` and ${paths.length - shown} more` : ""}`;

// src/gate/io/fingerprint.ts
var git = (root, args, input) => spawnGit(root, [...LITERAL, ...args], input === void 0 ? {} : { input });
var hasTimedOut = (result) => Boolean(result.error || result.signal);
var standIn = (file) => readOrDefault(() => {
  const found = lstatSync5(file);
  if (found.isSymbolicLink()) return `link:${sha256(readlinkSync3(file))}`;
  return found.isFile() ? null : "not-a-file";
}, "deleted");
var objectIds = (root, paths) => {
  if (!paths.length) return { hashes: {}, hasTimedOut: false };
  if (paths.some((path) => path.includes("\n"))) return { hashes: null, hasTimedOut: false };
  const input = `${paths.map((path) => join8(root, path)).join("\n")}
`;
  const result = git(root, ["hash-object", "--no-filters", "--stdin-paths"], input);
  const oids = result.status === 0 ? result.stdout.trim().split("\n") : [];
  const hashes = oids.length === paths.length ? Object.fromEntries(paths.map((path, at) => [path, oids[at] ?? ""])) : null;
  return { hashes, hasTimedOut: hasTimedOut(result) };
};
var contentHashes = (root, paths) => {
  const looked = paths.map((path) => [path, standIn(join8(root, path))]);
  const others = looked.flatMap(
    ([path, found]) => found === null ? [] : [[path, found]]
  );
  const plain2 = looked.filter(([, found]) => found === null).map(([path]) => path);
  const read6 = objectIds(root, plain2);
  const hashes = read6.hashes && { ...Object.fromEntries(others), ...read6.hashes };
  return { hashes, hasTimedOut: read6.hasTimedOut };
};
var failed = (reason) => ({ fingerprint: null, reason });
var LATE_LISTING = "git took longer than 20 seconds to list the changed files";
var LATE_HASHING = "git took longer than 20 seconds to hash the changed files";
var changedCode = (root, base) => {
  const { docPaths } = loadConfig(root);
  const flags = ["--no-ext-diff", "--no-textconv", "--no-renames", "--relative", "--name-only"];
  const diff = git(root, ["diff", ...flags, "-z", base, "--", "."]);
  const others = git(root, ["ls-files", "--others", "--exclude-standard", "-z", "--", "."]);
  const isLate = hasTimedOut(diff) || hasTimedOut(others);
  const codeOf = (result) => nulList(result.stdout).filter((path) => isCodeFile(path, docPaths));
  const isListed = diff.status === 0 && others.status === 0;
  const files = isListed ? { tracked: codeOf(diff), untracked: codeOf(others) } : null;
  return { files, reason: isLate ? LATE_LISTING : void 0 };
};
var readFingerprint = (root, base) => {
  if (!isCommitId(base)) return failed();
  const { files, reason } = changedCode(root, base);
  if (!files) return failed(reason);
  const tracked = contentHashes(root, files.tracked);
  const untracked = contentHashes(root, files.untracked);
  if (tracked.hashes && untracked.hashes) {
    return { fingerprint: { tracked: tracked.hashes, untracked: untracked.hashes } };
  }
  const isSlow = tracked.hasTimedOut || untracked.hasTimedOut;
  return failed(isSlow ? LATE_HASHING : reason);
};
var codeFingerprint = (root, base) => readFingerprint(root, base).fingerprint;

// src/gate/io/review-records.ts
import { rmSync } from "node:fs";
var CODE_REVIEW = /^\.phaseproof\/reviews\/phase-(\d{1,3})-code\.md$/;
var DOCS_REVIEW = /^\.phaseproof\/reviews\/phase-(\d{1,3})-docs\.md$/;
var reviewRecordFile = (root, phase) => ppPath(root, "runs", `phase-${phase}-code-review.json`);
var docsRecordFile = (root, phase) => ppPath(root, "runs", `phase-${phase}-docs-review.json`);
var baseOf = (approval) => {
  if (!isRecord(approval)) return null;
  return approval["base"] ?? approval["head"] ?? null;
};
var savedReview = (root, file, pattern) => {
  const path = toProjectPath(root, String(file ?? ""));
  const phase = path ? pattern.exec(path)?.[1] : void 0;
  return phase !== void 0 && isActive(root) ? phase : null;
};
var shortened = (base) => {
  if (typeof base === "string" || Array.isArray(base)) return `${base.slice(0, 12)}`;
  throw new TypeError("the approval base is not text");
};
var recordReview = (root, file, seen = null) => {
  const phase = savedReview(root, file, CODE_REVIEW);
  if (phase === null) return false;
  const text2 = readText(reviewFile(root, phase, "code"));
  const base = baseOf(loadApproval(root, phase));
  if (!text2 || !base) return false;
  const review = sha256(text2);
  rmSync(reviewRecordFile(root, phase), { force: true });
  const fingerprint = seen ?? codeFingerprint(root, base);
  const record = { phase, recordedAt: (/* @__PURE__ */ new Date()).toISOString(), base, review };
  const written = fingerprint ? { ...record, fingerprint } : {
    ...record,
    error: `git could not list the code that differs from the approval's base ${shortened(base)}`
  };
  writeJson(reviewRecordFile(root, phase), written);
  return Boolean(fingerprint);
};
var recordDocsReview = (root, file) => {
  const phase = savedReview(root, file, DOCS_REVIEW);
  if (phase === null) return false;
  const text2 = readText(reviewFile(root, phase, "docs"));
  const fingerprint = scopeHash(root, phase);
  if (!text2 || !fingerprint) return false;
  const record = { phase, recordedAt: (/* @__PURE__ */ new Date()).toISOString(), review: sha256(text2), fingerprint };
  writeJson(docsRecordFile(root, phase), record);
  return true;
};

// src/gate/io/repo.ts
import { spawnSync as spawnSync2 } from "node:child_process";

// src/gate/blobs.ts
var readOne = (output, { next, hashes }, path) => {
  const lineEnd = output.indexOf(10, next);
  if (lineEnd < 0) return { next: output.length, hashes };
  const [, type, size] = output.subarray(next, lineEnd).toString("utf8").split(" ");
  const start = lineEnd + 1;
  if (type !== "blob") return { next: start, hashes };
  hashes.set(path, sha256(output.subarray(start, start + Number(size))));
  return { next: start + Number(size) + 1, hashes };
};
var blobHashes = (output, paths) => paths.reduce((read6, path) => readOne(output, read6, path), { next: 0, hashes: /* @__PURE__ */ new Map() }).hashes;

// src/gate/snapshot.ts
var isSame = (before, now) => {
  if (before["kind"] !== now["kind"]) return false;
  if (before["kind"] === "link") return before["target"] === now["target"];
  if (before["kind"] !== "file") return true;
  if (before["hash"] !== void 0 && now["hash"] !== void 0) {
    return before["hash"] === now["hash"];
  }
  return before["size"] === now["size"] && before["mtime"] === now["mtime"];
};
var recordedEntry = (entry) => {
  if (entry === null || entry === void 0) throw new TypeError("a snapshot entry is empty");
  const fields = isRecord(entry) ? entry : {};
  return [fields["rel"], fields];
};
var codePaths = ({ prefix }, docPaths, topPaths) => {
  const inProject = topPaths.filter((path) => path.startsWith(prefix)).map((path) => path.slice(prefix.length).replace(/\/$/, ""));
  return [...new Set(inProject)].filter(
    (path) => path && !inStateDir(path) && !isDoc(path, docPaths)
  );
};
var MAX_HASHED_BYTES = 1024 * 1024;
var MAX_HASHED_TOTAL = 64 * 1024 * 1024;
var spend = ({ left, chosen }, { path, size }) => {
  if (size > MAX_HASHED_BYTES || left < size) return { left, chosen };
  chosen.add(path);
  return { left: left - size, chosen };
};
var withinBudget = (files, total) => files.reduce(spend, { left: total, chosen: /* @__PURE__ */ new Set() }).chosen;
var SNAPSHOT_TTL_MS = 24 * 60 * 60 * 1e3;
var snapshotName = (projectHash, id) => `${projectHash.slice(0, 12)}-${String(id).replace(/[^\w.-]/g, "_")}.json`;

// src/gate/io/repo.ts
var MAX_OUTPUT_BYTES2 = 256 * 1024 * 1024;
var git2 = (cwd, args, input) => spawnSync2("git", ["--no-optional-locks", "--literal-pathspecs", ...args], {
  cwd,
  input,
  encoding: "buffer",
  maxBuffer: MAX_OUTPUT_BYTES2
});
var text = (result) => result.stdout.toString("utf8");
var gitPath = (root) => {
  const result = git2(root, ["rev-parse", "--git-path", "phaseproof"]);
  return result.status === 0 ? text(result).trim() : null;
};
var readRepo = (root) => {
  const result = git2(root, ["rev-parse", "--show-toplevel", "--show-prefix"]);
  if (result.status !== 0) return null;
  const [top = "", prefix = ""] = text(result).split("\n");
  const head = git2(root, ["rev-parse", "-q", "--verify", "HEAD"]);
  return { top, prefix, head: head.status === 0 ? text(head).trim() : null };
};
var changedPaths = (root, repo, docPaths) => {
  const args = ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--", "."];
  const result = git2(root, args);
  if (result.status !== 0) return null;
  const paths = codePaths(repo, docPaths, statusPaths(text(result)));
  return paths.filter((path) => simZone(root, path) !== "open");
};
var emptyTree = (root) => {
  const result = git2(root, ["hash-object", "-t", "tree", "--stdin"], Buffer.alloc(0));
  return result.status === 0 ? text(result).trim() : null;
};
var committedCode = (root, repo, { docPaths, from }) => {
  if (!repo.head) return [];
  const base = from ?? emptyTree(root);
  if (!base) return [];
  const args = ["diff", "--name-only", "--no-renames", "-z", String(base), repo.head];
  const result = git2(repo.top, args);
  return result.status === 0 ? codePaths(repo, docPaths, nulList(text(result))) : [];
};
var headHashes = (repo, paths) => {
  if (!repo.head || !paths.length) return /* @__PURE__ */ new Map();
  const names = paths.map((path) => `${repo.head}:${repo.prefix}${String(path)}`);
  const result = git2(repo.top, ["cat-file", "--batch"], Buffer.from(`${names.join("\n")}
`));
  return result.status === 0 ? blobHashes(result.stdout, paths) : /* @__PURE__ */ new Map();
};

// src/gate/io/snapshot.ts
import {
  existsSync as existsSync3,
  lstatSync as lstatSync7,
  mkdirSync as mkdirSync2,
  readdirSync as readdirSync4,
  renameSync,
  rmSync as rmSync2,
  writeFileSync as writeFileSync2
} from "node:fs";
import { join as join10, resolve as resolve3 } from "node:path";

// src/gate/io/describe.ts
import { lstatSync as lstatSync6, readFileSync as readFileSync3, readlinkSync as readlinkSync4 } from "node:fs";
import { join as join9 } from "node:path";
var look = (root, path) => {
  if (typeof path !== "string") return { path, entry: { rel: path, kind: "gone" } };
  const file = join9(root, path);
  const found = attempt(() => lstatSync6(file));
  if (!found.ok) return { path, entry: { rel: path, kind: "gone" } };
  const stats = found.value;
  if (stats.isSymbolicLink()) {
    return { path, entry: { rel: path, kind: "link", target: readlinkSync4(file) } };
  }
  if (!stats.isFile()) return { path, entry: { rel: path, kind: "other" } };
  const { size, mtimeMs: mtime } = stats;
  return { path, entry: { rel: path, kind: "file", size, mtime } };
};
var hashed = (root, entry) => {
  const read6 = attempt(() => sha256(readFileSync3(join9(root, entry.rel))));
  return read6.ok ? { rel: entry.rel, kind: "file", hash: read6.value } : entry;
};
var describeFiles = (root, paths, { total, wantsHash }) => {
  const looked = paths.map((path) => look(root, path));
  const candidates = looked.flatMap(
    ({ entry }) => entry.kind === "file" && "size" in entry && wantsHash(entry.rel) ? [{ path: entry.rel, size: entry.size }] : []
  );
  const chosen = total === null ? /* @__PURE__ */ new Set() : withinBudget(candidates, total);
  return looked.map(
    ({ entry }) => entry.kind === "file" && chosen.has(entry.rel) ? hashed(root, entry) : entry
  );
};

// src/gate/io/snapshot.ts
var isRealFolder = (path) => readOrDefault(() => {
  const stats = lstatSync7(path);
  return stats.isDirectory() && !stats.isSymbolicLink();
}, false);
var isLink = (path) => readOrDefault(() => lstatSync7(path).isSymbolicLink(), false);
var storeDir = (root) => {
  const path = gitPath(root);
  if (path === null) return null;
  const folder = resolve3(root, path);
  if (existsSync3(folder) || isLink(folder)) return isRealFolder(folder) ? folder : null;
  return folder;
};
var snapshotFile = (folder, root, id) => join10(folder, snapshotName(sha256(resolve3(root)), id));

// src/gate/io/verify.ts
import { rmSync as rmSync3 } from "node:fs";
var hasHash = (entry) => entry?.["hash"] !== void 0;
var differs = (before, path, now) => {
  const recorded = before.get(path);
  return !recorded || !isSame(recorded, now);
};
var changedSince = (root, before, after) => {
  const paths = [...after.paths].sort();
  const known = paths.filter((path) => before.has(path));
  const wantsHash = (path) => hasHash(before.get(path));
  const now = describeFiles(root, known, { total: after.total, wantsHash });
  const byPath = new Map(now.map((entry) => [entry.rel, entry]));
  return paths.filter((path) => {
    const entry = byPath.get(path);
    return !entry || differs(before, path, entry);
  });
};
var goneSince = (root, before, paths) => {
  const now = new Set(paths);
  return [...before.keys()].filter((path) => {
    if (now.has(path)) return false;
    const wantsHash = () => hasHash(before.get(path));
    const [entry] = describeFiles(root, [path], { total: MAX_HASHED_TOTAL, wantsHash });
    return entry !== void 0 && differs(before, path, entry);
  });
};
var discardedSince = (repo, before, gone) => {
  const inHead = headHashes(
    repo,
    gone.filter((path) => hasHash(before.get(path)))
  );
  return gone.filter((path) => inHead.get(path) !== before.get(path)?.["hash"]).sort();
};
var docPathsOf = (root, { docPaths }) => Array.isArray(docPaths) ? docPaths : loadConfig(root).docPaths;
var reported = (changes) => {
  const { changed, committed, discarded } = changes;
  return changed.length || committed.length || discarded.length ? changes : null;
};
var compare = (root, record, entries2) => {
  const repo = readRepo(root);
  if (!repo) return null;
  const { head, hash } = record;
  const docPaths = docPathsOf(root, record);
  const isMoved = head !== repo.head;
  const committed = isMoved ? committedCode(root, repo, { docPaths, from: head }) : [];
  const paths = changedPaths(root, repo, docPaths) ?? [];
  const before = new Map(entries2.map(recordedEntry));
  const total = hash !== false ? MAX_HASHED_TOTAL : null;
  const changed = changedSince(root, before, { paths, total });
  const discarded = discardedSince(repo, before, goneSince(root, before, paths));
  const overwritten = changed.filter((path) => before.has(path));
  return reported({ changed, committed, discarded, overwritten });
};
var verify = (root, id) => {
  const folder = storeDir(root);
  if (!folder) return null;
  const file = snapshotFile(folder, root, id);
  if (isLink(file)) return null;
  const record = readOrDefault(() => loadJson(file), null);
  try {
    const entries2 = isRecord(record) ? record["entries"] : null;
    return isRecord(record) && Array.isArray(entries2) ? compare(root, record, entries2) : null;
  } finally {
    rmSync3(file, { force: true });
  }
};

// src/gate/io/closed.ts
import { existsSync as existsSync4 } from "node:fs";
var staleScope = (root, phase) => {
  const approval = readSettings(approvalFile(root, phase), {});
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
  if (existsSync4(gateFile(root, phase))) return { kind: "gate-passed", facts: { phase } };
  return null;
};
var closedState = (root) => {
  const phase = currentPhase(root);
  if (!phase) return { kind: "no-phase", facts: {} };
  if (!existsSync4(approvalFile(root, phase))) return { kind: "not-approved", facts: { phase } };
  if (!loadApproval(root, phase)) return { kind: "approval-damaged", facts: { phase } };
  if (existsSync4(blockFile(root, phase))) return { kind: "blocked", facts: { phase } };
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

// src/reviews/io/history.ts
import { appendFileSync, mkdirSync as mkdirSync3 } from "node:fs";
import { dirname as dirname4 } from "node:path";

// src/reviews/history.ts
var KINDS = ["docs", "code", "design"];
var REVIEWER_OF = {
  docs: "doc-reviewer",
  code: "code-reviewer",
  design: "design-reviewer"
};
var countOf = (blockers) => typeof blockers === "number" && Number.isInteger(blockers) && blockers >= 0 ? blockers : 0;
var entryIn = (line) => {
  const entry = readOrDefault(() => parseJson(line), null);
  if (!isRecord(entry)) return null;
  const { phase, kind, verdict, blockers } = entry;
  if (typeof phase !== "string" || !isOneOf(KINDS, kind)) return null;
  if (verdict !== "PASS" && verdict !== "FAIL") return null;
  return { ...entry, phase, kind, verdict, blockers: countOf(blockers) };
};
var entriesIn = (text2) => text2.split("\n").flatMap((line) => entryIn(line) ?? []);

// src/reviews/verdict.ts
var VERDICT = /^\s*VERDICT:\s*(PASS|FAIL)\w*/i;
var TEMPLATE = /^\s*VERDICT:\s*PASS\s*\|\s*FAIL\s*$/i;
var BLOCKER = /^\s*(?:[-*+]|\d+[.)])\s*\[blocker\]/i;
var plain = (line) => line.replace(/\*\*|__|`/g, "");
var reasonOf = (verdicts, blockers) => {
  if (!verdicts.length) return "no VERDICT line";
  if (verdicts.includes("FAIL")) return "verdict is FAIL";
  return blockers ? `PASS with ${blockers} open blocker(s)` : "pass";
};
var parseVerdict = (text2) => {
  if (typeof text2 !== "string" || !text2.trim()) {
    return { pass: false, reason: "no review report", blockers: [] };
  }
  const lines = text2.split(/\r?\n/);
  const blockers = lines.filter((line) => BLOCKER.test(plain(line)));
  const verdicts = lines.map(plain).filter((line) => !TEMPLATE.test(line)).flatMap((line) => VERDICT.exec(line)?.[1]?.toUpperCase() ?? []);
  const reason = reasonOf(verdicts, blockers.length);
  return { pass: reason === "pass", reason, blockers };
};

// src/reviews/io/history.ts
var REVIEW = /^\.phaseproof\/reviews\/phase-(\d{1,3})-(docs|code|design)\.md$/;
var historyFile = (root) => ppPath(root, "runs", "reviews.jsonl");
var readHistory = (root) => entriesIn(readText(historyFile(root)) ?? "");
var savedReview2 = (root, file) => {
  const path = toProjectPath(root, String(file ?? ""));
  const found = path ? REVIEW.exec(path) : null;
  if (!found || !isActive(root)) return null;
  const [, phase = "", kind] = found;
  return padPhase(phase) === phase && isOneOf(KINDS, kind) ? { phase, kind } : null;
};
var append = (root, entry) => {
  mkdirSync3(dirname4(historyFile(root)), { recursive: true });
  const existing = readText(historyFile(root)) ?? "";
  const gap = existing && !existing.endsWith("\n") ? "\n" : "";
  appendFileSync(historyFile(root), `${gap}${JSON.stringify(entry)}
`);
};
var recordHistory = (root, file) => {
  const saved = savedReview2(root, file);
  if (!saved) return false;
  const { phase, kind } = saved;
  const text2 = readText(ppPath(root, "reviews", `phase-${phase}-${kind}.md`));
  if (!text2 || !text2.trim()) return false;
  const review = sha256(text2);
  const isSame2 = (entry) => entry.review === review && entry.phase === phase && entry.kind === kind;
  if (readHistory(root).some(isSame2)) return false;
  const { pass, blockers } = parseVerdict(text2);
  const verdict = pass ? "PASS" : "FAIL";
  const at = (/* @__PURE__ */ new Date()).toISOString();
  const applied = appliedFor(root, REVIEWER_OF[kind], phase);
  append(root, { phase, kind, verdict, blockers: blockers.length, at, review, ...applied });
  return true;
};

// src/hosts/antigravity.ts
var antigravity_exports = {};
__export(antigravity_exports, {
  answer: () => answer2,
  name: () => name2,
  read: () => read2
});

// src/hosts/call.ts
import { resolve as resolve4, isAbsolute as isAbsolute2 } from "node:path";
var fieldsOf = (value) => {
  if (value === null || value === void 0) throw new TypeError("the hook message is empty");
  return isRecord(value) ? value : {};
};
var parseMessage = (raw2) => {
  const input = parseJson(raw2);
  return { input, fields: fieldsOf(input) };
};
var folderOf = (cwd) => {
  if (typeof cwd === "string") return cwd;
  throw new TypeError("the hook message names no folder to read the path from");
};
var fileAt = (cwd, path) => typeof cwd !== "string" && isAbsolute2(path) ? resolve4(path) : resolve4(folderOf(cwd ?? "."), path);

// src/hosts/codex.ts
var codex_exports = {};
__export(codex_exports, {
  answer: () => answer,
  name: () => name,
  patchPaths: () => patchPaths,
  phrase: () => phrase,
  read: () => read
});
var name = "codex";
var EDGE = /^[\s\u0085]+|(?<![\s\u0085])[\s\u0085]+$/g;
var BEGIN = /^(?:(?![\n\r\u2028\u2029])[\s\u0085])*\*\*\* Begin Patch/m;
var HEADER = /^\*\*\* (Add File|Update File|Delete File|Move to):(?:[ \t](.*))?$/;
var FRAME = /^\*\*\* (Begin Patch|End Patch|End of File)\s*$/;
var pathIn = (line) => {
  const bare = line.replace(EDGE, "");
  if (FRAME.test(bare)) return "";
  return (HEADER.exec(bare)?.[2] ?? "").replace(EDGE, "");
};
var patchPaths = (text2) => {
  if (typeof text2 !== "string") return null;
  const paths = text2.split(/\r?\n/).map(pathIn).filter(Boolean);
  return paths.length && BEGIN.test(text2) ? paths : null;
};
var read = (raw2) => {
  const { input, fields } = parseMessage(raw2);
  const toolInput = fields["tool_input"] ?? {};
  const toolName = fields["tool_name"];
  const { hook_event_name: event, cwd, tool_use_id: id } = fields;
  const base = { event, cwd, id, toolName, toolInput, input };
  if (toolName === "apply_patch") {
    const paths = patchPaths(fieldsOf(toolInput)["command"]);
    const files = (paths ?? []).map((path) => fileAt(cwd, path));
    return { ...base, tool: "write", paths: files, unreadable: paths === null };
  }
  if (toolName !== "Bash") return { ...base, tool: null };
  const command2 = String(fieldsOf(toolInput)["command"] ?? "");
  return { ...base, tool: "shell", command: command2, background: false };
};
var say = (text2) => ({ text: text2, code: 0 });
var phrase = (text2) => String(text2).replace(/\/phaseproof:(approve|allow|install|uninstall)\b/g, "phaseproof $1").replace(/\/phaseproof:([a-z]+)\b/g, "$$phaseproof-$1").replace(/Use the Read tool to look at them/g, "Ask the owner to look at them").replace(/\bthe Read tool\b/g, "an editor").replace(/the Write or Edit tool/g, "the file tool of the session").replace(/Claude was asked to stop/g, "The agent was asked to stop");
var answer = (decision) => {
  if (decision?.kind === "deny") {
    const reason = phrase(decision.reason);
    const output = { permissionDecision: "deny", permissionDecisionReason: reason };
    return say(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", ...output } }));
  }
  if (decision?.kind !== "report") return say("");
  const { notice, message } = decision;
  const systemMessage = phrase(notice);
  return say(JSON.stringify({ systemMessage, decision: "block", reason: phrase(message) }));
};

// src/hosts/neutral.ts
var say2 = (text2, code = 0, err = "") => ({ text: text2, code, err });
var objectOr = (value) => isRecord(value) ? value : {};
var parseArgs = (value) => {
  if (typeof value !== "string") return { args: objectOr(value), text: null };
  const parsed = attempt(() => parseJson(value));
  return parsed.ok ? { args: objectOr(parsed.value), text: null } : { args: {}, text: value };
};
var isText = (value) => typeof value === "string" && Boolean(value.trim());
var strings = (values) => values.flat().filter(isText);
var isStrings = (value) => typeof value === "string" || Array.isArray(value) && value.every((item) => typeof item === "string");
var headerPaths = (text2) => {
  const readings = [text2, text2.replaceAll("\\n", "\n")];
  return [...new Set(readings.flatMap((one) => patchPaths(`*** Begin Patch
${one}`) ?? []))];
};
var isFramedAndEmpty = (patch) => /\*\*\* Begin Patch/.test(patch) && !headerPaths(patch).length;
var patchCall = ({ args, text: text2 }, tools) => {
  const { paths, patchKeys = ["input", "patch", "command"] } = tools;
  const known = [...patchKeys, ...paths];
  const isOdd = Object.entries(args).some(
    ([key, value]) => !known.includes(key) || !isStrings(value)
  );
  const patches = [...patchKeys.map((key) => args[key]), text2].filter(isText);
  const found = [...patches.flatMap(headerPaths), ...strings(paths.map((key) => args[key]))];
  const isFramed = patches.some(isFramedAndEmpty);
  return { found, unreadable: isOdd || isFramed || !found.length };
};
var isNested = (value) => Boolean(value) && typeof value === "object" && !isStrings(value);
var fileCall = ({ args }, { paths }) => {
  const found = strings(paths.map((key) => args[key]));
  return { found, unreadable: !found.length || Object.values(args).some(isNested) };
};
var plainCall = ({ args }, { paths }) => {
  const found = strings(paths.map((key) => args[key]));
  return { found, unreadable: !found.length };
};
var readerFor = (toolName, { files, patches = [], careful = [] }) => {
  const names = (list2) => list2.some((name6) => name6 === toolName);
  if (names(patches)) return patchCall;
  if (names(careful)) return fileCall;
  return names(files) ? plainCall : null;
};
var neutral = (input, { toolName, rawArgs }, tools) => {
  const parsed = parseArgs(rawArgs);
  const fields = fieldsOf(input);
  const event = fields["hook_event_name"] ?? fields["hookEventName"];
  const base = { event, cwd: fields["cwd"], toolName, toolInput: parsed.args, input };
  if (tools.shells.some((name6) => name6 === toolName)) {
    const [command2 = ""] = strings(tools.commands.map((key) => parsed.args[key]));
    return { ...base, tool: "shell", command: command2, background: false };
  }
  const reader = readerFor(toolName, tools);
  if (!reader) return { ...base, tool: null };
  const { found, unreadable: unreadable2 } = reader(parsed, tools);
  const paths = found.map((path) => fileAt(fields["cwd"], path));
  return { ...base, tool: "write", paths, unreadable: unreadable2 };
};

// src/hosts/antigravity.ts
var name2 = "antigravity";
var TOOLS = {
  files: ["write_file", "edit_file"],
  shells: ["run_command"],
  paths: ["Path", "TargetFile"],
  commands: ["CommandLine"]
};
var read2 = (raw2) => {
  const { input, fields } = parseMessage(raw2);
  const call = fieldsOf(fields["toolCall"] ?? {});
  return neutral(input, { toolName: call["name"], rawArgs: call["args"] }, TOOLS);
};
var answer2 = (decision) => {
  const output = decision?.kind === "deny" ? { decision: "deny", reason: phrase(decision.reason) } : { decision: "allow" };
  return say2(JSON.stringify(output));
};

// src/hosts/claude.ts
var claude_exports = {};
__export(claude_exports, {
  answer: () => answer3,
  name: () => name3,
  read: () => read3
});
var name3 = "claude";
var FILE_TOOLS = /* @__PURE__ */ new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);
var AGENT_TOOLS = /* @__PURE__ */ new Set(["Agent", "Task"]);
var read3 = (raw2) => {
  const { input, fields } = parseMessage(raw2);
  const toolInput = fields["tool_input"] ?? {};
  const given = fieldsOf(toolInput);
  const toolName = fields["tool_name"];
  const { hook_event_name: event, cwd, tool_use_id: id } = fields;
  const base = { event, cwd, id, toolName, toolInput, input };
  if (AGENT_TOOLS.has(toolName)) return { ...base, tool: "agent" };
  if (toolName === "Bash") {
    const command2 = String(given["command"] ?? "");
    return { ...base, tool: "shell", command: command2, background: Boolean(given["run_in_background"]) };
  }
  if (!FILE_TOOLS.has(toolName)) return { ...base, tool: null };
  const file = given["file_path"] ?? given["notebook_path"];
  return { ...base, tool: "write", paths: file ? [String(file)] : [] };
};
var say3 = (text2) => ({ text: text2, code: 0 });
var beforeTool = (output) => say3(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", ...output } }));
var report = ({ message, notice, failure }) => {
  if (!failure) {
    return say3(JSON.stringify({ systemMessage: notice, decision: "block", reason: message }));
  }
  const output = { hookEventName: "PostToolUseFailure", additionalContext: message };
  return say3(JSON.stringify({ systemMessage: notice, hookSpecificOutput: output }));
};
var answer3 = (decision) => {
  switch (decision?.kind) {
    case "deny":
      return beforeTool({
        permissionDecision: "deny",
        permissionDecisionReason: decision.reason
      });
    case "context":
      return beforeTool({ additionalContext: decision.text });
    case "update":
      return beforeTool({ updatedInput: decision.input });
    case "report":
      return report(decision);
    case void 0:
    default:
      return say3("");
  }
};

// src/hosts/copilot.ts
var copilot_exports = {};
__export(copilot_exports, {
  answer: () => answer4,
  name: () => name4,
  read: () => read4
});
var name4 = "copilot";
var TOOLS2 = {
  files: ["Write", "Edit", "MultiEdit"],
  careful: ["create", "edit", "str_replace_editor"],
  patches: ["apply_patch"],
  shells: ["bash", "powershell", "Bash"],
  paths: ["path", "file_path", "filePath", "paths"],
  commands: ["command"]
};
var EDITOR_WRITES = /* @__PURE__ */ new Set([
  "create",
  "str_replace",
  "insert",
  "undo_edit"
]);
var read4 = (raw2) => {
  const { input, fields } = parseMessage(raw2);
  const toolName = fields["toolName"] ?? fields["tool_name"];
  const rawArgs = fields["toolArgs"] ?? fields["tool_input"];
  const call = neutral(input, { toolName, rawArgs }, TOOLS2);
  const isEditor = call.toolName === "str_replace_editor";
  const command2 = isEditor ? fieldsOf(call.toolInput)["command"] : void 0;
  if (command2 === "view") return { ...call, tool: null };
  if (command2 === void 0 || EDITOR_WRITES.has(command2)) return call;
  return call.tool === "write" ? { ...call, unreadable: true } : call;
};
var answer4 = (decision) => {
  if (decision?.kind !== "deny") return say2("");
  const reason = phrase(decision.reason);
  const output = { permissionDecision: "deny", permissionDecisionReason: reason };
  return say2(JSON.stringify(output), 2, reason);
};

// src/hosts/gemini.ts
var gemini_exports = {};
__export(gemini_exports, {
  answer: () => answer5,
  name: () => name5,
  read: () => read5
});
var name5 = "gemini";
var TOOLS3 = {
  files: ["write_file", "replace"],
  shells: ["run_shell_command"],
  paths: ["file_path", "path", "absolute_path"],
  commands: ["command"]
};
var read5 = (raw2) => {
  const { input, fields } = parseMessage(raw2);
  return neutral(input, { toolName: fields["tool_name"], rawArgs: fields["tool_input"] }, TOOLS3);
};
var answer5 = (decision) => decision?.kind === "deny" ? say2("", 2, phrase(decision.reason)) : say2("");

// src/hosts/notice-colour.ts
var showsColour = (host, env) => host === "claude" && env["CLAUDE_CODE_ENTRYPOINT"] === "cli" && !env["NO_COLOR"] && env["TERM"] !== "dumb";
var NAME2 = "phaseproof:";
var REST = ". phaseproof did not touch any file.";
var brand = (text2) => `\x1B[1;32m${text2}\x1B[22;39m`;
var warning = (text2) => `\x1B[33m${text2}\x1B[39m`;
var coloured = (notice) => {
  const end = notice.lastIndexOf(REST);
  if (!notice.startsWith(NAME2) || end === -1) return notice;
  return `${brand(NAME2)}${warning(notice.slice(NAME2.length, end))}${notice.slice(end)}`;
};
var colourNotice = (notice, host, env) => showsColour(host, env) ? coloured(notice) : notice;

// src/hosts/report-words.ts
var SHOWN = 10;
var list = (files) => firstFew(files, SHOWN);
var sentence = (files, say4) => files?.length ? [say4(list(files))] : [];
var shortened2 = (reason) => {
  const [first = ""] = reason.replace(/^phaseproof: /, "").split(/\.\s/);
  return `${first.replace(/\.$/, "")}.`;
};
var describeViolation = (phaseReason, { changed, committed, discarded, overwritten }, what = "shell command") => [
  ...sentence(
    changed,
    (names) => `phaseproof: code changed during that ${what} while code is closed: ${names}.`
  ),
  ...sentence(
    overwritten,
    (names) => `phaseproof: these files already had the owner's uncommitted changes, and the command overwrote them: ${names}.`
  ),
  ...sentence(
    discarded,
    (names) => `phaseproof: uncommitted changes that existed before the command are gone now: ${names}.`
  ),
  ...sentence(
    committed,
    (names) => `phaseproof: HEAD moved during that command (commit, reset or checkout), and the code it points to differs from before: ${names}.`
  ),
  'phaseproof did not touch any file. Do not modify, restore, move or delete these files, and do not run git checkout, restore, reset, stash or clean to "fix" this.',
  "Stop, tell the owner exactly what you ran, and wait for their decision.",
  `Code is closed because ${shortened2(phaseReason)}`
].join(" ");
var ownerNotice = ({ changed, committed, discarded, overwritten = [] }, what = "shell command") => {
  const plain2 = changed.filter((path) => !overwritten.includes(path));
  const parts = [
    ...sentence(plain2, (names) => `changed ${names}`),
    ...sentence(overwritten, (names) => `overwrote your uncommitted changes in ${names}`),
    ...sentence(discarded, (names) => `wiped your uncommitted changes in ${names}`),
    ...sentence(committed, (names) => `moved HEAD, so the committed code in ${names} is different`)
  ];
  return `phaseproof: while the phase is closed, a ${what} ${parts.join("; ")}. phaseproof did not touch any file. Claude was asked to stop and wait for you.`;
};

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
  "approval-damaged": ({ phase }) => `.phaseproof/approvals/phase-${phase}.json cannot be read, so code stays closed. The owner puts the file back as it was, or runs /phaseproof:approve ${phase} again, and then only later changes are compared.`,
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
var outsideTouches = ({ path, phase, isQuick }) => {
  const next = isQuick ? `runs /phaseproof:approve ${phase} --quick again` : `gets the docs reviewed again, then runs /phaseproof:approve ${phase}`;
  return `${path} is not covered by the **Touches:** line in the scope of phase ${phase}, so it is not changed. If this file depends on the change, or the change cannot work without it, stop and tell the owner, who adds it to scope.md and ${next}.`;
};
var CALL_WORDS = {
  "outside-touches": outsideTouches,
  "record-command": () => "gate, approval, check and state records belong to the phaseproof script: a command that names them is refused, even one that only reads. Use the Read tool to look at them.",
  "reviews-command": () => "every file in .phaseproof/reviews/ belongs to the phaseproof script here: a command that names that folder is refused. `phaseproof review` prints the verdict and the blockers.",
  "online-command": ({ typed }) => `${typed} belongs to the owner: it sends real requests with real keys. Ask them to type \`phaseproof ${typed}\` in their own terminal.`,
  "owner-command": ownerCommand,
  "too-long": () => "judging this call took too long, so it is refused. Make the command or the patch smaller. If it is an ordinary one, the owner runs /phaseproof:doctor.",
  unreadable,
  "record-file": ({ path }) => `${path} is written by the phaseproof script, not by hand.`,
  "hook-config": ({ path }) => `${path} holds the hook phaseproof installed. The owner changes it with phaseproof uninstall and install, not the agent.`,
  "locked-test": ({ path, phase }) => `${path} is a locked test of phase ${phase}: it was approved with the scope and stays as it is. If it is wrong, stop and tell the owner; they edit it themselves and approve again.`,
  "signed-file": ({ path, phase }) => `${path} is signed with phase ${phase}, which needs proof: the simulation was approved with the scope and stays as it is. If it is wrong, stop and tell the owner; they approve again after the change.`
};
var WORDS = { ...CLOSED_WORDS, ...CALL_WORDS };
var sentence2 = ({ kind, facts }, host = "claude") => WORDS[kind](facts, host);

// src/hosts/index.ts
var HOSTS = { claude: claude_exports, codex: codex_exports, copilot: copilot_exports, gemini: gemini_exports, antigravity: antigravity_exports };
var hostArg = (argv) => {
  const at = argv.indexOf("--host");
  return at === -1 ? "claude" : argv[at + 1];
};

// src/hosts/io/judge.ts
var CLOSED_MS = 3e3;
var closedWords = (root) => {
  const closed = closedState(root);
  return closed ? sentence2(closed) : null;
};
var closedReason = (root) => withinTime(CLOSED_MS, () => closedWords(root), "it took too long to tell whether code is open.");

// src/cli/adapter.ts
var ADAPTERS = HOSTS;
var adapterFor = (host) => ADAPTERS[host];

// src/cli/io/post-tool.ts
var FILE_TOOLS2 = /* @__PURE__ */ new Set(["Write", "Edit", "MultiEdit"]);
var recordSaved = (root, file) => {
  recordReview(root, file);
  if (hostsOther(root)) recordDocsReview(root, file);
  recordHistory(root, file);
  recordEdit(root, file);
};
var report2 = (adapter, { call, host, root }) => {
  if (call.tool !== "shell" && !(call.tool === "write" && host === "codex")) return "";
  const what = call.tool === "write" ? "patch" : "shell command";
  const result = verify(root, call.id);
  if (!result) return "";
  const reason = isActive(root) && closedReason(root) || "the phase was closed when the command started.";
  const answer6 = adapter.answer({
    kind: "report",
    message: describeViolation(reason, result, what),
    notice: colourNotice(ownerNotice(result, what), host, process.env),
    failure: call.event === "PostToolUseFailure"
  });
  return answer6.text;
};
var folderFrom = (call, host, projectDir) => {
  const known = host === "claude" ? projectDir || process.env["CLAUDE_PROJECT_DIR"] : projectDir;
  return known || call.cwd;
};
var afterCall = (adapter, host, { raw: raw2, projectDir }) => {
  const call = adapter.read(raw2);
  const from = folderFrom(call, host, projectDir);
  if (typeof from !== "string") return "";
  const root = findRoot(from);
  if (call.tool === "write" && FILE_TOOLS2.has(call.toolName)) {
    recordSaved(root, field(call.toolInput, "file_path"));
    return "";
  }
  return report2(adapter, { call, host, root });
};
var respond = (raw2, projectDir, host = "claude") => {
  const adapter = adapterFor(host);
  if (!adapter) return "";
  return readOrDefault(() => afterCall(adapter, host, { raw: raw2, projectDir }), "");
};

// src/entries/post.ts
var raw = await readAll(process.stdin);
process.stdout.write(respond(raw, void 0, hostArg(process.argv.slice(2))));
