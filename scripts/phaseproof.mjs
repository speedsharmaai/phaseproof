// Built from src/entries/phaseproof.ts by `node tooling/build.ts`. Change the source, not this file.

// src/closing/refusal.ts
var Refusal = class extends Error {
};
var refuse = (message3) => {
  throw new Refusal(message3);
};

// src/closing/words.ts
var listed = (paths2, max = 10) => {
  const more = paths2.length > max ? ` and ${paths2.length - max} more` : "";
  return `${paths2.slice(0, max).join(", ")}${more}`;
};
var indent = (text) => text.split("\n").map((line) => `      ${line}`).join("\n");
var checkLine = ({ code, cmd, ms, tail: tail3 }) => {
  const failed3 = code !== 0 && tail3 ? `
${indent(tail3)}` : "";
  return `  ${code === 0 ? "ok  " : "FAIL"} ${cmd} (${ms} ms)${failed3}`;
};
var describe = (results) => results.map(checkLine).join("\n");

// src/closing/io/approve.ts
import { existsSync as existsSync13, rmSync as rmSync4 } from "node:fs";

// src/kernel/fields.ts
var setField = (target, key, value2) => {
  Reflect.set(target, key, value2);
};

// src/kernel/hashing.ts
import { createHash } from "node:crypto";
var sha256 = (data) => createHash("sha256").update(data).digest("hex");

// src/kernel/json.ts
var parseJson = (text) => JSON.parse(text);
var isRecord = (value2) => Boolean(value2) && typeof value2 === "object" && !Array.isArray(value2);
var canonicalJson = (value2) => {
  if (Array.isArray(value2)) return `[${value2.map(canonicalJson).join(",")}]`;
  if (!isRecord(value2)) return JSON.stringify(value2);
  const pairs2 = Object.keys(value2).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value2[key])}`);
  return `{${pairs2.join(",")}}`;
};
var MAX_LEVELS = 1e3;
var heldIn = (value2) => (value2 !== null && typeof value2 === "object" ? Object.values(value2) : []).filter(
  (held2) => typeof held2 === "object" && held2 !== null
);
var goesDeeper = (level, left) => {
  if (!level.length) return false;
  return left === 0 || goesDeeper(level.flatMap(heldIn), left - 1);
};
var isTooDeep = (value2) => goesDeeper([value2], MAX_LEVELS);
var isOneOf = (values, value2) => values.some((known) => known === value2);

// src/kernel/markdown.ts
var stripComments = (text) => text.replace(/<!--[\s\S]*?(-->|$)/g, "");
var strip = (text, reach) => {
  if (reach === 0) return stripComments(text);
  const half = strip(text, reach - 1);
  return half === text ? half : strip(half, reach - 1);
};
var MAX_READ = 5e7;
var stripUntilStable = (text, reach) => {
  const next2 = strip(text, reach);
  const isEnough = next2 === text || 2 ** reach * text.length > MAX_READ;
  return isEnough ? next2 : stripUntilStable(next2, reach + 1);
};
var visibleText = (markdown) => stripUntilStable(markdown.replace(/\r/g, "").replace(/```[\s\S]*?(```|$)/g, ""), 0);

// src/kernel/paths.ts
import { isAbsolute, parse, sep } from "node:path";

// src/kernel/results.ts
var attempt = (run3) => {
  try {
    return { ok: true, value: run3() };
  } catch (error) {
    return { ok: false, error };
  }
};
var readOrDefault = (read3, fallback) => {
  const result = attempt(read3);
  return result.ok ? result.value : fallback;
};

// src/kernel/paths.ts
var nfc = (text) => text.normalize("NFC");
var foldName = (name2) => nfc(name2).toUpperCase().toLowerCase();
var isBelow = (relativePath) => Boolean(relativePath) && !relativePath.startsWith("..") && !isAbsolute(relativePath);
var SEPARATORS = new RegExp(sep === "/" ? "/" : "\\\\", "g");
var foldersAbove = (full) => {
  const { root: root2 } = parse(full);
  if (full === root2) return [];
  const cuts = [...full.slice(root2.length).matchAll(SEPARATORS)];
  return [root2, ...cuts.map(({ index }) => full.slice(0, root2.length + index))];
};
var ENDS = [
  "ENOENT",
  "ENOTDIR",
  "ELOOP",
  "ENAMETOOLONG",
  "ERR_INVALID_ARG_VALUE"
];
var endsTheWalk = (error) => error instanceof Error && "code" in error && ENDS.includes(String(error.code));
var deepestResolved = (folders2, realOf3) => {
  const found2 = [];
  for (const folder of folders2) {
    const result = attempt(() => realOf3(folder));
    if (result.ok) found2.push({ folder, real: result.value });
    else if (endsTheWalk(result.error)) break;
  }
  return found2.at(-1) ?? null;
};
var toForwardSlashes = (path) => path.split(sep).join("/");

// src/kernel/redaction/ordinary.ts
var SECRET_NAME = /secret|pass|pwd|pswd|bearer|hmac|auth|cred|cookie|sig|salt|private|session|dsn|otp/i;
var SECRET_WORD = /(?:key|token|pin|pw)(?:s|id|ids|code|file|path|value|val|hash|store|pair|str|string|data|num|number|b64|base64|ring|phrase|material|hex|pairs|prod|dev|test|live)?(?:v?\d+)?$/i;
var NAME_PARTS = /[_.-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/;
var ORDINARY = /* @__PURE__ */ new Set([
  "production",
  "development",
  "staging",
  "testing",
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "enabled",
  "disabled",
  "warning",
  "verbose",
  "silent",
  "console"
]);
var isSecretName = (name2) => SECRET_NAME.test(name2) || name2.split(NAME_PARTS).some((part2) => SECRET_WORD.test(part2));
var PLAIN_PROTOCOLS = ["http:", "https:", "redis:", "amqp:", "mongodb:"];
var namesOnlyTheServer = (url) => ![url.username, url.password, url.search, url.hash].some(Boolean) && ["", "/"].includes(url.pathname);
var isLocalAddress = (value2, services) => {
  const url = readOrDefault(() => new URL(value2), null);
  if (!url || !PLAIN_PROTOCOLS.includes(url.protocol)) return false;
  const isHere = services.includes(url.hostname) || url.hostname === "localhost";
  return isHere && namesOnlyTheServer(url);
};
var ordinary = (name2, value2, services = []) => {
  if (isSecretName(name2)) return false;
  return ORDINARY.has(value2) || services.includes(value2) || isLocalAddress(value2, services);
};

// src/kernel/redaction/variants.ts
var MIN_LENGTH = 6;
var ESCAPED_SETS = [/[&<>']/g, /[\u0080-\uffff]/g, /[&<>'\u007f-\uffff]/g];
var hexEscaped = (text, set, isUpper) => text.replace(set, (char) => {
  const hex = char.charCodeAt(0).toString(16).padStart(4, "0");
  return `\\u${isUpper ? hex.toUpperCase() : hex}`;
});
var unicodeForms = (json) => [.../* @__PURE__ */ new Set([json, json.replaceAll('\\"', "\\u0022")])].flatMap((text) => [
  text,
  ...ESCAPED_SETS.flatMap((set) => [false, true].map((upper) => hexEscaped(text, set, upper)))
]);
var jsonForms = (secret) => {
  const json = JSON.stringify(secret).slice(1, -1);
  return [
    json,
    JSON.stringify(json).slice(1, -1),
    json.replaceAll("/", "\\/"),
    ...unicodeForms(json)
  ];
};
var urlForms = (secret) => {
  const url = readOrDefault(() => encodeURIComponent(secret), null);
  return [
    url ?? void 0,
    readOrDefault(() => encodeURI(secret), void 0),
    url?.replaceAll("%20", "+"),
    url?.replace(/%[0-9A-F]{2}/g, (hex) => hex.toLowerCase())
  ];
};
var htmlForm = (secret) => secret.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
var urlSafe = (base64) => base64.replaceAll("+", "-").replaceAll("/", "_").replace(/(?<!=)=+$/, "");
var base64At = (bytes, offset) => {
  const whole2 = Buffer.concat([Buffer.alloc(offset), bytes]).toString("base64");
  const first2 = Math.ceil(offset * 8 / 6);
  const inner = whole2.slice(first2, Math.floor((offset + bytes.length) * 8 / 6));
  const forms = offset === 0 ? [whole2, inner] : [inner];
  return forms.flatMap((form) => [form, urlSafe(form)]);
};
var variants = (secret) => {
  const bytes = Buffer.from(secret, "utf8");
  const forms = [
    secret,
    ...jsonForms(secret),
    ...urlForms(secret),
    htmlForm(secret),
    ...[0, 1, 2].flatMap((offset) => base64At(bytes, offset))
  ];
  const usable = forms.filter((form) => typeof form === "string");
  return [...new Set(usable.filter((form) => form.length >= MIN_LENGTH))];
};

// src/kernel/redaction/spans.ts
var MIN_CUT = 8;
var sizesOf = (values) => {
  const sizes = /* @__PURE__ */ new Map();
  for (const value2 of values) {
    const sized = sizes.get(value2.length) ?? { set: /* @__PURE__ */ new Set(), ends: /* @__PURE__ */ new Set() };
    sized.set.add(value2);
    sized.ends.add(value2.charCodeAt(value2.length - 1));
    sizes.set(value2.length, sized);
  }
  return [...sizes].sort((first2, second) => second[0] - first2[0]);
};
var indexValues = (values) => {
  const byHead = /* @__PURE__ */ new Map();
  for (const value2 of values) {
    const head = value2.slice(0, MIN_LENGTH);
    const group3 = byHead.get(head) ?? [];
    group3.push(value2);
    byHead.set(head, group3);
  }
  return {
    byHead: new Map([...byHead].map(([head, group3]) => [head, sizesOf(group3)])),
    starts: startsOf([...byHead.keys()])
  };
};
var startsOf = (heads) => {
  const firsts = new Set(heads.map((head) => head.charCodeAt(0).toString(16).padStart(4, "0")));
  const first2 = [...firsts].map((code) => `\\u${code}`).join("");
  return new RegExp(`(?=([${first2}][\\s\\S]{${MIN_LENGTH - 1}}))`, "g");
};
var longestAt = ({ text, start: start4 }, sizes) => {
  const hit = sizes?.find(
    ([length, { set, ends }]) => ends.has(text.charCodeAt(start4 + length - 1)) && set.has(text.slice(start4, start4 + length))
  );
  return hit ? hit[0] : 0;
};
var knownSpans = (text, index) => {
  const spans = [];
  for (const { index: start4, 1: head = "" } of text.matchAll(index.starts)) {
    const length = longestAt({ text, start: start4 }, index.byHead.get(head));
    if (length === 0) continue;
    const last = spans.at(-1);
    if (last && start4 < last[1]) spans.splice(-1, 1, [last[0], Math.max(last[1], start4 + length)]);
    else spans.push([start4, start4 + length]);
  }
  return spans;
};
var firstFit = (text, head, fits) => {
  const first2 = text.indexOf(head);
  if (first2 === -1 || fits(first2)) return first2;
  const second = text.indexOf(head, first2 + 1);
  if (second === -1) return second;
  const places = /* @__PURE__ */ new Set([second]);
  for (const at4 of places) {
    if (at4 === -1 || fits(at4)) return at4;
    places.add(text.indexOf(head, at4 + 1));
  }
  return -1;
};
var cutStart = (text, secret, services) => {
  const from = Math.max(0, text.length - secret.length + 1);
  const tail3 = text.slice(from);
  const at4 = firstFit(tail3, secret.slice(0, MIN_CUT), (place) => {
    const begun = tail3.slice(place);
    if (!secret.startsWith(begun)) return false;
    return !begun.includes("://") || !ordinary("", begun, services);
  });
  return at4 === -1 ? null : from + at4;
};
var withCutOff = (spans, text, cut) => {
  const start4 = cut.secrets.reduce(
    (least, secret) => Math.min(least, cutStart(text, secret, cut.services) ?? text.length),
    text.length
  );
  if (start4 === text.length) return spans;
  const before = spans.filter((span) => span[0] < start4);
  const last = before.at(-1);
  if (!last || last[1] <= start4) return [...before, [start4, text.length]];
  return [...before.slice(0, -1), [last[0], text.length]];
};

// src/kernel/redaction/redactor.ts
var HIDDEN = "<redacted>";
var MAX_SECRETS = 2e3;
var MAX_NESTING = 100;
var HEADER_LINE = /\b(authorization|proxy-authorization|x-api-key|x-auth-token|set-cookie|cookie)(["']?[ \t]{0,4}[:=][ \t]{0,4}["']?)((?:bearer|basic|token)[ \t]{1,4})?(?![ \t]|(?:bearer|basic|token)[ \t])([^\s"'<>,][^\r\n"'<>,]{5,})/gi;
var blank = (text, spans) => {
  if (spans.length === 0) return text;
  const parts = spans.map(
    ([start4], at4) => `${text.slice(spans[at4 - 1]?.[1] ?? 0, start4)}${HIDDEN}`
  );
  return `${parts.join("")}${text.slice(spans.at(-1)?.[1])}`;
};
var hider = (secrets, services, hidden) => {
  const usable = secrets.filter((secret) => secret.length >= MIN_LENGTH).slice(0, MAX_SECRETS);
  const index = indexValues(usable.flatMap(variants));
  const known = (text, isCut = true) => {
    const found2 = knownSpans(text, index);
    const spans = isCut ? withCutOff(found2, text, { secrets: usable, services }) : found2;
    hidden(spans);
    return blank(text, spans);
  };
  const clean = (text, isCut) => {
    const searched = known(text, isCut);
    hidden(
      Array.from(searched.matchAll(HEADER_LINE), ({ index: index2, 0: line }) => [
        index2,
        index2 + line.length
      ])
    );
    return searched.replace(HEADER_LINE, `$1$2$3${HIDDEN}`);
  };
  return { known, clean };
};
var cleanValue = ({ known, clean }, item) => {
  if (typeof item === "string") return clean(item, true);
  if (typeof item !== "number") return item;
  const written4 = String(item);
  return written4.length >= MIN_LENGTH && known(written4) !== written4 ? HIDDEN : item;
};
var deepClean = (hide, value2, depth) => {
  if (value2 === null || typeof value2 !== "object") return cleanValue(hide, value2);
  if (depth > MAX_NESTING) return "<too deep>";
  if (Array.isArray(value2)) return value2.map((entry2) => deepClean(hide, entry2, depth + 1));
  const entries2 = Object.entries(value2);
  return Object.fromEntries(
    entries2.map(([key, entry2]) => [hide.known(key), deepClean(hide, entry2, depth + 1)])
  );
};
var makeRedactor = (secrets, services = []) => {
  const stretches = [];
  const hide = hider(secrets, services, (spans) => {
    for (const span of spans) stretches.push(span);
  });
  return {
    text: (text) => hide.clean(text, true),
    whole: (text) => hide.clean(text, false),
    deep: (value2) => deepClean(hide, value2, 0),
    get count() {
      return stretches.length;
    }
  };
};

// src/kernel/stored.ts
var isMissing = (value2) => value2 === null || value2 === void 0;
var field = (value2, key) => {
  if (isMissing(value2)) return void 0;
  const held2 = Object(value2);
  return held2[key];
};
var needed = (value2, key) => {
  if (isMissing(value2)) {
    throw new TypeError(`Cannot read properties of ${value2} (reading '${key}')`);
  }
  return field(value2, key);
};
var listOf = (value2) => {
  if (!Array.isArray(value2)) throw new TypeError("not a list");
  return value2;
};
var textValue = (value2) => {
  if (typeof value2 !== "string") throw new TypeError("not a text");
  return value2;
};
var entriesOf = (value2) => {
  if (isMissing(value2)) throw new TypeError("Cannot convert undefined or null to object");
  return Object.entries(Object(value2));
};

// src/kernel/text.ts
var toLf = (text) => text.replace(/\r\n/g, "\n");
var endWithNewline = (text) => text && !text.endsWith("\n") ? `${text}
` : text;
var UNSAFE = /[\p{Cc}\p{Bidi_Control}\u2028\u2029]/gu;
var printable = (text) => text.replace(UNSAFE, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);

// src/kernel/io/files.ts
import { lstatSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
var refuseSpecial = (file, found2) => {
  if (!found2.isFile() && !found2.isDirectory()) throw new Error(`${file} is not a file`);
};
var readFile = (file, maxBytes = Infinity) => {
  const found2 = statSync(file);
  refuseSpecial(file, found2);
  if (found2.size > maxBytes) throw new Error(`${file} is too long`);
  return readFileSync(file, "utf8");
};
var readText = (file) => readOrDefault(() => readFile(file), null);
var isOver = (file, bytes) => readOrDefault(() => statSync(file).size > bytes, false);
var loadJson = (file, maxBytes = Infinity) => {
  const value2 = parseJson(readFile(file, maxBytes));
  if (isTooDeep(value2)) throw new Error("nested too deep");
  return value2;
};
var readJson = (file, fallback) => readOrDefault(() => loadJson(file), fallback);
var MAX_SETTINGS = 5e6;
var loadSettings = (file) => loadJson(file, MAX_SETTINGS);
var readSettings = (file, fallback) => readOrDefault(() => loadSettings(file), fallback);
var writeText = (file, text) => {
  mkdirSync(dirname(file), { recursive: true });
  const found2 = attempt(() => statSync(file));
  if (found2.ok) refuseSpecial(file, found2.value);
  writeFileSync(file, text);
};
var jsonText = (data) => `${JSON.stringify(data, null, 2)}
`;
var writeJson = (file, data) => writeText(file, jsonText(data));
var isDirectory = (path) => readOrDefault(() => statSync(path).isDirectory(), false);
var canTakeLine = (file) => {
  const found2 = attempt(() => lstatSync(file).isFile());
  if (found2.ok) return found2.value;
  return isRecord(found2.error) && found2.error["code"] === "ENOENT";
};
var ensureLine = (file, line) => {
  if (!canTakeLine(file)) return;
  const text = readText(file) ?? "";
  if (text.split(/\r?\n/).some((existing) => existing.trim() === line)) return;
  writeText(file, `${endWithNewline(text)}${line}
`);
};

// src/kernel/io/git.ts
import { spawnSync } from "node:child_process";
var GIT_TIMEOUT_MS = 2e4;
var readGit = (cwd, args) => {
  const result = spawnSync("git", [...args], { cwd, encoding: "utf8", timeout: GIT_TIMEOUT_MS });
  return result.status === 0 ? result.stdout.trim() : null;
};
var gitHead = (root2) => readGit(root2, ["rev-parse", "HEAD"]);

// src/kernel/io/links.ts
import { lstatSync as lstatSync2, readdirSync, readlinkSync, realpathSync } from "node:fs";
import { basename, dirname as dirname2, join, relative, resolve } from "node:path";
var MAX_LINKS = 40;
var onDisk = (path) => {
  const full = resolve(path);
  const real = readOrDefault(() => realpathSync.native(full), null);
  if (real !== null) return join(real);
  const deepest = deepestResolved(foldersAbove(full), (folder) => realpathSync.native(folder));
  return deepest ? join(deepest.real, full.slice(deepest.folder.length)) : full;
};
var linkTarget = (path) => readOrDefault(() => {
  if (!lstatSync2(path).isSymbolicLink()) return null;
  return resolve(onDisk(dirname2(path)), readlinkSync(path));
}, null);
var followLinks = (path, left) => {
  const target = left > 0 ? linkTarget(path) : null;
  return target === null ? path : followLinks(target, left - 1);
};
var writeTarget = (root2, file) => {
  const end = followLinks(resolve(root2, file), MAX_LINKS);
  return join(onDisk(dirname2(end)), basename(end));
};
var toProjectPath = (root2, file) => {
  const written4 = relative(resolve(root2), resolve(root2, file));
  const found2 = isBelow(written4) ? written4 : relative(onDisk(root2), onDisk(resolve(root2, file)));
  return isBelow(found2) ? toForwardSlashes(found2) : null;
};
var linkedPath = (root2, relativePath) => {
  const parts = relativePath.split("/");
  for (const depth of parts.keys()) {
    const upTo2 = join(root2, ...parts.slice(0, depth + 1));
    const isLink = readOrDefault(() => lstatSync2(upTo2).isSymbolicLink(), null);
    if (isLink !== false) return isLink === true;
  }
  return false;
};
var exactCase = (root2, relativePath) => {
  const parts = relativePath.split("/");
  return parts.every((part2, depth) => {
    const folder = join(root2, ...parts.slice(0, depth));
    return readOrDefault(() => readdirSync(folder).some((name2) => nfc(name2) === nfc(part2)), false);
  });
};

// src/kernel/io/programs.ts
import { accessSync, constants, realpathSync as realpathSync2, statSync as statSync2 } from "node:fs";
import { delimiter, isAbsolute as isAbsolute2, join as join2, resolve as resolve2 } from "node:path";
var realOf = (file) => readOrDefault(() => realpathSync2(file), null);
var extensions = (env) => {
  if (process.platform !== "win32") return [""];
  return ["", ...(env["PATHEXT"] || ".EXE;.CMD;.BAT").split(";").filter(Boolean)];
};
var isRunnable = (file) => attempt(() => {
  if (!statSync2(file).isFile()) throw new Error("not a file");
  accessSync(file, constants.X_OK);
}).ok;
var resolveProgram = (root2, name2, env = process.env) => {
  const isBare = !/[\\/]/.test(name2);
  const folders2 = isBare ? (env["PATH"] || "").split(delimiter).filter(Boolean) : [root2];
  for (const folder of folders2) {
    for (const extension of extensions(env)) {
      const file = isAbsolute2(name2) ? `${name2}${extension}` : join2(resolve2(root2, folder), `${name2}${extension}`);
      if (isRunnable(file)) return file;
    }
  }
  return null;
};

// src/phase/documents.ts
var usableDocPath = (path) => typeof path === "string" && path.replace(/^[./\\\s]+$/, "") !== "";
var isDoc = (relativePath, docPaths) => relativePath.toLowerCase().endsWith(".md") || docPaths.filter(usableDocPath).some((path) => relativePath === path.replace(/\/$/, "") || relativePath.startsWith(path));

// src/phase/glob.ts
var partMatches = (pattern2, part2) => {
  const [first2 = "", ...rest2] = pattern2.split("*");
  const last = rest2.at(-1);
  if (last === void 0) return part2 === first2;
  const end = part2.length - last.length;
  if (!part2.startsWith(first2) || !part2.endsWith(last) || end < first2.length) return false;
  const between2 = part2.slice(0, end);
  const reached = rest2.slice(0, -1).reduce((from, piece) => {
    const at4 = from < 0 ? -1 : between2.indexOf(piece, from);
    return at4 < 0 ? -1 : at4 + piece.length;
  }, first2.length);
  return reached >= 0;
};
var step = (parts, reached, pattern2) => {
  if (pattern2 !== "**") {
    return reached.map((_, count3) => {
      const part2 = parts[count3 - 1];
      return Boolean(reached[count3 - 1]) && part2 !== void 0 && partMatches(pattern2, part2);
    });
  }
  const first2 = reached.indexOf(true);
  return reached.map((_, count3) => first2 >= 0 && count3 >= first2);
};
var globMatches = (pattern2, path) => {
  const wanted = foldName(pattern2);
  const found2 = foldName(path);
  if (wanted.endsWith("/")) return found2.startsWith(wanted);
  if (!wanted.includes("*")) return found2 === wanted;
  const parts = found2.split("/");
  const nothing2 = [true, ...parts.map(() => false)];
  const reached = wanted.split("/").map((part2) => /^\*{2,}$/.test(part2) ? "**" : part2.replace(/\*+/g, "*")).reduce((before, part2) => step(parts, before, part2), nothing2);
  return reached[parts.length] === true;
};

// src/phase/files.ts
import { join as join3 } from "node:path";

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
  const written4 = String(id ?? "").trim();
  const number = written4.replace(/^phase-/, "");
  if (!/^\d{1,3}$/.test(number)) throw new Error(`not a phase number: ${id}`);
  return number.padStart(2, "0");
};
var inStateDir = (relativePath) => {
  const [segment = ""] = relativePath.split("/");
  const [stem = ""] = foldName(segment).split(":");
  const name2 = stem.replace(/(?<![. ])[. ]+$/, "");
  return name2 === DIR || /^phasep~\d+$/.test(name2);
};

// src/phase/files.ts
var ppPath = (root2, ...parts) => join3(root2, DIR, ...parts);
var approvalFile = (root2, phase) => ppPath(root2, "approvals", `phase-${phase}.json`);
var gateFile = (root2, phase) => ppPath(root2, "gates", `phase-${phase}.json`);
var reviewFile = (root2, phase, kind) => ppPath(root2, "reviews", `phase-${phase}-${kind}.md`);
var runFile = (root2, phase) => ppPath(root2, "runs", `phase-${phase}-checks.json`);
var blockFile = (root2, phase) => ppPath(root2, "blocks", `phase-${phase}.json`);

// src/phase/hashes.ts
var unticked = (text) => toLf(text).replace(/^([ \t]*(?:[-*+]|\d+[.)])[ \t]+)\[[xX]\]/gm, "$1[ ]");
var hashOf = (signed, normalize) => {
  const parts = [
    ...signed.docs.map(({ name: name2, text }) => `${name2}
${normalize(name2, text)}`),
    ...signed.locked.map(({ path, digest }) => `locked ${path}
${digest}`),
    ...signed.sim ? [`sim
${JSON.stringify(Object.entries(signed.sim))}`] : []
  ];
  return sha256(parts.join("\n---\n"));
};
var scopeHashesOf = (signed) => ({
  folded: hashOf(signed, (name2, text) => name2 === "tasks.md" ? unticked(text) : toLf(text)),
  raw: hashOf(signed, (_name, text) => text)
});
var simHash = (files) => sha256(JSON.stringify(Object.entries(files).sort(([a], [b]) => a < b ? -1 : 1)));

// src/phase/hosts.ts
var HOST_NAMES = ["codex", "copilot", "gemini", "antigravity"];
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
var parseConfig = (raw) => {
  const config = { ...DEFAULT_CONFIG, ...isRecord(raw) ? raw : {} };
  return {
    ...config,
    checks: isTexts(config.checks) ? config.checks : [],
    docPaths: isTexts(config.docPaths) ? config.docPaths : DEFAULT_CONFIG.docPaths
  };
};
var phaseOfState = (raw) => {
  const phase = isRecord(raw) ? raw["phase"] : null;
  return typeof phase === "string" && /^\d{1,3}$/.test(phase) ? phase : null;
};
var isPath = (value2) => typeof value2 === "string" && value2 !== "";
var isTouches = (value2) => value2 === "any" || Array.isArray(value2) && value2.length > 0 && value2.every(isPath);
var isReader = (value2) => isRecord(value2) && isPath(value2["path"]) && (value2["reason"] === null || typeof value2["reason"] === "string");
var hasBadLines = (approval) => {
  const { touches, usedBy: usedBy2 } = approval;
  if (Object.hasOwn(approval, "touches") && !isTouches(touches)) return true;
  return Object.hasOwn(approval, "usedBy") && !(Array.isArray(usedBy2) && usedBy2.every(isReader));
};
var parseApproval = (raw) => isRecord(raw) && !hasBadLines(raw) ? raw : null;
var touchesOf = (approval) => {
  const touches = approval?.["touches"];
  return isTouches(touches) ? touches : null;
};
var usedByOf = (approval) => {
  const usedBy2 = approval?.["usedBy"];
  return Array.isArray(usedBy2) && usedBy2.every(isReader) ? usedBy2 : null;
};
var asKeyed = (value2) => value2 && typeof value2 === "object" ? Object.fromEntries(Object.entries(value2)) : null;
var lockedOf = (approval) => asKeyed(approval?.locked);
var signedSimOf = (approval) => {
  const proof2 = asKeyed(approval?.proof);
  return asKeyed(proof2?.["files"]);
};

// src/phase/scope.ts
var BULLET = /^\s*(?:[-*+]|\d+[.)])\s+/;
var heading = (name2) => `^\\*\\*${name2}:\\*\\*[ \\t]*(.*)$`;
var bulletsIn = (region) => {
  const first2 = region.findIndex((line) => line.trim());
  if (first2 === -1) return [];
  const list = region.slice(first2);
  const end = list.findIndex((line) => !BULLET.test(line));
  return list.slice(0, end === -1 ? list.length : end).map((line) => line.replace(BULLET, ""));
};
var entries = (text, name2) => {
  const lines3 = visibleText(text ?? "").split("\n");
  const head = new RegExp(heading(name2));
  const found2 = lines3.flatMap((line, at4) => {
    const match = head.exec(line);
    return match ? [{ at: at4, value: match[1] ?? "" }] : [];
  });
  return found2.map(({ at: at4, value: value2 }, index) => {
    const region = () => lines3.slice(at4 + 1, found2[index + 1]?.at);
    return { value: value2, region, bullets: () => bulletsIn(region()) };
  });
};
var splitNote = (value2) => {
  const whole2 = { path: value2, note: "" };
  if (!value2.endsWith(")")) return whole2;
  const from = Math.max(value2.search(/(?<!.).*$/) - 1, 0);
  const space = value2.slice(from).search(/\s\(/);
  if (space === -1) return whole2;
  return { path: value2.slice(0, from + space).trimEnd(), note: value2.slice(from + space).trim() };
};
var unquoted = (value2) => value2.replace(/^`|`$/g, "");
var readerOf = (value2) => {
  const { path, note: note2 } = splitNote(unquoted(value2.trim()));
  return {
    path: unquoted(path).replace(/^\.\//, "").trim(),
    reason: note2.slice(1, -1).trim() || null
  };
};
var cleanPath = (value2) => readerOf(value2).path;
var isSomething = (value2) => Boolean(value2) && value2.toLowerCase() !== "none";
var scopeList = (text, name2) => entries(text, name2).flatMap(({ value: value2, bullets }) => [...value2.split(","), ...value2.trim() ? [] : bullets()]).map(cleanPath).filter(isSomething);
var scopeCommands = (text, name2) => entries(text, name2).flatMap(({ value: value2, bullets }) => value2.trim() ? [value2] : bullets()).map(
  (command3) => command3.trim().replace(/^`([^`]*)`$/, "$1").trim()
).filter(isSomething);
var scopeField = (text, name2) => {
  const match = new RegExp(heading(name2), "m").exec(visibleText(text ?? ""));
  return match ? (match[1] ?? "").trim() : null;
};
var amount = (value2, unit) => {
  const pattern2 = `(\\d[\\d,_]*(?:\\.\\d+)?)\\s*(k)?\\s*(?:${unit})\\b`;
  const match = new RegExp(pattern2, "i").exec(value2);
  if (!match) return null;
  const number = Number((match[1] ?? "").replace(/[,_]/g, "")) * (match[2] ? 1e3 : 1);
  return Number.isFinite(number) ? Math.round(number) : null;
};
var budgetOf = (value2) => {
  const lines3 = amount(value2, "lines?|loc");
  const files = amount(value2, "files?");
  return lines3 !== null || files !== null ? { lines: lines3, files } : null;
};
var STARTS_ANEW = /^(?:#{1,6}\s|\*\*[^*]+:\*\*|[-*_]{3,}\s*$)/;
var isRunOn = (line) => Boolean(line.trim()) && !STARTS_ANEW.test(line);
var isBulletNext = (lines3) => BULLET.test(lines3.find((line) => line.trim()) ?? "");
var isCutShort = (lines3) => {
  const first2 = lines3.findIndex((line) => line.trim());
  const list = first2 === -1 ? [] : lines3.slice(first2);
  const end = list.findIndex((line) => !BULLET.test(line));
  if (end <= 0) return false;
  const after = list.slice(end);
  return isRunOn(after[0] ?? "") || isBulletNext(after);
};
var isDropping = ({ value: value2, region }) => {
  if (!value2.trim()) return isCutShort(region());
  const lines3 = region();
  const isNone2 = cleanPath(value2).toLowerCase() === "none";
  return isRunOn(lines3[0] ?? "") || !isNone2 && isBulletNext(lines3);
};
var scopeLine = (text, name2) => {
  const found2 = entries(text, name2);
  if (found2.length === 0) return null;
  const written4 = found2.flatMap(
    ({ value: value2, bullets }) => value2.trim() ? value2.split(",") : bullets()
  );
  return {
    items: written4.map((item) => item.trim()).filter(Boolean),
    isInline: found2.some(({ value: value2 }) => value2.trim()),
    isDropping: found2.some(isDropping)
  };
};
var attemptAt = (name2) => `^[ \\t]*(?:(?:[-*+>]|#{1,6}|\\d+[.)])[ \\t]+)*\\*\\*[ \\t]*${name2}[ \\t]*(?::[ \\t]*\\*\\*|\\*\\*[ \\t]*:)`;
var isLineNotRead = (text, name2) => {
  if (entries(text, name2).length > 0) return false;
  const attempted2 = new RegExp(attemptAt(name2), "i");
  return visibleText(text ?? "").split("\n").some((line) => attempted2.test(line));
};

// src/phase/providers/describe.ts
var settingsHash = (settings) => {
  const written4 = canonicalJson(settings);
  if (written4 === void 0) throw new TypeError("these are not the settings of a provider");
  return sha256(written4);
};
var where = (settings) => settings.kind === "http" ? settings.baseUrl.replace(/(?<!\/)\/+$/, "") : settings.command.join(" ");
var hostOf = (settings) => settings.kind === "http" ? new URL(settings.baseUrl).host : settings.command[0];
var LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
var isLocalHost = (settings) => settings.kind === "http" && LOCAL_HOSTS.includes(new URL(settings.baseUrl).hostname);
var sees = (settings) => {
  if (settings.kind !== "http") {
    return "It runs in your project folder and can read every file in it, including files that look like secrets.";
  }
  const here = isLocalHost(settings) ? " (this computer)" : "";
  return `It will receive the phase docs and the diff, without files that look like secrets, at ${hostOf(settings)}${here}.`;
};

// src/phase/providers/ledger.ts
var broken = (why, head) => ({
  ok: false,
  why: `the record of outside reviews was changed outside phaseproof (${why}). The owner runs phaseproof allow <provider> to start it again`,
  entries: [],
  head
});
var linkAt = (line, at4, previous) => {
  const parsed2 = readOrDefault(() => ({ entry: parseJson(line) }), null);
  if (!parsed2) return { why: `line ${at4 + 1} cannot be read` };
  const { entry: entry2 } = parsed2;
  if (!isRecord(entry2) || entry2["prev"] !== previous) {
    return { why: `line ${at4 + 1} does not follow line ${at4}` };
  }
  return { entry: entry2 };
};
var checkAnchor = (chain, count3, anchor) => {
  const expected3 = isRecord(anchor) ? anchor : {};
  if (count3 === expected3["count"] && chain.head === expected3["head"]) return chain;
  return broken(`${count3} lines found, ${expected3["count"]} expected`, chain.head);
};
var readChain = (lines3, anchor) => {
  const heads = ["", ...lines3.map((line) => sha256(line))];
  const links = lines3.map((line, at4) => linkAt(line, at4, heads[at4] ?? ""));
  const [failed3] = links.flatMap(
    (link2, at4) => "why" in link2 ? [broken(link2.why, heads[at4] ?? "")] : []
  );
  if (failed3) return failed3;
  const entries2 = links.flatMap((link2) => "entry" in link2 ? [link2.entry] : []);
  return checkAnchor({ ok: true, entries: entries2, head: heads.at(-1) ?? "" }, lines3.length, anchor);
};
var reviewsOf = (entries2, match) => entries2.filter(
  (entry2) => entry2["type"] === "review" && Object.entries(match).every(([key, value2]) => entry2[key] === value2)
);
var providerAsked = (provider) => provider.replace(/^first:/, "");
var sinceReset = (entries2, { phase, kind, provider }) => {
  const reset = entries2.findLastIndex(
    (entry2) => entry2["type"] === "reset" && entry2["provider"] === providerAsked(provider) && entry2["phase"] === phase
  );
  return reviewsOf(entries2.slice(reset + 1), { phase, kind, provider });
};
var lastAsked = (entries2, key, settings) => sinceReset(entries2, key).filter((entry2) => entry2["settings"] === settings).at(-1);
var roundsUsed = (entries2, key) => sinceReset(entries2, key).length;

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
var limitFindings = (entry2) => [
  ["maxChars", "must be a whole number above 0 (characters)"],
  ["timeoutMs", "must be a whole number above 0 (milliseconds)"]
].filter(([field2]) => entry2[field2] !== void 0 && !isWholeAboveZero(entry2[field2]));
var addressFinding = (baseUrl) => {
  const url = readOrDefault(() => new URL(String(baseUrl)), null);
  if (!url || !["http:", "https:"].includes(url.protocol)) {
    return [["baseUrl", `${JSON.stringify(baseUrl)} is not an http or https address`]];
  }
  if (!url.username && !url.password) return [];
  const message3 = "must not contain a user name or password; keys come from the environment variable named in keyEnv";
  return [["baseUrl", message3]];
};
var keyFinding = (keyEnv) => {
  if (keyEnv === void 0) {
    const message3 = "is missing. Name the environment variable that holds the key, or write null when the server needs none";
    return [["keyEnv", message3]];
  }
  if (keyEnv === null || typeof keyEnv === "string" && ENV_NAME.test(keyEnv)) return [];
  return [["keyEnv", "must be the name of an environment variable (not the key itself), or null"]];
};
var headerFinding = (headers) => {
  const isTextObject = isRecord(headers) && Object.values(headers).every((value2) => typeof value2 === "string");
  return headers === void 0 || isTextObject ? [] : [["headers", "must be an object of text values"]];
};
var argumentsFinding = (command3) => {
  const isList = Array.isArray(command3) && command3.length > 0 && command3.every((argument) => typeof argument === "string" && argument);
  const message3 = 'must be a list of arguments, the program first, like ["codex", "exec", "{prompt}"]';
  return isList ? [] : [["command", message3]];
};
var commandFindings = ({ command: command3, input }) => {
  const isKnownInput = input === void 0 || input === "stdin" || input === "arg";
  const lacksPrompt = input === "arg" && Array.isArray(command3) && !command3.includes("{prompt}");
  const findings = [...argumentsFinding(command3)];
  if (!isKnownInput) findings.push(["input", 'must be "stdin" or "arg"']);
  if (lacksPrompt) findings.push(["command", 'needs a {prompt} argument when input is "arg"']);
  return findings;
};
var kindFindings = (entry2) => {
  if (entry2["kind"] !== "http") return commandFindings(entry2);
  return [
    ...addressFinding(entry2["baseUrl"]),
    ...keyFinding(entry2["keyEnv"]),
    ...headerFinding(entry2["headers"])
  ];
};
var fieldFindings = (entry2) => {
  const { kind } = entry2;
  const isKind = typeof kind === "string" && Object.hasOwn(PROVIDER_FIELDS, kind);
  const fields3 = isKind ? PROVIDER_FIELDS[kind] : void 0;
  if (!fields3) {
    return [["kind", `${JSON.stringify(kind)} is not a kind. Use "http" or "command"`]];
  }
  const unknown = Object.keys(entry2).filter((field2) => !fields3.includes(field2)).map((field2) => {
    const known = fields3.join(", ");
    return [field2, `is not a setting of a ${kind} provider. Use ${known}`];
  });
  return [...unknown, ...limitFindings(entry2), ...kindFindings(entry2)];
};
var providerProblems = (name2, entry2) => {
  const unusable2 = NAME.test(name2) ? [] : [
    {
      key: `providers.${name2}`,
      message: "is not a usable name (lowercase letters, digits and -)"
    }
  ];
  const fields3 = fieldFindings(entry2).map(([field2, message3]) => ({
    key: `providers.${name2}.${field2}`,
    message: message3
  }));
  return [...unusable2, ...fields3];
};
var isSettings = (entry2, name2) => providerProblems(name2, entry2).length === 0;

// src/phase/providers/resolve.ts
var merged = (name2, entry2) => {
  const base2 = BUILTIN[name2];
  if (entry2 === void 0) return { ...base2 };
  const isSameKind = entry2["kind"] === void 0 || entry2["kind"] === base2?.kind;
  return isSameKind ? { ...base2, ...entry2 } : { ...entry2 };
};
var refused = (problems) => ({ state: "refused", problems });
var resolveOne = (name2, entry2) => {
  if (entry2 !== void 0 && !isRecord(entry2)) {
    return refused([{ key: `providers.${name2}`, message: "must be an object" }]);
  }
  const settings = merged(name2, entry2);
  return isSettings(settings, name2) ? { state: "sound", provider: withLimits(settings) } : refused(providerProblems(name2, settings));
};
var resolveProviders = (raw) => {
  const given = isRecord(raw) ? raw : {};
  const notObject = raw !== void 0 && !isRecord(raw) ? [{ key: "providers", message: "must be an object with one entry per provider" }] : [];
  const names2 = [.../* @__PURE__ */ new Set([...Object.keys(BUILTIN), ...Object.keys(given)])];
  const resolved = names2.map((name2) => [name2, resolveOne(name2, given[name2])]);
  return {
    providers: Object.fromEntries(
      resolved.flatMap(([name2, one]) => one.state === "sound" ? [[name2, one.provider]] : [])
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
var REVIEWERS = ["doc-reviewer", "design-reviewer", "code-reviewer"];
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

// src/phase/roles/describe.ts
var differsFromDefaults = (table2) => table2.filter(
  (row2) => row2.model !== DEFAULTS[row2.role].model || row2.effort !== DEFAULTS[row2.role].effort
);
var describeRole = (row2) => `${row2.role} ${row2.model}/${row2.effort}`;
var tier = (model) => MODELS.indexOf(model ?? "");
var builderIn = (table2) => table2.find((row2) => row2.role === "builder");
var weakReviewers = (table2) => {
  const builder = tier(builderIn(table2)?.model);
  return table2.filter(
    (row2) => REVIEWERS.includes(row2.role) && !row2.first && tier(row2.model) < builder
  );
};
var weakReviewerNote = (table2) => {
  const weak = weakReviewers(table2);
  if (weak.length === 0) return null;
  const named5 = weak.map((row2) => `${row2.role} (${row2.model})`).join(", ");
  return `${named5} ${weak.length === 1 ? "is" : "are"} on a lower tier than the builder (${builderIn(table2)?.model}). Allowed, but the reviewer then knows less than the model it checks.`;
};
var shown = (row2) => row2.first ? { ...row2, model: `${row2.first.provider} ${row2.first.model}`, effort: "fetched" } : row2;
var formatRoles = (table2) => {
  const header = { role: "role", model: "model", effort: "effort", source: "source" };
  const rows3 = [header, ...table2.map(shown)];
  const width = (key) => Math.max(...rows3.map((row2) => row2[key].length));
  const widths = { role: width("role"), model: width("model"), effort: width("effort") };
  const linesOf4 = (row2) => {
    const cells = [
      row2.role.padEnd(widths.role),
      row2.model.padEnd(widths.model),
      row2.effort.padEnd(widths.effort),
      row2.source
    ];
    const others = (row2.outside ?? []).map((other2) => {
      const need = other2.required ? "required" : "advisory";
      return `${" ".repeat(widths.role)}  + ${other2.provider} ${other2.model}, ${need}`;
    });
    return [cells.join("  "), ...others];
  };
  return rows3.flatMap(linesOf4).join("\n");
};

// src/phase/roles/outside.ts
var OUTSIDE_MODEL = /^[\w.:/@+-]{1,100}$/;
var isRefused = (key, refused5) => refused5.some((other2) => other2.startsWith(`${key}.`));
var providerProblem = (key, provider, known) => {
  const at4 = `${key}.provider`;
  if (typeof provider !== "string" || !provider) {
    return [{ key: at4, message: "must name a provider" }];
  }
  if (!known || known.includes(provider)) return [];
  const message3 = `${JSON.stringify(provider)} is not a provider. Known: ${known.join(", ")}`;
  return [{ key: at4, message: message3 }];
};
var unknownFields = (key, entry2, allowed2) => Object.keys(entry2).filter((field2) => !allowed2.fields.includes(field2)).map((field2) => ({ key: `${key}.${field2}`, message: allowed2.message }));
var entryProblems = (key, entry2, known) => {
  const { provider, model, required } = entry2;
  const message3 = 'is not a setting of an outside reviewer. Use "provider", "model" and "required"';
  const problems = [
    ...unknownFields(key, entry2, { fields: ENTRY_KEYS.outside, message: message3 }),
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
    const message3 = 'must be an object like {"provider": "ollama", "model": "llama3.1:8b", "required": true}';
    return { problems: [{ key: slot.key, message: message3 }], outside: [] };
  }
  const { provider, model, required } = extra;
  const problems = [...entryProblems(slot.key, extra, slot.context.known)];
  if (typeof provider !== "string") return { problems, outside: [] };
  if (isRepeat) {
    const message3 = `${provider} is listed twice for ${slot.role}`;
    problems.push({ key: `${slot.key}.provider`, message: message3 });
  }
  const keys = [...slot.context.refused, ...problems.map(({ key }) => key)];
  if (typeof model !== "string" || isRefused(slot.key, keys)) return { problems, outside: [] };
  const found2 = { role: slot.role, provider, model, required: required === true };
  return { problems, outside: [found2] };
};
var outsideOf = (role2, extras2, context) => {
  const seen = /* @__PURE__ */ new Set();
  const results = [];
  for (const [at4, extra] of extras2.entries()) {
    const provider = isRecord(extra) ? extra["provider"] : void 0;
    const slot = { role: role2, key: `roles.${role2}.${at4 + 1}`, context };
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
var firstReviewer = (row2, entry2, at4) => {
  if (!LISTS.includes(row2.role)) {
    const message4 = "is only for doc-reviewer and code-reviewer";
    return { row: row2, problems: [{ key: `${at4.prefix}.provider`, message: message4 }] };
  }
  const message3 = 'is not a setting of a first reviewer that names a provider. Use "provider" and "model"';
  const { provider, model } = entry2;
  const problems = [
    ...unknownFields(at4.prefix, entry2, { fields: ENTRY_KEYS.first, message: message3 }),
    ...providerProblem(at4.prefix, provider, at4.context.known)
  ];
  if (typeof model !== "string" || !OUTSIDE_MODEL.test(model)) {
    const wanted = "must be the provider's model name (letters, digits and . : / @ + - only)";
    return { row: row2, problems: [...problems, { key: `${at4.prefix}.model`, message: wanted }] };
  }
  const isSound = problems.length === 0 && !isRefused(at4.prefix, at4.context.refused);
  if (!isSound || typeof provider !== "string") return { row: row2, problems };
  return { row: { ...row2, first: { provider, model }, source: "config" }, problems };
};
var chosenModel = (row2, model, prefix) => {
  if (model === void 0) return { row: row2, problems: [] };
  if (typeof model === "string" && isOneOf(MODELS, model)) {
    return { row: { ...row2, model, source: "config" }, problems: [] };
  }
  const message3 = `${JSON.stringify(model)} is not a model. Use one of ${MODELS.join(", ")} (aliases only, not full model IDs)`;
  return { row: row2, problems: [{ key: `${prefix}.model`, message: message3 }] };
};
var chosenEffort = (row2, effort, prefix) => {
  if (effort === void 0) return { row: row2, problems: [] };
  if (typeof effort === "string" && isOneOf(EFFORTS, effort)) {
    return { row: { ...row2, effort, source: "config" }, problems: [] };
  }
  const known = EFFORTS.join(", ");
  const message3 = `${JSON.stringify(effort)} is not an effort level. Use one of ${known}`;
  return { row: row2, problems: [{ key: `${prefix}.effort`, message: message3 }] };
};
var tierChoice = (row2, entry2, prefix) => {
  const message3 = 'is not a setting. Use "model" and "effort"';
  const fields3 = unknownFields(prefix, entry2, { fields: ENTRY_KEYS.role, message: message3 });
  const model = chosenModel(row2, entry2["model"], prefix);
  const effort = chosenEffort(model.row, entry2["effort"], prefix);
  return { row: effort.row, problems: [...fields3, ...model.problems, ...effort.problems] };
};
var headOf = (row2, entry2, at4) => {
  if (!isRecord(entry2)) {
    const message3 = 'must be an object like {"model": "sonnet", "effort": "high"}';
    return { row: row2, problems: [{ key: at4.prefix, message: message3 }] };
  }
  return entry2["provider"] === void 0 ? tierChoice(row2, entry2, at4.prefix) : firstReviewer(row2, entry2, at4);
};
var listProblem = (name2, entries2) => {
  if (!LISTS.includes(name2)) {
    return "takes one entry, not a list. Only doc-reviewer and code-reviewer take a list";
  }
  return entries2.length > 0 ? null : "is an empty list. The first entry is the tool's own reviewer";
};
var resolveList = (row2, entries2, context) => {
  const prefix = `roles.${row2.role}`;
  const message3 = listProblem(row2.role, entries2);
  if (message3) return { row: row2, problems: [{ key: prefix, message: message3 }], outside: [] };
  const others = outsideOf(row2.role, entries2.slice(1), context);
  const head = headOf(row2, entries2[0], { prefix: `${prefix}.0`, context });
  return {
    row: head.row,
    problems: [...others.problems, ...head.problems],
    outside: others.outside
  };
};
var resolveRole = (name2, entry2, context) => {
  const row2 = { role: name2, ...DEFAULTS[name2], source: "default" };
  if (entry2 === void 0) return { row: row2, problems: [], outside: [] };
  if (Array.isArray(entry2)) return resolveList(row2, entry2, context);
  return { ...headOf(row2, entry2, { prefix: `roles.${name2}`, context }), outside: [] };
};
var sectionProblems = (raw, given) => {
  const notObject = raw !== void 0 && !isRecord(raw) ? [{ key: "roles", message: "must be an object with one entry per role" }] : [];
  const unknown = Object.keys(given).filter((name2) => !isOneOf(ROLES, name2)).map((name2) => ({
    key: `roles.${name2}`,
    message: `is not a role. Roles: ${ROLES.join(", ")}`
  }));
  return [...notObject, ...unknown];
};
var resolveRoles = (raw, known) => {
  const given = isRecord(raw) ? raw : {};
  const ofSection = sectionProblems(raw, given);
  const context = { known, refused: ofSection.map((problem3) => problem3.key) };
  const roles2 = ROLES.map((name2) => resolveRole(name2, given[name2], context));
  return {
    table: roles2.map((role2) => role2.row),
    problems: [...ofSection, ...roles2.flatMap((role2) => role2.problems)],
    outside: roles2.flatMap((role2) => role2.outside)
  };
};

// src/phase/roles/signed.ts
var signedRoles = (table2) => table2.map(({ role: role2, model, effort, outside: outside3, first: first2 }) => {
  const others = outside3?.length ? [outside3.map((o) => [o.provider, o.model, o.required, o.settings])] : [];
  const row2 = [role2, model, effort, ...others];
  if (!first2) return row2;
  const reviewer = [first2.provider, first2.model, first2.settings];
  return [...others.length > 0 ? row2 : [...row2, []], reviewer];
});
var isChoice = (row2) => isRecord(row2) && isOneOf(MODELS, row2["model"]) && isOneOf(EFFORTS, row2["effort"]);
var signedRow = (approval, role2) => {
  const rows3 = isRecord(approval) ? approval["roles"] : null;
  if (!Array.isArray(rows3)) return null;
  const row2 = rows3.find((entry2) => isRecord(entry2) && entry2["role"] === role2);
  return isChoice(row2) ? row2 : null;
};
var BEFORE_SIGNATURE = ["doc-reviewer", "design-reviewer"];

// src/phase/io/host-record.ts
import { existsSync } from "node:fs";
var hostsFile = (root2) => ppPath(root2, "approvals", "hosts.json");
var readHosts = (root2) => {
  if (readText(hostsFile(root2)) === null) {
    return { hosts: {}, damaged: existsSync(hostsFile(root2)) };
  }
  const raw = readSettings(hostsFile(root2), null);
  const hosts2 = isRecord(raw) ? raw["hosts"] : null;
  return isRecord(hosts2) ? { hosts: hosts2, damaged: false } : { hosts: {}, damaged: true };
};
var installedHosts = (root2) => Object.keys(readHosts(root2).hosts);
var hostsOther = (root2) => {
  const { hosts: hosts2, damaged } = readHosts(root2);
  return damaged || Object.keys(hosts2).length > 0;
};
var isInstalledFile = (file) => isRecord(file) && typeof file["path"] === "string";
var installedFiles = (record3) => {
  const files = isRecord(record3) ? record3["files"] : null;
  return Array.isArray(files) ? files.filter(isInstalledFile) : [];
};

// src/phase/io/locks.ts
import { join as join4 } from "node:path";

// src/phase/io/records.ts
import { existsSync as existsSync2 } from "node:fs";
import { resolve as resolve3 } from "node:path";
var loadConfig = (root2) => parseConfig(readSettings(ppPath(root2, "config.json"), {}));
var loadState = (root2) => readSettings(ppPath(root2, "state.json"), null);
var currentPhase = (root2) => phaseOfState(loadState(root2));
var loadApproval = (root2, phase) => parseApproval(readSettings(approvalFile(root2, phase), null));
var isActive = (root2) => root2 ? existsSync2(ppPath(root2, "state.json")) : false;
var findRoot = (start4) => {
  if (!start4) return start4;
  const full = resolve3(start4);
  return [...foldersAbove(full), full].findLast(isActive) ?? start4;
};

// src/phase/io/locks.ts
var MAX_LOCKED_BYTES = 16 * 1024 * 1024;
var isTooLongToLock = (root2, path) => isOver(join4(root2, path), MAX_LOCKED_BYTES);
var lockedDigest = (root2, path) => {
  const relativePath = toProjectPath(root2, path);
  if (!relativePath) return "outside";
  if (isTooLongToLock(root2, relativePath)) return "too-large";
  const read3 = () => sha256(toLf(readFile(join4(root2, relativePath))));
  return readOrDefault(read3, "missing");
};
var changedLocked = (root2, phase) => {
  const locked = lockedOf(loadApproval(root2, phase));
  if (!locked) return [];
  return Object.keys(locked).filter((path) => locked[path] !== lockedDigest(root2, path)).sort();
};

// src/phase/io/plugin-files.ts
import { existsSync as existsSync3 } from "node:fs";
import { dirname as dirname3, join as join5, sep as sep2 } from "node:path";
import { fileURLToPath } from "node:url";
var PLUGIN_MARK = ".claude-plugin";
var foldersUp = (dir) => {
  const parent = dirname3(dir);
  return parent === dir ? [dir] : [dir, ...foldersUp(parent)];
};
var findPluginRoot = (file) => {
  const up2 = foldersUp(dirname3(file));
  const marked2 = up2.find((dir) => existsSync3(join5(dir, PLUGIN_MARK)));
  return join5(marked2 ?? up2[1] ?? dirname3(file), sep2);
};
var PLUGIN_ROOT = findPluginRoot(fileURLToPath(import.meta.url));
var pluginFile = (...parts) => join5(PLUGIN_ROOT, ...parts);

// src/phase/io/scope.ts
import { readdirSync as readdirSync3 } from "node:fs";
import { join as join8 } from "node:path";

// src/phase/io/documents.ts
import { join as join6 } from "node:path";
var MAX_DOCUMENT_BYTES = 1e7;
var documentText = (file) => isOver(file, MAX_DOCUMENT_BYTES) ? "" : readText(file) ?? "";
var longDocument = (folder) => SCOPE_FILES.find((name2) => isOver(join6(folder, name2), MAX_DOCUMENT_BYTES)) ?? null;

// src/phase/io/sim.ts
import { lstatSync as lstatSync3, readdirSync as readdirSync2, readFileSync as readFileSync2, readlinkSync as readlinkSync2 } from "node:fs";
import { join as join7 } from "node:path";
var MAX_FILES = 1e3;
var MAX_BYTES = 16 * 1024 * 1024;
var FOLDER = null;
var contentDigest = (file, found2) => {
  const bytes = readFileSync2(file);
  const content = bytes.includes(0) ? bytes : toLf(bytes.toString("utf8"));
  return `${found2.nlink > 1 ? "hardlink:" : ""}${sha256(content)}`;
};
var entryDigest = (file) => {
  const found2 = lstatSync3(file);
  if (found2.isSymbolicLink()) return `link:${sha256(readlinkSync2(file))}`;
  if (found2.isDirectory()) return FOLDER;
  if (!found2.isFile()) return "not-a-file";
  return found2.size > MAX_BYTES ? `too-large:${found2.size}` : contentDigest(file, found2);
};
var walk = (state, folder) => {
  const names2 = readOrDefault(() => readdirSync2(join7(state.root, folder)).sort(), []);
  for (const name2 of names2) {
    const path = `${folder}/${name2}`;
    state.seen.push(path);
    if (state.seen.length > MAX_FILES) {
      state.digests.set(`${SIM_DIR}/...`, "too-many");
      return;
    }
    const digest = readOrDefault(() => entryDigest(join7(state.root, path)), "unreadable");
    if (digest === FOLDER) walk(state, path);
    else state.digests.set(path, digest);
  }
};
var simDigests = (root2) => {
  const state = { root: root2, digests: /* @__PURE__ */ new Map(), seen: [] };
  const isLink = readOrDefault(() => lstatSync3(join7(root2, SIM_DIR)).isSymbolicLink(), null);
  if (isLink) state.digests.set(SIM_DIR, "link");
  if (isLink === false) walk(state, SIM_DIR);
  return Object.fromEntries(state.digests);
};
var changedSim = (root2, phase) => {
  const signed = signedSimOf(loadApproval(root2, phase));
  if (!signed) return [];
  const now2 = simDigests(root2);
  return [.../* @__PURE__ */ new Set([...Object.keys(signed), ...Object.keys(now2)])].filter((path) => signed[path] !== now2[path]).sort();
};

// src/phase/io/scope.ts
var phaseDirs = (root2, phase) => {
  const base2 = join8(root2, "phases");
  if (!isDirectory(base2)) return [];
  return readdirSync3(base2).sort().filter((name2) => name2 === `phase-${phase}` || name2.startsWith(`phase-${phase}-`)).map((name2) => join8(base2, name2)).filter(isDirectory);
};
var phaseDir = (root2, phase) => phaseDirs(root2, phase)[0] ?? null;
var scopeText = (root2, phase) => {
  const folder = phaseDir(root2, phase);
  return folder ? documentText(join8(folder, "scope.md")) : "";
};
var gateRuns = (root2, phase) => scopeCommands(scopeText(root2, phase), SCOPE_LINES.gateRuns);
var scopeBudget = (root2, phase) => budgetOf(scopeField(scopeText(root2, phase), SCOPE_LINES.budget) ?? "");
var lockedTests = (root2, phase) => [...new Set(scopeList(scopeText(root2, phase), SCOPE_LINES.lockedTests))].sort();
var lockedDigests = (root2, phase) => Object.fromEntries(lockedTests(root2, phase).map((path) => [path, lockedDigest(root2, path)]));
var proofRequired = (root2, phase) => {
  const value2 = scopeField(scopeText(root2, phase), SCOPE_LINES.proof) ?? "";
  return value2.toLowerCase() === "required";
};
var signedParts = (root2, phase) => {
  const folder = phaseDir(root2, phase);
  if (!folder || longDocument(folder) !== null) return null;
  return {
    docs: SCOPE_FILES.map((name2) => ({ name: name2, text: documentText(join8(folder, name2)) })),
    locked: lockedTests(root2, phase).map((path) => ({ path, digest: lockedDigest(root2, path) })),
    sim: proofRequired(root2, phase) ? simDigests(root2) : null
  };
};
var scopeHashes = (root2, phase) => {
  const signed = signedParts(root2, phase);
  return signed && scopeHashesOf(signed);
};
var scopeHash = (root2, phase) => scopeHashes(root2, phase)?.folded ?? null;
var scopeMatches = (root2, phase, hash2) => {
  const now2 = scopeHashes(root2, phase);
  return hash2 === now2?.folded || hash2 === now2?.raw;
};
var scopeChanged = (root2, phase) => {
  const signed = loadApproval(root2, phase)?.scopeHash;
  return Boolean(signed) && !scopeMatches(root2, phase, signed);
};

// src/phase/io/providers/allow.ts
import { existsSync as existsSync4, renameSync } from "node:fs";

// src/phase/io/providers/files.ts
var allowFile = (root2) => ppPath(root2, "approvals", "providers.json");
var ledgerFile = (root2) => ppPath(root2, "runs", "outside-reviews.jsonl");
var lockFile = (root2) => ppPath(root2, "runs", "outside-reviews.lock");

// src/phase/io/providers/allowed.ts
var isAllowed = (raw) => isRecord(raw) && isRecord(raw["providers"]);
var readAllowed = (root2) => {
  const raw = readSettings(allowFile(root2), null);
  return isAllowed(raw) ? raw : { providers: {} };
};
var writeAllowed = (root2, record3) => writeJson(allowFile(root2), record3);
var allowState = (root2, settings, name2 = settings.name) => {
  const { providers: providers2 } = readAllowed(root2);
  const key = String(name2);
  const record3 = Object.hasOwn(providers2, key) ? providers2[key] : void 0;
  if (!record3) return "not allowed";
  const hash2 = isRecord(record3) ? record3["hash"] : void 0;
  return hash2 === settingsHash(settings) ? "allowed" : "changed since allowed";
};

// src/phase/io/providers/counts.ts
import { join as join9, resolve as resolve4 } from "node:path";
var countsFile = (root2) => {
  const folder = readGit(root2, ["rev-parse", "--git-common-dir"]);
  return folder ? join9(resolve4(root2, folder), "phaseproof", "outside-rounds.json") : null;
};
var countKey = ({ phase, kind, provider }) => `${phase}|${kind}|${provider}`;
var askedKey = (key, { fingerprint, settings }) => `${countKey(key)}|${fingerprint}|${settings}`;
var readCounts = (root2) => {
  const file = countsFile(root2);
  const raw = file ? readJson(file, {}) : {};
  return { file, counts: isRecord(raw) ? raw : {} };
};
var askedIn = (counts) => isRecord(counts["asked"]) ? counts["asked"] : {};
var gitCount = (root2, key) => Number(readCounts(root2).counts[countKey(key)]) || 0;
var gitAsked = (root2, key, asked2) => Boolean(askedIn(readCounts(root2).counts)[askedKey(key, asked2)]);
var bumpCount = (root2, key, asked2 = null) => {
  const { file, counts } = readCounts(root2);
  if (!file) return true;
  return attempt(() => {
    const count3 = (Number(counts[countKey(key)]) || 0) + 1;
    const next2 = { ...counts, [countKey(key)]: count3 };
    const known = asked2 && { asked: { ...askedIn(counts), [askedKey(key, asked2)]: true } };
    writeJson(file, { ...next2, ...known });
  }).ok;
};
var resetCounts = (root2, { phase, provider }) => {
  const { file, counts } = readCounts(root2);
  if (!file) return;
  const isKept = (key) => {
    if (!key.startsWith(`${phase}|`)) return true;
    const asker = providerAsked(key.split("|")[2] ?? "");
    return !(key.endsWith(`|${provider}`) || asker === provider);
  };
  const kept2 = (from) => Object.fromEntries(Object.entries(from).filter(([key]) => isKept(key)));
  const rounds = Object.entries(kept2(counts)).filter(([key]) => key !== "asked");
  writeJson(file, { ...Object.fromEntries(rounds), asked: kept2(askedIn(counts)) });
};

// src/phase/io/providers/ledger.ts
import { appendFileSync, mkdirSync as mkdirSync2 } from "node:fs";
import { dirname as dirname4 } from "node:path";
var readLedger = (root2) => {
  const lines3 = (readText(ledgerFile(root2)) ?? "").split("\n").filter(Boolean);
  return readChain(lines3, readAllowed(root2)["ledger"] ?? { count: 0, head: "" });
};
var appendLedger = (root2, entry2) => {
  const ledger = readLedger(root2);
  if (!ledger.ok) throw new Error(ledger.why);
  const line = JSON.stringify({ ...entry2, prev: ledger.head });
  mkdirSync2(dirname4(ledgerFile(root2)), { recursive: true });
  appendFileSync(ledgerFile(root2), `${line}
`);
  const anchor = { count: ledger.entries.length + 1, head: sha256(line) };
  writeAllowed(root2, { ...readAllowed(root2), ledger: anchor });
};

// src/phase/io/providers/load.ts
var loadProviders = (root2) => {
  const raw = readSettings(ppPath(root2, "config.json"), {});
  return resolveProviders(isRecord(raw) ? raw[CONFIG_KEYS.providers] : void 0);
};
var missing = (root2, provider, env) => {
  if (provider.kind === "command") {
    const program2 = provider.command[0] ?? "";
    return resolveProgram(root2, program2, env) ? null : `${program2} not on PATH`;
  }
  return provider.keyEnv && !env[provider.keyEnv] ? `${provider.keyEnv} is not set` : null;
};
var providerRows = (root2, env = process.env) => Object.entries(loadProviders(root2).providers).map(([name2, provider]) => {
  const lack = missing(root2, provider, env);
  return {
    name: name2,
    kind: provider.kind,
    where: where(provider),
    state: allowState(root2, provider, name2),
    ready: lack ? `not ready: ${lack}` : "ready"
  };
});

// src/phase/io/providers/writable.ts
import { accessSync as accessSync2, constants as constants2, statSync as statSync3 } from "node:fs";
import { dirname as dirname5 } from "node:path";
var REASONS = {
  EACCES: "is read-only for this user",
  EPERM: "is read-only for this user",
  EROFS: "is on a read-only disk",
  EISDIR: "is a folder where a file should be",
  ENOTDIR: "has a file where a folder should be"
};
var codeOf = (error) => isRecord(error) ? error["code"] : void 0;
var reasonOf = (error) => {
  const code = codeOf(error);
  const message3 = isRecord(error) ? error["message"] : void 0;
  return REASONS[String(code)] ?? `cannot be used (${code ?? message3})`;
};
var creatable = (folder) => {
  const found2 = attempt(() => {
    if (!statSync3(folder).isDirectory()) return "cannot be created: a file is in the way";
    accessSync2(folder, constants2.W_OK | constants2.X_OK);
    return null;
  });
  if (found2.ok) return found2.value;
  const isLast = codeOf(found2.error) !== "ENOENT" || dirname5(folder) === folder;
  return isLast ? reasonOf(found2.error) : creatable(dirname5(folder));
};
var unwritable = (file) => {
  const found2 = attempt(() => {
    if (statSync3(file).isDirectory()) return "is a folder where a file should be";
    accessSync2(file, constants2.W_OK);
    return null;
  });
  if (found2.ok) return found2.value;
  return codeOf(found2.error) === "ENOENT" ? creatable(dirname5(file)) : reasonOf(found2.error);
};
var assertWritable = (root2, extra = []) => {
  const files = [ledgerFile(root2), allowFile(root2), countsFile(root2), lockFile(root2), ...extra];
  for (const file of files) {
    if (!file) continue;
    const why = unwritable(file);
    if (why) throw new Error(`${file} ${why}, so nothing was sent. Fix that path, then try again`);
  }
};

// src/phase/io/providers/allow.ts
var chosen = (root2, name2) => {
  const { providers: providers2, problems } = loadProviders(root2);
  const [own2] = problems.filter(
    ({ key }) => key === `providers.${name2}` || key.startsWith(`providers.${name2}.`)
  );
  if (own2) throw new Error(`${own2.key} ${own2.message} (.phaseproof/config.json)`);
  const provider = Object.hasOwn(providers2, name2) ? providers2[name2] : void 0;
  if (provider) return provider;
  const known = Object.keys(providers2).join(", ");
  throw new Error(`${name2} is not a provider. Known: ${known}`);
};
var programOf = (root2, name2, asked2) => {
  const { provider, env } = asked2;
  if (provider.kind !== "command") return null;
  const program2 = provider.command[0] ?? "";
  const path = resolveProgram(root2, program2, env);
  if (!path) throw new Error(`${program2} was not found on PATH, so ${name2} cannot be allowed`);
  if (/\.(cmd|bat)$/i.test(path)) {
    throw new Error(
      `${path} is a .cmd or .bat file, which phaseproof does not run. Point the provider's command at the .exe, or at node and the script`
    );
  }
  return { path, resolved: realOf(path) };
};
var repairLedger = (root2) => {
  if (readLedger(root2).ok) return;
  if (existsSync4(ledgerFile(root2))) {
    renameSync(ledgerFile(root2), `${ledgerFile(root2)}.damaged-${Date.now()}`);
  }
  writeAllowed(root2, { ...readAllowed(root2), ledger: { count: 0, head: "" } });
};
var keyLine = (provider) => {
  if (provider.kind !== "http") return "Key: none; the tool uses its own sign-in.";
  return provider.keyEnv ? `Key: read from the environment variable ${provider.keyEnv}, never written to a file.` : "Key: none needed.";
};
var warnings = (provider) => {
  const isPlain2 = provider.kind === "http" && new URL(provider.baseUrl).protocol === "http:" && !isLocalHost(provider);
  return isPlain2 ? ["Warning: this address is not encrypted, so the phase travels in clear text."] : [];
};
var report = (name2, { provider, program: program2, phase }) => {
  const runs = program2 && provider.kind === "command" ? `${program2.path} ${provider.command.slice(1).join(" ")}` : where(provider);
  return [
    ...warnings(provider),
    `${name2} allowed (${provider.kind}): ${runs}`,
    keyLine(provider),
    sees(provider),
    `Its round count for phase ${phase} starts again. Undo with: phaseproof allow --remove ${name2}`
  ];
};
var record = (root2, name2, granted) => {
  const { provider, hash: hash2, program: program2, phase } = granted;
  const allowed2 = readAllowed(root2);
  const entry2 = {
    settings: provider,
    hash: hash2,
    ...program2,
    allowedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  writeAllowed(root2, { ...allowed2, providers: { ...allowed2.providers, [name2]: entry2 } });
  appendLedger(root2, { type: "reset", provider: name2, phase });
  resetCounts(root2, { phase, provider: name2 });
};
var allowProvider = (root2, name2, env = process.env) => {
  assertWritable(root2);
  const provider = chosen(root2, name2);
  const program2 = programOf(root2, name2, { provider, env });
  const hash2 = settingsHash(provider);
  const granted = { provider, hash: hash2, program: program2, phase: padPhase(currentPhase(root2)) };
  repairLedger(root2);
  record(root2, name2, granted);
  return report(name2, granted);
};
var removeProvider = (root2, name2) => {
  const allowed2 = readAllowed(root2);
  if (!Object.hasOwn(allowed2.providers, name2)) throw new Error(`${name2} is not allowed`);
  const rest2 = Object.entries(allowed2.providers).filter(([other2]) => other2 !== name2);
  writeAllowed(root2, { ...allowed2, providers: Object.fromEntries(rest2) });
  return `${name2} is no longer allowed`;
};

// src/phase/roles/assemble.ts
var hashFor = (providers2, name2) => {
  const provider = providers2[name2];
  return provider ? settingsHash(provider) : null;
};
var signedIn = (row2, providers2, all) => {
  const outside3 = all.filter((other2) => other2.role === row2.role);
  const first2 = row2.first && {
    ...row2.first,
    settings: hashFor(providers2, row2.first.provider)
  };
  return { ...row2, ...first2 ? { first: first2 } : {}, ...outside3.length ? { outside: outside3 } : {} };
};
var assembleRoles = (section, loaded) => {
  const { providers: providers2 } = loaded;
  const raw = section.present ? section.raw : void 0;
  const resolved = resolveRoles(raw, Object.keys(providers2));
  const outside3 = resolved.outside.map((other2) => ({
    ...other2,
    settings: hashFor(providers2, other2.provider)
  }));
  const table2 = resolved.table.map((row2) => signedIn(row2, providers2, outside3));
  const usesProviders = outside3.length > 0 || table2.some((row2) => row2.first);
  return {
    present: section.present,
    table: table2,
    outside: outside3,
    problems: [...resolved.problems, ...usesProviders ? loaded.problems : []]
  };
};

// src/phase/io/roles/load.ts
var readRolesSection = (root2) => {
  const raw = readSettings(ppPath(root2, "config.json"), null);
  return isRecord(raw) && Object.hasOwn(raw, CONFIG_KEYS.roles) ? { present: true, raw: raw[CONFIG_KEYS.roles] } : { present: false };
};
var loadRoles = (root2) => assembleRoles(readRolesSection(root2), loadProviders(root2));

// src/phase/io/config-hash.ts
var configHash = (root2) => {
  const { checks, docPaths } = loadConfig(root2);
  const roles2 = loadRoles(root2);
  const signed = roles2.present ? { checks, docPaths, roles: signedRoles(roles2.table) } : { checks, docPaths };
  return sha256(JSON.stringify(signed));
};
var configWhat = (root2) => loadRoles(root2).present ? "checks, doc paths or roles" : "checks or doc paths";
var configChanged = (root2, phase) => {
  const signed = loadApproval(root2, phase)?.configHash;
  return Boolean(signed) && signed !== configHash(root2);
};

// src/phase/roles/applied.ts
var digestOfLines = (lines3) => sha256(lines3.join("\n"));
var startIn = (line) => {
  const entry2 = readOrDefault(() => parseJson(line), null);
  return isRecord(entry2) ? entry2 : null;
};
var WORKING = ROLES.filter((role2) => !BEFORE_SIGNATURE.includes(role2));
var ran = ({ model, effort }) => `${model ?? "none"}/${effort ?? "none"}`;
var difference = (entry2, signed, phase) => {
  const { role: role2, model, effort } = entry2;
  const wanted = `${signed.model}/${signed.effort}`;
  if (entry2["phase"] !== phase) {
    return `${role2} was started for phase ${entry2["phase"] ?? "none"} (${ran(entry2)}) but the approval signed ${wanted} for phase ${phase}`;
  }
  if (signed.model === model && signed.effort === effort) return null;
  return `${role2} was started on ${model}/${effort} but the approval signed ${wanted}`;
};
var mismatch = (line, approval, phase) => {
  const entry2 = startIn(line);
  const role2 = entry2?.["role"];
  const signed = isOneOf(WORKING, role2) ? signedRow(approval, role2) : null;
  return entry2 && signed ? difference(entry2, signed, phase) : null;
};
var seenBy = (approval) => {
  if (!isRecord(approval) || !Array.isArray(approval["roles"])) return null;
  const count3 = approval["appliedCount"];
  if (typeof count3 !== "number" || !Number.isInteger(count3)) return null;
  return { count: count3, digest: approval["appliedDigest"] };
};
var unsignedStartIn = (lines3, approval, phase) => {
  const seen = seenBy(approval);
  if (!seen) return null;
  const isRewound = lines3.length < seen.count || seen.digest && digestOfLines(lines3.slice(0, seen.count)) !== seen.digest;
  if (isRewound) {
    return `the record of agent starts (${lines3.length} lines) no longer begins with the ${seen.count} lines the approval saw: it was rewound or replaced`;
  }
  for (const line of lines3.slice(seen.count)) {
    const found2 = mismatch(line, approval, phase);
    if (found2) return found2;
  }
  return null;
};
var lastStartOf = (text, role2, phase) => {
  const starts = text.split("\n").map(startIn);
  const found2 = starts.findLast(
    (entry2) => entry2?.["role"] === role2 && entry2["phase"] === phase && isChoice(entry2)
  );
  return isChoice(found2) ? { model: found2.model, effort: found2.effort } : null;
};

// src/phase/io/roles/applied.ts
var appliedFile = (root2) => ppPath(root2, "runs", "roles-applied.jsonl");
var recordLines = (root2) => (readText(appliedFile(root2)) ?? "").split("\n").filter(Boolean);
var appliedState = (root2) => {
  const lines3 = recordLines(root2);
  return { appliedCount: lines3.length, appliedDigest: digestOfLines(lines3) };
};
var unsignedStart = (root2, phase, approval) => unsignedStartIn(recordLines(root2), approval, phase);
var appliedFor = (root2, role2, phase) => {
  const text = readText(appliedFile(root2));
  return text === null ? null : lastStartOf(text, role2, phase);
};

// src/phase/io/roles/first.ts
var REVIEW_ROLES = { docs: "doc-reviewer", code: "code-reviewer" };
var reviewRole = (root2, kind) => {
  const role2 = Object.entries(REVIEW_ROLES).find(([name2]) => name2 === kind)?.[1];
  return role2 ? loadRoles(root2).table.find((row2) => row2.role === role2) : void 0;
};
var firstEntry = (root2, kind) => reviewRole(root2, kind)?.first ?? null;

// src/reviews/io/facts.ts
import { readdirSync as readdirSync4, statSync as statSync4 } from "node:fs";
import { join as join10 } from "node:path";

// src/reviews/facts.ts
var LEARNINGS = "docs/learnings.md";
var ADR_LINE = "Applies to";
var ADR_APPLIES = new RegExp(`^\\*\\*${ADR_LINE}:\\*\\*\\s*(.*)$`, "i");
var BULLET2 = /^\s*(?:[-*+]|\d+[.)])\s+/;
var APPLIES = "(applies to:";
var MAX_PATTERN = 200;
var TEXT_MAX = 250;
var clip = (text, max) => text.length > max ? `${text.slice(0, max - 3)}...` : text;
var patternsOf = (list) => list.split(",").map((pattern2) => pattern2.trim().replace(/^`|`$/g, "").replace(/^\.\//, "").trim()).filter(
  (pattern2) => pattern2 && pattern2.length <= MAX_PATTERN && pattern2.toLowerCase() !== "none"
);
var learning = (line) => {
  const end = line.trimEnd();
  if (!end.endsWith(")")) return null;
  const at4 = [...end.matchAll(/\(applies to:/gi)].at(-1)?.index;
  if (at4 === void 0) return null;
  const head = BULLET2.exec(end.slice(0, at4));
  if (!head) return null;
  const text = end.slice(head[0].length, at4).trim();
  return text ? { text, list: end.slice(at4 + APPLIES.length, -1) } : null;
};
var withId = (fact, body = fact.text) => {
  const whole2 = `${fact.source}
${body}
${fact.patterns.join(",")}`;
  return { ...fact, id: sha256(whole2).slice(0, 10) };
};
var learned = (source, lines3) => lines3.flatMap((line, index) => {
  const found2 = learning(line);
  const patterns = found2 ? patternsOf(found2.list) : [];
  if (!found2 || !patterns.length) return [];
  return [withId({ source, line: index + 1, text: found2.text, patterns })];
});
var decided = (source, lines3) => {
  const at4 = lines3.findIndex((line) => ADR_APPLIES.test(line));
  const patterns = patternsOf(ADR_APPLIES.exec(lines3[at4] ?? "")?.[1] ?? "");
  if (!patterns.length) return [];
  const heading3 = lines3.find((line) => /^#\s+\S/.test(line)) ?? source;
  const text = `decision: ${heading3.replace(/^#\s+/, "")}. Read it before changing this file`;
  return [withId({ source, line: at4 + 1, text, patterns }, lines3.join("\n"))];
};
var factsIn = (source, text) => {
  const lines3 = text.replace(/\r/g, "").split("\n");
  return source === LEARNINGS ? learned(source, lines3) : decided(source, lines3);
};
var isAbout = (fact, path) => fact.patterns.some((pattern2) => globMatches(pattern2, path));
var specificity = (fact, path) => fact.patterns.filter((pattern2) => globMatches(pattern2, path)).map((pattern2) => (pattern2.split("*")[0] ?? "").length).reduce((longest, length) => Math.max(longest, length), 0);
var about = (facts4, path) => facts4.filter((fact) => isAbout(fact, path)).sort((first2, second) => specificity(second, path) - specificity(first2, path));
var covering = (facts4, paths2) => facts4.filter((fact) => paths2.some((path) => isAbout(fact, path)));
var describe2 = (fact, checked3) => `- [${fact.id}] ${fact.source}:${fact.line} ${clip(fact.text, TEXT_MAX)} (${checked3})`;

// src/reviews/rulings.ts
var RULING = /^\s*(?:[-*+]|\d+[.)])\s*\[([0-9a-f]{10})\][ \t]*(?:[^\s:]+:\d+[ \t]*[-–—:]+[ \t]*|(?:[-–—:][ \t]*)*)(holds|broken|outdated)\b(?![ \t]*\|)/i;
var ANY_ID = /^\s*(?:[-*+]|\d+[.)])\s*\[([0-9a-f]{10})\]/i;
var DEPENDENT = /^\s*(?:[-*+]|\d+[.)])\s*\[([0-9a-f]{10})\][ \t]*(?:[-–—:][ \t]*)*(holds|broken)(?=$|[\s–—(]|[-.,:;!](?:\s|$))(?![ \t]*[|/][ \t]*(?:holds|broken)\b)/i;
var TITLES = {
  facts: /^(?:#{1,6}\s+)?facts\b[^a-z]*$/i,
  dependents: /^(?:#{1,6}\s+)?dependents\b[^a-z]*$/i
};
var GIVEN = /\((?:not checked by a gate yet|checked at the phase \d+ gate)\)\s*$/i;
var TEMPLATE = /\b(?:holds|broken|outdated)\s*[|/]\s*(?:holds|broken|outdated)\b/i;
var WORDS = ["broken", "outdated", "holds"];
var isClosed = (level, hashes) => hashes !== void 0 && level !== null && (level === 0 || hashes <= level);
var levelAfter = (title, level, line) => {
  const hashes = /^(#{1,6})\s/.exec(line)?.[1]?.length;
  const other2 = title === "facts" ? "dependents" : "facts";
  if (TITLES[title].test(line.trim())) return hashes ?? 0;
  return TITLES[other2].test(line.trim()) || isClosed(level, hashes) ? null : level;
};
var sectionLines = (review2, title) => {
  const before = { level: null, lines: [] };
  const text = String(review2 ?? "").replace(/\r/g, "");
  return text.split("\n").reduce(({ level, lines: lines3 }, raw) => {
    const line = raw.replace(/\*\*|`/g, "");
    const next2 = levelAfter(title, level, line);
    if (next2 !== null) lines3.push(line);
    return { level: next2, lines: lines3 };
  }, before).lines;
};
var saidOn = (line, rest2) => {
  if (TEMPLATE.test(rest2)) return void 0;
  if (/\bbroken\b/i.test(rest2)) return "broken";
  const word2 = RULING.exec(line)?.[2]?.toLowerCase();
  return WORDS.find((known) => known === word2);
};
var rulingOn = (line) => {
  const found2 = ANY_ID.exec(line);
  if (!found2 || GIVEN.test(line)) return [];
  const said = saidOn(line, line.slice(found2[0].length));
  return said ? [[(found2[1] ?? "").toLowerCase(), said]] : [];
};
var rulings = (review2) => {
  const worst = /* @__PURE__ */ new Map();
  for (const [id, said] of sectionLines(review2, "facts").flatMap(rulingOn)) {
    const before = worst.get(id);
    if (!before || WORDS.indexOf(said) < WORDS.indexOf(before)) worst.set(id, said);
  }
  return worst;
};
var brokenRulings = (review2) => [...rulings(review2)].filter(([, said]) => said === "broken").map(([id]) => id);
var dependentRulings = (review2) => {
  const worst = /* @__PURE__ */ new Map();
  for (const line of sectionLines(review2, "dependents")) {
    const [, id, word2] = DEPENDENT.exec(line) ?? [];
    if (!id || !word2) continue;
    const said = word2.toLowerCase() === "broken" ? "broken" : "holds";
    if (said === "broken" || !worst.has(id.toLowerCase())) worst.set(id.toLowerCase(), said);
  }
  return worst;
};
var judge = (facts4, bound, review2) => {
  const said = rulings(review2);
  return {
    holds: bound.filter((fact) => said.get(fact.id) === "holds"),
    broken: facts4.filter((fact) => said.get(fact.id) === "broken"),
    outdated: bound.filter((fact) => said.get(fact.id) === "outdated"),
    unruled: bound.filter((fact) => !said.has(fact.id))
  };
};

// src/reviews/io/facts.ts
var MAX_SOURCE = 256 * 1024;
var recordFile = (root2) => ppPath(root2, "runs", "facts.json");
var readSource = (root2, path) => {
  const file = join10(root2, path);
  const isSmall = readOrDefault(() => statSync4(file).size <= MAX_SOURCE, false);
  return isSmall ? readText(file) : null;
};
var decisions = (root2) => readOrDefault(
  () => readdirSync4(join10(root2, "docs", "decisions")).filter((name2) => name2.toLowerCase().endsWith(".md")).sort().map((name2) => `docs/decisions/${name2}`),
  []
);
var loadFacts = (root2) => [LEARNINGS, ...decisions(root2)].flatMap((source) => {
  const text = readSource(root2, source);
  return text ? factsIn(source, text) : [];
});
var factsFor = (root2, path, facts4 = loadFacts(root2)) => about(facts4, path);
var factsCovering = (root2, paths2, facts4 = loadFacts(root2)) => covering(facts4, paths2);
var recorded = (root2) => readJson(recordFile(root2), {});
var checkedAt = (root2, fact) => {
  const record3 = recorded(root2);
  const entry2 = isRecord(record3) ? record3[fact.id] : void 0;
  const phase = isRecord(entry2) ? entry2["phase"] : void 0;
  return typeof phase === "string" ? `checked at the phase ${phase} gate` : "not checked by a gate yet";
};
var describeFact = (root2, fact) => describe2(fact, checkedAt(root2, fact));
var judgeFacts = (root2, paths2, review2) => {
  const facts4 = loadFacts(root2);
  return judge(facts4, covering(facts4, paths2), review2);
};
var confirmFacts = (root2, phase, facts4) => {
  if (!facts4.length) return 0;
  const held2 = recorded(root2);
  const record3 = isRecord(held2) ? held2 : {};
  const at4 = (/* @__PURE__ */ new Date()).toISOString();
  const entries2 = facts4.map(({ id, source, line }) => [id, { phase, at: at4, source, line }]);
  writeJson(recordFile(root2), { ...record3, ...Object.fromEntries(entries2) });
  return facts4.length;
};

// src/gate/io/budget.ts
import { lstatSync as lstatSync4, readFileSync as readFileSync3 } from "node:fs";
import { join as join11 } from "node:path";

// src/gate/budget.ts
var countsForBudget = (relativePath, docPaths) => relativePath !== ".phaseproof" && !relativePath.startsWith(".phaseproof/") && !isDoc(relativePath, docPaths);
var linesIn = (text) => {
  if (!text || text.includes("\0")) return 0;
  return text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
};
var overBudget = (budget, used) => {
  if (!budget || !used) return null;
  const over = ["lines", "files"].flatMap((unit) => {
    const limit = budget[unit];
    return limit !== null && used[unit] > limit ? [`${used[unit]} ${unit} (budget ${limit})`] : [];
  });
  return over.length ? over.join(" and ") : null;
};

// src/gate/git-output.ts
var nulList = (output2) => output2.split("\0").filter(Boolean);
var nameStatus = (output2) => {
  const records = nulList(output2).values();
  const entries2 = [];
  for (const code of records) {
    const from = records.next().value ?? "";
    const isPair2 = code.startsWith("R") || code.startsWith("C");
    const to = isPair2 ? records.next().value ?? "" : from;
    entries2.push({ code: isPair2 ? code.slice(0, 1) : code, from, to });
  }
  return entries2;
};
var treeEntries = (output2) => nulList(output2).map((entry2) => {
  const tab = entry2.indexOf("	");
  const [, type = "", oid = ""] = entry2.slice(0, tab).split(" ");
  return { path: entry2.slice(tab + 1), type, oid };
});
var plusPath = (line) => {
  const written4 = line.slice(4);
  if (!written4.startsWith('"')) return sideB(written4.replace(/\t$/, ""));
  const unquoted6 = attempt(() => parseJson(written4.split("	", 1)[0] ?? ""));
  return unquoted6.ok && typeof unquoted6.value === "string" ? sideB(unquoted6.value) : null;
};
var sideB = (path) => path.startsWith("b/") ? path.slice(2) : null;
var numstat = (output2) => {
  const records = output2.split("\0").values();
  const entries2 = [];
  for (const record3 of records) {
    if (!record3) continue;
    const [added2, deleted, ...rest2] = record3.split("	");
    const inline2 = rest2.join("	");
    if (!inline2) records.next();
    const path = inline2 || (records.next().value ?? "");
    entries2.push({ path, changedLines: (Number(added2) || 0) + (Number(deleted) || 0) });
  }
  return entries2;
};

// src/gate/test-files.ts
var TEST_FILE = [
  /\.(?=(c|m)?[jt]sx?$)(?<=(^|\/)(tests?|__tests__|spec)\/.+\.)/,
  /\.(test|spec|cy)\.(c|m)?[jt]sx?$/,
  /_(test|spec)\.(c|m)?[jt]sx?$/,
  /\.(?=py$)(?<=(^|\/)(tests?\/.+|test_[^/]+|[^/]+_test|tests|conftest)\.)/,
  /_test\.go$/,
  /\.(?=rb$)(?<=(^|\/)(spec|test)\/.+\.)|_(spec|test)\.rb$/,
  /\.(?=rs$)(?<=(^|\/)tests\/.+\.)/,
  /(^|\/)[A-Z]\w*(Tests?|Spec|IT)\.(java|kt|cs|swift)$/,
  /\.(?=(java|kt)$)(?<=(^|\/)src\/test\/.+\.)/
];
var NOT_TEST = /(^|\/)(fixtures?|__fixtures__|__snapshots__|testdata|mocks?|__mocks__)\//;
var TEST_GLOBS = [
  "**/test/**",
  "**/tests/**",
  "**/__tests__/**",
  "**/spec/**",
  "**/*.test.*",
  "**/*.spec.*",
  "**/*.cy.*",
  "**/*_test.*",
  "**/*_spec.*",
  "**/test_*.py",
  "**/tests.py",
  "**/conftest.py",
  "**/*Test.*",
  "**/*Tests.*",
  "**/*Spec.*",
  "**/*IT.*",
  "**/*.rs"
];
var isTestFile = (path) => !NOT_TEST.test(path) && TEST_FILE.some((pattern2) => pattern2.test(path));
var BESIDE_TESTS = /(^|\/)(test|tests|__tests__|fixtures|fixture|__fixtures__|__snapshots__|testdata|__mocks__)\//;
var isTestOrBesideTests = (path) => isTestFile(path) || BESIDE_TESTS.test(path);

// src/gate/skips.ts
var LANGUAGES = [
  [/\.(c|m)?[jt]sx?$/, "js"],
  [/\.py$/, "py"],
  [/\.go$/, "go"],
  [/\.rb$/, "rb"],
  [/\.rs$/, "rs"],
  [/\.(java|kt)$/, "jvm"],
  [/\.cs$/, "cs"],
  [/\.swift$/, "swift"]
];
var SKIPS = {
  js: [
    /\b(it|test|describe|context|suite|bench)(\.concurrent)?\.(skip|only|todo|fixme|skipIf|runIf)\b/,
    /(?<![\w.$])(xit|xdescribe|xtest|xcontext|fit|fdescribe|fcontext)\s*\(/,
    /\{[^{}]*\b(skip|only|todo)\s*:\s*(true|['"`])/,
    /\b(t|this|ctx|context)\.skip\s*\(/
  ],
  py: [
    /\bpytest\.mark\.(skip|skipif|xfail)\b/,
    /\.skipTest\s*\(/,
    /@(unittest\.)?(skip(If|Unless)?|expectedFailure)\b/,
    /\bpytest\.skip\s*\(/,
    /\bSkipTest\s*\(/
  ],
  go: [/\b(t|b|f|tb)\.Skip(Now|f)?\s*\(/],
  rb: [
    /^\s*(xit|xspecify|xexample|xdescribe|xcontext|fit|fdescribe|fcontext|fspecify)\b\s*[('"]/,
    /^\s*(skip|pending)\b(\s*[('"]|\s*$)/,
    /\b(skip|pending|focus)\s*:\s*(true|['"])/,
    /(^|[\s,(]):focus\b/
  ],
  rs: [/#\[ignore\b/],
  jvm: [/@(Disabled\w*|Ignore)\b/, /@Test\s*\([^)@]*(?:@(?!Test\s*\()[^)@]*)*enabled\s*=\s*false/],
  cs: [/\[\s*(Ignore|Explicit)\b/, /\bSkip\s*=\s*"/],
  swift: [/\bXCTSkip\w*\s*\(/, /@Test\s*\([^)@]*(?:@(?!Test\s*\()[^)@]*)*\.disabled/]
};
var languageOf = (path) => LANGUAGES.find(([pattern2]) => pattern2.test(path))?.[1] ?? null;
var isSkipLine = (path, line) => {
  const language = languageOf(path);
  return language !== null && SKIPS[language].some((pattern2) => pattern2.test(line));
};
var isWatched = (path) => isTestFile(path) || languageOf(path) === "rs";

// src/gate/tampering.ts
var SHOWN = 120;
var skip = (file, line) => ({ file, line: line.trim().slice(0, SHOWN) });
var skippedInSection = ([header = "", ...lines3]) => {
  const file = plusPath(header);
  if (!file || !isWatched(file)) return [];
  return lines3.filter((line) => line.startsWith("+") && isSkipLine(file, line.slice(1))).map((line) => skip(file, line.slice(1)));
};
var skippedInDiff = (diff) => {
  const lines3 = diff.split("\n");
  const starts = lines3.flatMap(
    (line, at4) => line.startsWith("+++ ") && lines3[at4 - 1]?.startsWith("--- ") ? [at4] : []
  );
  return starts.flatMap((start4, at4) => skippedInSection(lines3.slice(start4, starts[at4 + 1])));
};
var skippedInNewFile = (file, text) => {
  const hit = text.split("\n").find((line) => isSkipLine(file, line));
  return hit ? [skip(file, hit)] : [];
};
var deletedIn = (entries2) => entries2.filter(
  ({ code, from, to }) => isTestFile(from) && (code === "D" || code === "R" && !isTestFile(to))
).map(({ from }) => from);
var goneFromDisk = ({ head, staged, movedTo, isFile }) => {
  const stagedAway = new Set(
    staged.filter(({ code, to }) => code === "R" && isTestFile(to) && isFile(to)).map(({ from }) => from)
  );
  return [...head.keys()].filter(
    (path) => !isFile(path) && !stagedAway.has(path) && !movedTo.has(head.get(path) ?? "")
  );
};
var removedTests = (state) => {
  const { tracked, committed, staged, isFile } = state;
  const isLost = (path) => !tracked.has(path) || !isFile(path);
  const stagedLost = staged.filter(({ code, from, to }) => code === "R" && isTestFile(from) && !isFile(to)).map(({ from }) => from);
  const deleted = [...deletedIn(committed), ...deletedIn(staged)].filter(isLost);
  return [.../* @__PURE__ */ new Set([...deleted, ...stagedLost, ...goneFromDisk(state)])];
};
var allowedRemovals = (list) => {
  const items2 = String(list ?? "").split(/[,\n]+/).map((item) => item.trim().replace(/^`|`$/g, "")).filter((item) => item && item.toLowerCase() !== "none");
  return (path) => items2.some((item) => path === item || item.endsWith("/") && path.startsWith(item));
};
var isCommitId = (base2) => typeof base2 === "string" && /^[0-9a-f]{7,64}$/.test(base2);

// src/gate/io/git.ts
import { spawnSync as spawnSync2 } from "node:child_process";
var NO_PLANTED_REPOSITORY = ["-c", "safe.bareRepository=explicit"];
var MAX_OUTPUT_BYTES = 256 * 1024 * 1024;
var GIT_TIMEOUT_MS2 = 2e4;
var spawnGit = (cwd, args, { input, timeoutMs = GIT_TIMEOUT_MS2, env } = {}) => spawnSync2("git", ["--no-optional-locks", ...NO_PLANTED_REPOSITORY, ...args], {
  cwd,
  input,
  env,
  encoding: "utf8",
  maxBuffer: MAX_OUTPUT_BYTES,
  timeout: timeoutMs
});
var LITERAL = ["--literal-pathspecs", "-c", "core.quotePath=false"];

// src/gate/io/budget.ts
var MAX_COUNTED_BYTES = 1024 * 1024;
var lineCount = (file) => readOrDefault(() => {
  const found2 = lstatSync4(file);
  if (!found2.isFile() || found2.size > MAX_COUNTED_BYTES) return 0;
  return linesIn(readFileSync3(file, "utf8"));
}, 0);
var changes = (root2, base2) => {
  const flags = ["--no-ext-diff", "--no-textconv", "-M", "--relative", "--numstat", "-z"];
  const tracked = spawnGit(root2, [...LITERAL, "diff", ...flags, base2, "--", "."]);
  const listing2 = [...LITERAL, "ls-files", "--others", "--exclude-standard", "-z", "--", "."];
  const untracked = spawnGit(root2, listing2);
  if (tracked.status !== 0 || untracked.status !== 0) return null;
  return { tracked: numstat(tracked.stdout), untracked: nulList(untracked.stdout) };
};
var measure = (root2, base2) => {
  if (!isCommitId(base2)) return null;
  const { docPaths } = loadConfig(root2);
  const found2 = changes(root2, base2);
  if (!found2) return null;
  const isCounted = (path) => Boolean(path) && countsForBudget(path, docPaths);
  const tracked = found2.tracked.filter(({ path }) => isCounted(path));
  const files = new Set(tracked.map(({ path }) => path));
  const untracked = found2.untracked.filter((path) => isCounted(path) && !files.has(path));
  const newLines = untracked.reduce((sum, path) => sum + lineCount(join11(root2, path)), 0);
  return {
    lines: tracked.reduce((sum, entry2) => sum + entry2.changedLines, newLines),
    files: (/* @__PURE__ */ new Set([...files, ...untracked])).size
  };
};

// src/gate/io/checks.ts
import { spawnSync as spawnSync3 } from "node:child_process";

// src/gate/checks.ts
var CHECK_TIMEOUT_MS = 10 * 60 * 1e3;
var SHOWN_LINES = 20;
var outputTail = (output2, failure2) => {
  const lines3 = output2.trimEnd().split(/\r?\n/).slice(-SHOWN_LINES);
  return [...lines3, ...failure2 === void 0 ? [] : [`phaseproof: ${failure2}`]].join("\n").trim();
};
var allPassed = (results) => results.length > 0 && results.every((result) => result.code === 0);

// src/gate/io/checks.ts
var GRACE_MS = 3e4;
var MAX_OUTPUT_BYTES2 = 64 * 1024 * 1024;
var runCheck = (root2, cmd, timeoutMs) => {
  const started = Date.now();
  const runner = pluginFile("scripts", "lib", "run-check.mjs");
  const result = spawnSync3(process.execPath, [runner, cmd, String(timeoutMs)], {
    cwd: root2,
    encoding: "utf8",
    maxBuffer: MAX_OUTPUT_BYTES2,
    timeout: timeoutMs + GRACE_MS
  });
  const output2 = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  return {
    cmd,
    code: typeof result.status === "number" ? result.status : 1,
    ms: Date.now() - started,
    tail: outputTail(output2, result.error?.message)
  };
};
var runChecks = (root2, commands, timeoutMs = CHECK_TIMEOUT_MS) => commands.map((cmd) => runCheck(root2, cmd, timeoutMs));

// src/gate/io/fingerprint.ts
import { lstatSync as lstatSync5, readlinkSync as readlinkSync3 } from "node:fs";
import { join as join12 } from "node:path";

// src/gate/fingerprint.ts
var isCodeFile = (relativePath, docPaths) => !inStateDir(relativePath) && !isDoc(relativePath, docPaths);
var isHashes = (value2) => isRecord(value2) && Object.values(value2).every((hash2) => typeof hash2 === "string");
var isFingerprint = (value2) => isRecord(value2) && isHashes(value2["tracked"]) && isHashes(value2["untracked"]);
var sideOf = (fingerprint, path) => {
  if (Object.hasOwn(fingerprint.tracked, path)) return "tracked";
  return Object.hasOwn(fingerprint.untracked, path) ? "untracked" : null;
};
var hashOf2 = (fingerprint, path) => Object.hasOwn(fingerprint.tracked, path) ? fingerprint.tracked[path] : fingerprint.untracked[path];
var pathsOf = ({ tracked, untracked }) => [
  ...Object.keys(tracked),
  ...Object.keys(untracked)
];
var driftSince = (before, now2) => {
  const paths2 = [.../* @__PURE__ */ new Set([...pathsOf(before), ...pathsOf(now2)])].sort();
  const moved2 = paths2.filter((path) => {
    const isKept = sideOf(before, path) !== null && sideOf(now2, path) !== null;
    return !isKept || hashOf2(before, path) !== hashOf2(now2, path);
  });
  const isKnown = (path) => sideOf(before, path) !== null || sideOf(now2, path) === "tracked";
  return { changed: moved2.filter(isKnown), fresh: moved2.filter((path) => !isKnown(path)) };
};
var foldedFingerprint = ({ tracked, untracked }) => {
  const entries2 = Object.entries({ ...tracked, ...untracked });
  return sha256(JSON.stringify([entries2.sort(([a], [b]) => a < b ? -1 : 1), []]));
};
var firstFew = (paths2, shown5) => `${paths2.slice(0, shown5).join(", ")}${paths2.length > shown5 ? ` and ${paths2.length - shown5} more` : ""}`;

// src/gate/io/fingerprint.ts
var git = (root2, args, input) => spawnGit(root2, [...LITERAL, ...args], input === void 0 ? {} : { input });
var hasTimedOut = (result) => Boolean(result.error || result.signal);
var standIn = (file) => readOrDefault(() => {
  const found2 = lstatSync5(file);
  if (found2.isSymbolicLink()) return `link:${sha256(readlinkSync3(file))}`;
  return found2.isFile() ? null : "not-a-file";
}, "deleted");
var objectIds = (root2, paths2) => {
  if (!paths2.length) return { hashes: {}, hasTimedOut: false };
  if (paths2.some((path) => path.includes("\n"))) return { hashes: null, hasTimedOut: false };
  const input = `${paths2.map((path) => join12(root2, path)).join("\n")}
`;
  const result = git(root2, ["hash-object", "--no-filters", "--stdin-paths"], input);
  const oids = result.status === 0 ? result.stdout.trim().split("\n") : [];
  const hashes = oids.length === paths2.length ? Object.fromEntries(paths2.map((path, at4) => [path, oids[at4] ?? ""])) : null;
  return { hashes, hasTimedOut: hasTimedOut(result) };
};
var contentHashes = (root2, paths2) => {
  const looked = paths2.map((path) => [path, standIn(join12(root2, path))]);
  const others = looked.flatMap(
    ([path, found2]) => found2 === null ? [] : [[path, found2]]
  );
  const plain3 = looked.filter(([, found2]) => found2 === null).map(([path]) => path);
  const read3 = objectIds(root2, plain3);
  const hashes = read3.hashes && { ...Object.fromEntries(others), ...read3.hashes };
  return { hashes, hasTimedOut: read3.hasTimedOut };
};
var failed = (reason2) => ({ fingerprint: null, reason: reason2 });
var LATE_LISTING = "git took longer than 20 seconds to list the changed files";
var LATE_HASHING = "git took longer than 20 seconds to hash the changed files";
var changedCode = (root2, base2) => {
  const { docPaths } = loadConfig(root2);
  const flags = ["--no-ext-diff", "--no-textconv", "--no-renames", "--relative", "--name-only"];
  const diff = git(root2, ["diff", ...flags, "-z", base2, "--", "."]);
  const others = git(root2, ["ls-files", "--others", "--exclude-standard", "-z", "--", "."]);
  const isLate = hasTimedOut(diff) || hasTimedOut(others);
  const codeOf5 = (result) => nulList(result.stdout).filter((path) => isCodeFile(path, docPaths));
  const isListed2 = diff.status === 0 && others.status === 0;
  const files = isListed2 ? { tracked: codeOf5(diff), untracked: codeOf5(others) } : null;
  return { files, reason: isLate ? LATE_LISTING : void 0 };
};
var readFingerprint = (root2, base2) => {
  if (!isCommitId(base2)) return failed();
  const { files, reason: reason2 } = changedCode(root2, base2);
  if (!files) return failed(reason2);
  const tracked = contentHashes(root2, files.tracked);
  const untracked = contentHashes(root2, files.untracked);
  if (tracked.hashes && untracked.hashes) {
    return { fingerprint: { tracked: tracked.hashes, untracked: untracked.hashes } };
  }
  const isSlow = tracked.hasTimedOut || untracked.hasTimedOut;
  return failed(isSlow ? LATE_HASHING : reason2);
};
var codeFingerprint = (root2, base2) => readFingerprint(root2, base2).fingerprint;
var fingerprintOf = (root2, phase, { kind, base: base2 }) => {
  if (kind === "docs") return scopeHash(root2, phase);
  const fingerprint = codeFingerprint(root2, base2);
  return fingerprint && foldedFingerprint(fingerprint);
};

// src/gate/io/locks.ts
import { lstatSync as lstatSync6 } from "node:fs";
import { isAbsolute as isAbsolute3, join as join13 } from "node:path";
var isRegularFile = (path) => readOrDefault(() => lstatSync6(path).isFile(), false);
var FILE_FAULTS = [
  [linkedPath, "is or sits under a symlink. Lock the real file."],
  [
    (root2, path) => !isRegularFile(join13(root2, path)),
    "does not exist yet, or is not a file. Write it before approval, or take it off **Locked tests:**."
  ],
  [
    (root2, path) => !exactCase(root2, path),
    "differs in upper and lower case from the file on disk. Use the exact name."
  ],
  [(_root, path) => !isTestFile(path), "does not look like a test file. Only tests can be locked."],
  [
    isTooLongToLock,
    "is over 16 MB, too long to be compared. Split it, or take it off **Locked tests:**."
  ]
];
var lockIssue = (root2, written4) => {
  if (isAbsolute3(written4) || written4.includes("\\")) {
    return `locked test ${written4}: write it as a path relative to the project folder, with forward slashes.`;
  }
  const path = toProjectPath(root2, written4);
  if (!path || path === ".phaseproof" || path.startsWith(".phaseproof/")) {
    return `locked test ${written4} is outside the project. List paths relative to the project folder.`;
  }
  const fault3 = FILE_FAULTS.find(([isFaulty]) => isFaulty(root2, path));
  return fault3 ? `locked test ${written4} ${fault3[1]}` : null;
};
var lockIssues = (root2, phase) => lockedTests(root2, phase).flatMap((path) => lockIssue(root2, path) ?? []);

// src/gate/review-drift.ts
var NOTHING = { changed: [], fresh: [] };
var notCompared = (why) => ({
  ...NOTHING,
  skipped: true,
  warning: `code changes made after the code review were not compared: ${why}`
});
var noBase = (isInGit2) => isInGit2 ? notCompared("the phase was approved before the repository had a commit") : NOTHING;
var unusable = (why) => ({ isUsable: false, why });
var readReviewRecord = ({ record: record3, reviewText, tool }) => {
  if (!record3) {
    return unusable(
      `there is no record of the code it saw. The record is made when the review is saved with ${tool}; a review saved another way, or a git call that timed out, leaves none`
    );
  }
  const written4 = isRecord(record3) ? record3 : {};
  if (written4["review"] !== sha256(reviewText)) {
    return unusable(
      `the review file is not the one that was recorded. It was changed some other way than ${tool}`
    );
  }
  const { fingerprint, error, base: base2 } = written4;
  if (isFingerprint(fingerprint)) return { isUsable: true, base: base2, fingerprint };
  return unusable(typeof error === "string" ? error : "the record is damaged");
};
var cannotRead = (reason2) => ({
  ...NOTHING,
  unknown: reason2 ? `${reason2}; run the gate again` : "git could not list or read the code as it is now (an unreadable file, or a file name with a line break, can cause this). Fix that, or gitignore the file"
});
var SHOWN2 = 5;
var withHidden = (drift, hidden) => hidden.length ? {
  ...drift,
  warning: `files marked assume-unchanged or skip-worktree are not compared with the review: ${firstFew(hidden, SHOWN2)}`
} : drift;
var hiddenEntries = (output2) => output2.split("\0").filter((entry2) => /^([a-z]|S) /.test(entry2)).map((entry2) => entry2.slice(2));

// src/gate/io/review-records.ts
import { rmSync } from "node:fs";
var CODE_REVIEW = /^\.phaseproof\/reviews\/phase-(\d{1,3})-code\.md$/;
var reviewRecordFile = (root2, phase) => ppPath(root2, "runs", `phase-${phase}-code-review.json`);
var docsRecordFile = (root2, phase) => ppPath(root2, "runs", `phase-${phase}-docs-review.json`);
var baseOf = (approval) => {
  if (!isRecord(approval)) return null;
  return approval["base"] ?? approval["head"] ?? null;
};
var savedReview = (root2, file, pattern2) => {
  const path = toProjectPath(root2, String(file ?? ""));
  const phase = path ? pattern2.exec(path)?.[1] : void 0;
  return phase !== void 0 && isActive(root2) ? phase : null;
};
var shortened = (base2) => {
  if (typeof base2 === "string" || Array.isArray(base2)) return `${base2.slice(0, 12)}`;
  throw new TypeError("the approval base is not text");
};
var recordReview = (root2, file, seen = null) => {
  const phase = savedReview(root2, file, CODE_REVIEW);
  if (phase === null) return false;
  const text = readText(reviewFile(root2, phase, "code"));
  const base2 = baseOf(loadApproval(root2, phase));
  if (!text || !base2) return false;
  const review2 = sha256(text);
  rmSync(reviewRecordFile(root2, phase), { force: true });
  const fingerprint = seen ?? codeFingerprint(root2, base2);
  const record3 = { phase, recordedAt: (/* @__PURE__ */ new Date()).toISOString(), base: base2, review: review2 };
  const written4 = fingerprint ? { ...record3, fingerprint } : {
    ...record3,
    error: `git could not list the code that differs from the approval's base ${shortened(base2)}`
  };
  writeJson(reviewRecordFile(root2, phase), written4);
  return Boolean(fingerprint);
};

// src/gate/io/review-drift.ts
var isInGit = (root2) => spawnGit(root2, [...LITERAL, "rev-parse", "--is-inside-work-tree"]).stdout?.trim() === "true";
var hiddenFromDiff = (root2) => {
  const result = spawnGit(root2, [...LITERAL, "ls-files", "-v", "-z", "--", "."]);
  return result.status === 0 ? hiddenEntries(result.stdout) : [];
};
var reviewDrift = (root2, phase, { approval, reviewText }) => {
  if (!baseOf(approval)) return noBase(isInGit(root2));
  const tool = hostsOther(root2) ? "the file tool of the session" : "the Write or Edit tool";
  const record3 = readJson(reviewRecordFile(root2, phase), null);
  const recorded2 = readReviewRecord({ record: record3, reviewText, tool });
  if (!recorded2.isUsable) return notCompared(recorded2.why);
  const now2 = readFingerprint(root2, recorded2.base);
  if (now2.fingerprint === null) return cannotRead(now2.reason);
  return withHidden(driftSince(recorded2.fingerprint, now2.fingerprint), hiddenFromDiff(root2));
};

// src/gate/io/tampering.ts
import { accessSync as accessSync3, constants as constants3, readFileSync as readFileSync4 } from "node:fs";
import { join as join14 } from "node:path";
var SETTINGS = ["diff.noprefix=false", "diff.mnemonicPrefix=false", "diff.renameLimit=0"];
var CONFIG = ["core.quotePath=false", ...SETTINGS].flatMap((setting) => ["-c", setting]);
var git2 = (root2, args, input) => spawnGit(root2, ["--literal-pathspecs", ...CONFIG, ...args], input === void 0 ? {} : { input });
var testDiff = (root2, flags) => {
  const order2 = `-O${pluginFile("scripts", "lib", "empty.order")}`;
  const plain3 = ["--no-ext-diff", "--no-textconv", "--text", "--no-color"];
  const prefixes = ["--src-prefix=a/", "--dst-prefix=b/", "--relative", order2, "-M75%"];
  const args = ["diff", ...plain3, ...prefixes, ...flags, "--", ...TEST_GLOBS];
  return spawnGit(root2, ["--glob-pathspecs", ...CONFIG, ...args]);
};
var listed2 = (root2, args) => {
  const result = git2(root2, args);
  return result.status === 0 ? nulList(result.stdout) : null;
};
var untrackedFiles = (root2) => listed2(root2, ["ls-files", "--others", "--exclude-standard", "-z"]);
var treeTests = (root2, commit) => {
  const result = git2(root2, ["ls-tree", "-r", "-z", commit, "--", "."]);
  if (result.status !== 0) return null;
  const tests = treeEntries(result.stdout).filter(
    ({ type, path }) => type === "blob" && isTestFile(path)
  );
  return new Map(tests.map(({ path, oid }) => [path, oid]));
};
var statusSince = (root2, range) => {
  const result = testDiff(root2, ["--name-status", "-z", ...range]);
  return result.status === 0 ? nameStatus(result.stdout) : null;
};
var isReadable = (file) => attempt(() => accessSync3(file, constants3.R_OK)).ok;
var hashFiles = (root2, all) => {
  const paths2 = all.filter((path) => isReadable(join14(root2, path)));
  if (!paths2.length) return /* @__PURE__ */ new Map();
  const args = ["hash-object", "--no-filters", "--stdin-paths"];
  const result = git2(root2, args, `${paths2.join("\n")}
`);
  if (result.status !== 0) return null;
  const oids = result.stdout.trim().split("\n");
  return new Map(paths2.map((path, at4) => [path, oids[at4] ?? ""]));
};
var removedSince = (root2, base2) => {
  const head = treeTests(root2, "HEAD");
  const untracked = untrackedFiles(root2);
  const tracked = listed2(root2, ["ls-files", "-z"]);
  if (!head || !untracked || !tracked) return null;
  const committed = statusSince(root2, [base2, "HEAD"]);
  const staged = statusSince(root2, ["--cached", "HEAD"]);
  if (!committed || !staged) return null;
  const isFile = (path) => isRegularFile(join14(root2, path));
  const hashes = hashFiles(root2, untracked.filter(isTestFile).filter(isFile));
  if (!hashes) return null;
  const movedTo = new Set(hashes.values());
  return removedTests({ head, tracked: new Set(tracked), committed, staged, movedTo, isFile });
};
var skippedSinceBase = (root2, base2) => {
  const result = testDiff(root2, ["-U0", base2]);
  const isRead = result.status === 0;
  return { isRead, skipped: isRead ? skippedInDiff(result.stdout) : [] };
};
var skippedInUntracked = (root2, untracked) => {
  const fresh = untracked.filter(isWatched);
  const committed = new Set((treeTests(root2, "HEAD") ?? /* @__PURE__ */ new Map()).values());
  const hashes = hashFiles(root2, fresh) ?? /* @__PURE__ */ new Map();
  return fresh.filter((path) => !committed.has(hashes.get(path))).flatMap((path) => {
    const text = readOrDefault(() => readFileSync4(join14(root2, path), "utf8"), null);
    return text === null ? [] : skippedInNewFile(path, text);
  });
};
var skipsSince = (root2, base2) => {
  const untracked = untrackedFiles(root2);
  const changed3 = skippedSinceBase(root2, base2);
  const skipped = [...changed3.skipped, ...skippedInUntracked(root2, untracked ?? [])];
  return { skipped, isIncomplete: !changed3.isRead || !untracked };
};
var NO_BASE = "the approval has no valid base commit; /phaseproof:approve NN --new-base records one";
var NO_GIT = "git is not available here, or this folder is no longer a git repository";
var whyNot = (root2, base2) => {
  if (git2(root2, ["rev-parse", "--git-dir"]).status !== 0) return { unchecked: NO_GIT };
  const isThere2 = git2(root2, ["cat-file", "-e", `${base2}^{commit}`]).status === 0;
  return isThere2 ? null : { unverifiable: base2 };
};
var compared = (root2, base2, allowList) => {
  const gone = removedSince(root2, base2);
  if (!gone) return { unchecked: "git could not list the test files that changed since approval" };
  const isAllowed3 = allowedRemovals(allowList);
  const removed = gone.filter((path) => !isAllowed3(path)).sort();
  const { skipped, isIncomplete } = skipsSince(root2, base2);
  const isClean = !removed.length && !skipped.length && !isIncomplete;
  return isClean ? null : { removed, skipped, incomplete: isIncomplete };
};
var testTampering = (root2, base2, allowList = "") => {
  if (base2 === null || base2 === void 0) return null;
  if (!isCommitId(base2)) return { unchecked: NO_BASE };
  return whyNot(root2, base2) ?? compared(root2, base2, allowList);
};

// src/gate/io/closed.ts
import { existsSync as existsSync5 } from "node:fs";
var staleScope = (root2, phase) => {
  const approval = readSettings(approvalFile(root2, phase), {});
  const facts4 = {
    phase,
    isQuick: isRecord(approval) && approval["size"] === "quick",
    lockedTests: changedLocked(root2, phase),
    simFiles: changedSim(root2, phase)
  };
  return { kind: "scope-changed", facts: facts4 };
};
var sinceApproval = (root2, phase) => {
  if (scopeChanged(root2, phase)) return staleScope(root2, phase);
  if (configChanged(root2, phase)) {
    return { kind: "config-changed", facts: { phase, what: configWhat(root2) } };
  }
  if (existsSync5(gateFile(root2, phase))) return { kind: "gate-passed", facts: { phase } };
  return null;
};
var closedState = (root2) => {
  const phase = currentPhase(root2);
  if (!phase) return { kind: "no-phase", facts: {} };
  if (!existsSync5(approvalFile(root2, phase))) return { kind: "not-approved", facts: { phase } };
  if (!loadApproval(root2, phase)) return { kind: "approval-damaged", facts: { phase } };
  if (existsSync5(blockFile(root2, phase))) return { kind: "blocked", facts: { phase } };
  return sinceApproval(root2, phase);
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
  ...OWNER_ONLY.map((entry2) => entry2.action),
  ...new Set(ONLINE_ONLY.map((entry2) => entry2.flag))
];
var onlineSim = (name2, args) => name2 === "sim" && ONLINE_ONLY.some((entry2) => entry2.sub === args[0]) && args.includes("--online");
var ownerSkill = (action) => `/phaseproof:${action.split(" ")[0]}`;

// src/reviews/first.ts
var stale = (kind) => kind === "docs" ? "the docs changed after the docs review. Run: phaseproof review docs" : "code changed after the code review was saved. Run: phaseproof review code";
var fetchedEntry = (entries2, { phase, kind, review: review2 }) => entries2.filter(
  (entry2) => entry2["type"] === "review" && entry2["slot"] === "first" && entry2["phase"] === phase && entry2["kind"] === kind && entry2["review"] === review2
).at(-1);
var notFetched = (kind, hasFirst) => `it was not fetched by phaseproof: the script has no record of this file${hasFirst ? "" : ", and no session saved it with its own file tool"}. Run: phaseproof review ${kind}`;

// src/reviews/io/first.ts
var firstReviewer2 = (root2, kind) => {
  const row2 = reviewRole(root2, kind);
  if (!row2) return null;
  const { role: role2, first: first2, model } = row2;
  if (first2) return { role: role2, ...first2, required: true, first: true };
  if (!hostsOther(root2)) return null;
  return { role: role2, provider: "claude", model, required: true, first: true };
};
var strictFirst = (root2, kind) => hostsOther(root2) || Boolean(firstEntry(root2, kind));
var fetched = (kind, entry2, now2) => {
  const current = entry2["fingerprint"] === now2();
  const via = "fetched";
  if (kind === "code") return { ok: true, via, stale: current ? null : stale(kind) };
  return current ? { ok: true, via } : { ok: false, why: stale(kind) };
};
var saved = (root2, { phase, kind, review: review2, now: now2 }) => {
  const file = kind === "docs" ? docsRecordFile(root2, phase) : reviewRecordFile(root2, phase);
  const record3 = readJson(file, null);
  if (!isRecord(record3) || record3["review"] !== review2) return null;
  if (kind === "code") return { ok: true, via: "session" };
  return record3["fingerprint"] === now2() ? { ok: true, via: "session" } : { ok: false, why: stale(kind) };
};
var lookUp = (root2, entries2, asked2) => {
  const { kind } = asked2;
  const entry2 = fetchedEntry(entries2, asked2);
  if (entry2) return fetched(kind, entry2, asked2.now);
  const hasFirst = Boolean(firstEntry(root2, kind));
  const own2 = hasFirst ? null : saved(root2, asked2);
  return own2 ?? { ok: false, why: notFetched(kind, hasFirst) };
};
var firstReview = (root2, { phase, kind }, { text, approval }) => {
  const ledger = readLedger(root2);
  if (!ledger.ok) return { ok: false, why: ledger.why };
  const now2 = () => fingerprintOf(root2, phase, { kind, base: baseOf(approval) });
  return lookUp(root2, ledger.entries, { phase, kind, review: sha256(text), now: now2 });
};

// src/reviews/io/history.ts
import { appendFileSync as appendFileSync2, mkdirSync as mkdirSync3 } from "node:fs";
import { dirname as dirname6 } from "node:path";

// src/reviews/history.ts
var KINDS = ["docs", "code", "design"];
var REVIEWER_OF = {
  docs: "doc-reviewer",
  code: "code-reviewer",
  design: "design-reviewer"
};
var countOf = (blockers) => typeof blockers === "number" && Number.isInteger(blockers) && blockers >= 0 ? blockers : 0;
var entryIn = (line) => {
  const entry2 = readOrDefault(() => parseJson(line), null);
  if (!isRecord(entry2)) return null;
  const { phase, kind, verdict, blockers } = entry2;
  if (typeof phase !== "string" || !isOneOf(KINDS, kind)) return null;
  if (verdict !== "PASS" && verdict !== "FAIL") return null;
  return { ...entry2, phase, kind, verdict, blockers: countOf(blockers) };
};
var entriesIn = (text) => text.split("\n").flatMap((line) => entryIn(line) ?? []);

// src/reviews/verdict.ts
var VERDICT = /^\s*VERDICT:\s*(PASS|FAIL)\w*/i;
var TEMPLATE2 = /^\s*VERDICT:\s*PASS\s*\|\s*FAIL\s*$/i;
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
  const lines3 = text.split(/\r?\n/);
  const blockers = lines3.filter((line) => BLOCKER.test(plain(line)));
  const verdicts = lines3.map(plain).filter((line) => !TEMPLATE2.test(line)).flatMap((line) => VERDICT.exec(line)?.[1]?.toUpperCase() ?? []);
  const reason2 = reasonOf2(verdicts, blockers.length);
  return { pass: reason2 === "pass", reason: reason2, blockers };
};
var outcomeOf = ({ pass, reason: reason2 }) => {
  if (pass) return "PASS";
  return /^no (VERDICT line|review report)/.test(reason2) ? "NONE" : "FAIL";
};
var verdictOf = (file) => {
  const reply2 = typeof file === "string" ? file.slice(file.indexOf("\n") + 1) : "";
  const verdict = parseVerdict(reply2);
  return { ...verdict, verdict: outcomeOf(verdict) };
};

// src/reviews/io/history.ts
var REVIEW = /^\.phaseproof\/reviews\/phase-(\d{1,3})-(docs|code|design)\.md$/;
var historyFile = (root2) => ppPath(root2, "runs", "reviews.jsonl");
var readHistory = (root2) => entriesIn(readText(historyFile(root2)) ?? "");
var savedReview2 = (root2, file) => {
  const path = toProjectPath(root2, String(file ?? ""));
  const found2 = path ? REVIEW.exec(path) : null;
  if (!found2 || !isActive(root2)) return null;
  const [, phase = "", kind] = found2;
  return padPhase(phase) === phase && isOneOf(KINDS, kind) ? { phase, kind } : null;
};
var append = (root2, entry2) => {
  mkdirSync3(dirname6(historyFile(root2)), { recursive: true });
  const existing = readText(historyFile(root2)) ?? "";
  const gap = existing && !existing.endsWith("\n") ? "\n" : "";
  appendFileSync2(historyFile(root2), `${gap}${JSON.stringify(entry2)}
`);
};
var recordHistory = (root2, file) => {
  const saved2 = savedReview2(root2, file);
  if (!saved2) return false;
  const { phase, kind } = saved2;
  const text = readText(ppPath(root2, "reviews", `phase-${phase}-${kind}.md`));
  if (!text || !text.trim()) return false;
  const review2 = sha256(text);
  const isSame4 = (entry2) => entry2.review === review2 && entry2.phase === phase && entry2.kind === kind;
  if (readHistory(root2).some(isSame4)) return false;
  const { pass, blockers } = parseVerdict(text);
  const verdict = pass ? "PASS" : "FAIL";
  const at4 = (/* @__PURE__ */ new Date()).toISOString();
  const applied = appliedFor(root2, REVIEWER_OF[kind], phase);
  append(root2, { phase, kind, verdict, blockers: blockers.length, at: at4, review: review2, ...applied });
  return true;
};

// src/reviews/io/report.ts
import { existsSync as existsSync6, readdirSync as readdirSync5, statSync as statSync5 } from "node:fs";
import { join as join15 } from "node:path";

// src/reviews/outside.ts
var MAX_ROUNDS = 3;
var outsideName = (phase, kind, provider) => `phase-${phase}-${kind}.${provider}.md`;
var outsideFile = (root2, { phase, kind }, provider) => ppPath(root2, "reviews", outsideName(phase, kind, provider));
var plural = (count3, unit) => `${count3} ${unit}${count3 === 1 ? "" : "s"}`;
var duration = (ms) => ms >= 6e4 ? plural(Math.round(ms / 6e4), "minute") : plural(Math.max(1, Math.round(ms / 1e3)), "second");
var refusalFor = (name2, state) => state === "not allowed" ? `${name2} is not allowed. The owner runs: /phaseproof:allow ${name2}` : `${name2}'s settings changed since the owner allowed it. The owner looks at the change and runs: /phaseproof:allow ${name2}`;
var messageOf = (error) => String(typeof error === "object" && error && "message" in error ? error.message : void 0);
var programGone = (written4, name2) => `${String(written4)}, where ${name2} was allowed, is gone. The owner runs phaseproof allow ${name2} again`;

// src/reviews/report.ts
var failedIn = (entries2) => entries2.filter((entry2) => entry2.verdict === "FAIL").length;
var blockersIn = (entries2) => entries2.reduce((total, entry2) => total + entry2.blockers, 0);
var reviewed = (code) => code.length ? `${plural(code.length, "review")}, ${failedIn(code)} failed, ${plural(blockersIn(code), "blocker finding")}` : "-";
var row = ({ phase, name: name2, status: status3, gateWarnings: gateWarnings2 }, history) => {
  const code = history.filter((entry2) => entry2.phase === phase && entry2.kind === "code");
  const named5 = (name2 || "-").slice(0, 24).padEnd(25);
  const gate2 = gateWarnings2 === null ? "" : `; ${plural(gateWarnings2, "gate warning")}`;
  return `${phase.padEnd(6)} ${named5} ${status3.padEnd(12)} ${reviewed(code)}${gate2}`;
};
var note = (history) => {
  if (!history.length) {
    return [
      "Review history is recorded from phaseproof 0.7 on, each time a review is saved with the Write or Edit tool."
    ];
  }
  const failed3 = failedIn(history);
  if (!failed3) return [];
  return [
    `${plural(failed3, "review")} failed before a gate, so that work was fixed before it closed. A blocker still open across rounds counts once per round.`
  ];
};
var reportText = (phases, history) => {
  const closed2 = phases.filter((phase) => phase.gateWarnings !== null).length;
  const warnings2 = phases.reduce((total, phase) => total + (phase.gateWarnings ?? 0), 0);
  const totals = `${plural(closed2, "phase")} closed. ${plural(history.length, "review")} recorded (docs, design and code), ${failedIn(history)} failed, ${plural(blockersIn(history), "blocker finding")} across them, ${plural(warnings2, "gate warning")}.`;
  return [
    "phaseproof report",
    "",
    `${"phase".padEnd(6)} ${"name".padEnd(25)} ${"status".padEnd(12)} code reviews`,
    ...phases.map((phase) => row(phase, history)),
    "",
    totals,
    ...note(history)
  ].join("\n");
};

// src/reviews/io/report.ts
var isFolder = (path) => readOrDefault(() => statSync5(path).isDirectory(), false);
var phaseFolder = (root2, folder) => {
  const [, number = "", name2 = ""] = /^phase-(\d{2,3})(?:-(.*))?$/.exec(folder) ?? [];
  if (!number || padPhase(number) !== number) return null;
  return isFolder(join15(root2, "phases", folder)) ? { number, name: name2 } : null;
};
var folders = (root2) => {
  const found2 = /* @__PURE__ */ new Map();
  const names2 = readOrDefault(() => readdirSync5(join15(root2, "phases")).sort(), []);
  for (const folder of names2.flatMap((each) => phaseFolder(root2, each) ?? [])) {
    if (!found2.has(folder.number)) found2.set(folder.number, folder.name);
  }
  return found2;
};
var statusOf = (root2, phase, current) => {
  if (existsSync6(blockFile(root2, phase))) return "blocked";
  if (existsSync6(approvalFile(root2, phase))) return "building";
  return phase === current ? "planning" : "not started";
};
var warningsIn = (gate2) => {
  const record3 = isRecord(gate2) ? gate2 : {};
  const { warnings: warnings2, testWarnings: testWarnings2 } = record3;
  if (Array.isArray(warnings2)) return warnings2.length;
  return Array.isArray(testWarnings2) ? testWarnings2.length : 0;
};
var phaseOf = (root2, [phase, name2], current) => {
  const gate2 = readJson(gateFile(root2, phase), null);
  if (!gate2) return { phase, name: name2, status: statusOf(root2, phase, current), gateWarnings: null };
  return { phase, name: name2, status: "gate passed", gateWarnings: warningsIn(gate2) };
};
var report2 = (root2) => {
  const state = loadState(root2);
  const current = isRecord(state) ? state["phase"] : null;
  const history = readHistory(root2);
  const all = folders(root2);
  for (const { phase } of history) if (!all.has(phase)) all.set(phase, "");
  const phases = [...all].sort(([first2], [second]) => Number(first2) - Number(second)).map((each) => phaseOf(root2, each, current));
  return reportText(phases, history);
};

// src/reviews/io/diagnostics.ts
import { spawnSync as spawnSync4 } from "node:child_process";
import { existsSync as existsSync7 } from "node:fs";

// src/reviews/recorded.ts
var recordedPath = (record3) => {
  const written4 = isRecord(record3) ? record3["path"] : void 0;
  return typeof written4 === "string" ? { kind: "path", path: written4 } : { kind: "unusable", written: written4 };
};

// src/reviews/io/diagnostics.ts
var ok = (text) => ({ level: "ok", text });
var warn = (text) => ({ level: "warn", text });
var PROBE = 'const s=require("net").connect(+process.argv[2],process.argv[1]);s.on("connect",()=>process.exit(0));s.on("error",()=>process.exit(1));setTimeout(()=>process.exit(1),1500)';
var probe = (name2, provider) => {
  const { hostname, port } = new URL(provider.baseUrl);
  const host = hostname.replace(/^\[|\]$/g, "");
  const tried3 = spawnSync4(process.execPath, ["-e", PROBE, host, port || "80"], { timeout: 4e3 });
  return tried3.status === 0 ? ok(`${name2} is allowed and answering on ${hostname}:${port}`) : warn(`${name2} is allowed but nothing answers on ${hostname}:${port}. Start the local server`);
};
var updatedSince = (path, record3) => {
  const resolved = isRecord(record3) ? record3["resolved"] : void 0;
  if (!resolved) return "";
  const now2 = realOf(path);
  if (now2 === resolved) return "";
  return `. The program behind ${path} changed since it was allowed (it was ${resolved}, it is now ${now2}), usually an update of the tool; it is run from the same path as before`;
};
var program = (root2, name2) => {
  const record3 = readAllowed(root2).providers[name2];
  const recorded2 = recordedPath(record3);
  return recorded2.kind === "path" && existsSync7(recorded2.path) ? ok(`${name2} is allowed, program found${updatedSince(recorded2.path, record3)}`) : warn(
    `${name2}: the program recorded by allow is gone. The owner runs /phaseproof:allow ${name2}`
  );
};
var diagnose = (root2, { name: name2, provider }, env) => {
  const state = allowState(root2, provider, name2);
  if (state !== "allowed") {
    return warn(
      `${name2} is set as a reviewer but is ${state}. The owner runs /phaseproof:allow ${name2}; until then it is never called`
    );
  }
  if (provider.kind === "command") return program(root2, name2);
  if (provider.keyEnv && !env[provider.keyEnv]) {
    return warn(`${name2}: the environment variable ${provider.keyEnv} is not set`);
  }
  return isLocalHost(provider) ? probe(name2, provider) : ok(`${name2} is allowed, key variable set`);
};
var providerDiagnostics = (root2, env = process.env) => {
  const { providers: providers2 } = loadProviders(root2);
  const { outside: outside3, table: table2 } = loadRoles(root2);
  const names2 = /* @__PURE__ */ new Set([
    ...outside3.map((reviewer) => reviewer.provider),
    ...table2.flatMap((row2) => row2.first?.provider ?? [])
  ]);
  return [...names2].flatMap((name2) => {
    const provider = providers2[name2];
    return provider ? [diagnose(root2, { name: name2, provider }, env)] : [];
  });
};

// src/reviews/judge.ts
var changedSettings = (last, provider) => last["address"] === where(provider) ? "was asked under other provider settings (headers, limits or key variable)" : `was asked at ${last["address"]}, but the provider points at ${where(provider)}`;
var askedProblem = ({
  reviewer,
  kind,
  last,
  provider,
  isAllowed: isAllowed3
}) => {
  const { provider: name2, model, settings } = reviewer;
  if (!last) return `has not reviewed this ${kind}. Run: phaseproof review ${kind}`;
  if (!provider || !isAllowed3()) {
    return `is not allowed now, or its settings changed. The owner runs: /phaseproof:allow ${name2}`;
  }
  const again = `Run: phaseproof review ${kind}; if nothing changed since, the owner runs /phaseproof:allow ${name2} first`;
  if (last["model"] !== model) {
    return `reviewed with model ${last["model"]}, but ${model} is signed. ${again}`;
  }
  if (last["settings"] !== settings) {
    return `${changedSettings(last, provider)} than the signed ones. ${again}`;
  }
  return null;
};
var failing = (why) => ({ why, warning: null });
var nameOf = ({ required, provider, model }) => `${required ? "required" : "advisory"} outside reviewer ${provider} (${model})`;
var saidNo = (reviewer, text) => {
  const { verdict, blockers } = verdictOf(text);
  if (verdict === "PASS") return { why: null, warning: null };
  const first2 = blockers[0] ? `: ${blockers[0].trim()}` : "";
  const why = verdict === "NONE" ? "gave no VERDICT line" : `says FAIL${first2}`;
  const shown5 = blockers.slice(0, 3).map((blocker) => blocker.trim());
  const said = verdict === "NONE" ? "nothing usable" : "FAIL";
  const list = shown5.length ? `: ${shown5.join(" ; ")}` : "";
  const warning2 = reviewer.required ? null : `${nameOf(reviewer)} says ${said}${list}`;
  return { why, warning: warning2 };
};
var savedFinding = ({
  reviewer,
  kind,
  last,
  text,
  fingerprint
}) => {
  if (!text || sha256(text) !== last["review"]) {
    return failing(
      `its review file is missing or does not match what the script saved. Run: phaseproof review ${kind}; if that says nothing changed, the owner runs /phaseproof:allow ${reviewer.provider} to ask again`
    );
  }
  if (last["fingerprint"] !== fingerprint) {
    return failing(`its review is older than the ${kind}. Run: phaseproof review ${kind}`);
  }
  return saidNo(reviewer, text);
};

// src/reviews/io/judge.ts
var findingOn = (records, judging, reviewer) => {
  const { root: root2, ledger, providers: providers2 } = records;
  if (!ledger.ok) return { why: ledger.why, warning: null };
  const { phase, kind, fingerprint } = judging;
  const last = reviewsOf(ledger.entries, { phase, kind, provider: reviewer.provider }).at(-1);
  const name2 = typeof reviewer.provider === "string" ? reviewer.provider : null;
  const provider = name2 === null ? void 0 : providers2[name2];
  const isAllowed3 = () => provider !== void 0 && name2 !== null && allowState(root2, provider, name2) === "allowed";
  const problem3 = askedProblem({ reviewer, kind, last, provider, isAllowed: isAllowed3 });
  if (problem3 !== null || !last || name2 === null) return { why: problem3, warning: null };
  const text = readText(outsideFile(root2, judging, name2));
  return savedFinding({ reviewer, kind, last, text, fingerprint });
};
var judgeOutside = (root2, judging, reviewers) => {
  const ledger = readLedger(root2);
  const { providers: providers2 } = loadProviders(root2);
  const found2 = reviewers.map((reviewer) => ({
    reviewer,
    ...findingOn({ root: root2, ledger, providers: providers2 }, judging, reviewer)
  }));
  return {
    failures: found2.flatMap(
      ({ reviewer, why }) => reviewer.required && why ? [`${nameOf(reviewer)}: ${why}`] : []
    ),
    warnings: found2.flatMap(({ warning: warning2 }) => warning2 ?? [])
  };
};
var thirdRoundFailure = (root2, phase, reviewers) => {
  const ledger = readLedger(root2);
  if (!ledger.ok) return null;
  const stuck = reviewers.filter((reviewer) => reviewer.required).find(({ provider }) => {
    const last = reviewsOf(ledger.entries, { phase, kind: "code", provider }).at(-1);
    return last && Number(last["round"]) >= MAX_ROUNDS && last["verdict"] !== "PASS";
  });
  return stuck ? `outside reviewer ${stuck.provider} did not pass in its third round` : null;
};

// src/reviews/io/lock.ts
import { closeSync, mkdirSync as mkdirSync4, openSync, rmSync as rmSync2, unlinkSync, writeSync } from "node:fs";
var codeOf2 = (error) => isRecord(error) ? error["code"] : void 0;
var take = (file) => {
  const descriptor = openSync(file, "wx");
  writeSync(descriptor, String(process.pid));
  closeSync(descriptor);
};
var isRunning = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  const signalled = attempt(() => process.kill(pid, 0));
  return signalled.ok || codeOf2(signalled.error) === "EPERM";
};
var takeLock = (root2) => {
  const file = lockFile(root2);
  mkdirSync4(ppPath(root2, "runs"), { recursive: true });
  const first2 = attempt(() => take(file));
  if (!first2.ok) {
    if (codeOf2(first2.error) !== "EEXIST") throw first2.error;
    const pid = Number(readText(file));
    if (isRunning(pid)) {
      throw new Error(
        `another phaseproof review or allow is already running (process ${pid}). Wait for it`
      );
    }
    unlinkSync(file);
    take(file);
  }
  return () => {
    attempt(() => rmSync2(file, { force: true }));
  };
};

// src/reviews/brief.ts
import { basename as basename2 } from "node:path";
var SECRET = /^(\.env(\..*)?|\.npmrc|\.netrc|credentials(\..*)?|id_(rsa|dsa|ecdsa|ed25519).*|.*\.(pem|key|p12|pfx|crt|cer|jks|keystore|kdbx))$/i;
var looksSecret = (path) => SECRET.test(basename2(path)) || path.split(/[\\/]/).includes(".aws");
var AGENT_OF = {
  code: "code-reviewer",
  docs: "doc-reviewer"
};
var changedIn = (numstat2) => numstat2.split("\0").filter(Boolean).map((record3) => {
  const [added2, , ...rest2] = record3.split("	");
  return { path: rest2.join("	"), isBinary: added2 === "-" };
});
var preface = (kind) => kind === "http" ? "You are reviewing from text only. You cannot run commands or open other files; the gate runs the tests. Judge what is here, and say so when you would need more." : "You run in the project folder in read-only mode. You can read files and run the tests and the commands in the Check lines, as the instructions say.";
var instructionsOf = (agent) => agent.replace(/^---[\s\S]*?\n---\n/, "").trim();
var count = (value2) => value2.toLocaleString("en-US");
var assemble = ({ providerKind, title, sections: sections2, left }) => {
  const headed3 = sections2.map(
    ({ path, text: text2, isDiff }) => `===== ${isDiff ? `diff: ${path}` : path} =====
${text2}`
  );
  const kept2 = left.map(({ path, why }) => `${path} (${why})`).join("\n");
  const text = [
    preface(providerKind),
    title,
    ...headed3,
    left.length ? `===== left out of this brief (${left.length}) =====
${kept2}` : "",
    "Reply in the shape the instructions give. Your first line must be exactly `VERDICT: PASS` or `VERDICT: FAIL`, with nothing before it."
  ].filter(Boolean).join("\n\n");
  const largest = [...sections2].sort((first2, second) => second.text.length - first2.text.length).slice(0, 3).map((section) => `${section.path} (${count(section.text.length)})`);
  return { text, left, largest };
};
var checkSize = (brief, limit, name2) => {
  if (brief.text.length <= limit) return;
  throw new Error(
    `the brief is ${count(brief.text.length)} characters and ${name2} accepts at most ${count(limit)}. Largest parts: ${brief.largest.join(", ")}. Nothing was sent. Split the phase, or raise maxChars for ${name2} if its model takes more`
  );
};

// src/reviews/io/brief.ts
import { spawnSync as spawnSync5 } from "node:child_process";
import { closeSync as closeSync2, lstatSync as lstatSync7, openSync as openSync2, readFileSync as readFileSync5, readSync } from "node:fs";
import { join as join16 } from "node:path";
var MAX_NEW_FILE = 8 * 1024 * 1024;
var git3 = (root2, args) => spawnSync5(
  "git",
  ["--no-optional-locks", "--literal-pathspecs", "-c", "core.quotePath=false", ...args],
  { cwd: root2, encoding: "utf8", maxBuffer: 512 * 1024 * 1024, timeout: 6e4 }
);
var listed3 = (result) => result.status === 0 ? result.stdout.split("\0").filter(Boolean) : null;
var hasNul = (file) => {
  const descriptor = openSync2(file, "r");
  try {
    const start4 = Buffer.alloc(8e3);
    return start4.subarray(0, readSync(descriptor, start4, 0, 8e3, 0)).includes(0);
  } finally {
    closeSync2(descriptor);
  }
};
var DIFF = ["diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--relative"];
var trackedPart = (root2, base2, path) => {
  const result = git3(root2, [...DIFF, base2, "--", path]);
  if (result.status !== 0) throw new Error(`git could not diff ${path}`);
  return { path, text: result.stdout, isDiff: true };
};
var newPart = (root2, path) => {
  const file = join16(root2, path);
  const found2 = lstatSync7(file);
  if (!found2.isFile()) return { path, why: "not a regular file" };
  if (found2.size > MAX_NEW_FILE) {
    throw new Error(
      `${path} is new and ${Math.round(found2.size / 1048576)} MB, more than any brief can hold. Commit it, or add it to .gitignore if it is output`
    );
  }
  if (hasNul(file)) return { path, why: "binary" };
  return { path, text: `new file ${path}
${readFileSync5(file, "utf8")}`, isDiff: true };
};
var SECRET2 = "looks like a secret";
var codeParts = (root2, base2) => {
  const numstat2 = git3(root2, [...DIFF, "--numstat", "-z", base2, "--", "."]);
  const others = listed3(git3(root2, ["ls-files", "--others", "--exclude-standard", "-z", "--", "."]));
  if (numstat2.status !== 0 || !others) {
    throw new Error(`git could not list the changes since ${base2.slice(0, 12)}`);
  }
  const tracked = changedIn(numstat2.stdout).filter(({ path }) => !inStateDir(path)).map(({ path, isBinary }) => {
    if (looksSecret(path)) return { path, why: SECRET2 };
    return isBinary ? { path, why: "binary" } : path;
  });
  const diffs = tracked.map(
    (each) => typeof each === "string" ? trackedPart(root2, base2, each) : each
  );
  const added2 = others.filter((path) => !inStateDir(path)).map((path) => looksSecret(path) ? { path, why: SECRET2 } : newPart(root2, path));
  return [...diffs, ...added2];
};
var learned2 = (root2) => {
  const text = readText(join16(root2, "docs/learnings.md"));
  return { sections: text ? [{ path: "docs/learnings.md", text }] : [], left: [] };
};
var changed = (root2, base2) => {
  if (!base2) throw new Error("phase has no approval base to take the diff from");
  const parts = codeParts(root2, String(base2));
  const diff = parts.flatMap((part2) => "why" in part2 ? [] : [part2]);
  const left = parts.flatMap((part2) => "why" in part2 ? [part2] : []);
  const facts4 = factsCovering(
    root2,
    diff.map((part2) => part2.path)
  );
  const bound = facts4.map((fact) => describeFact(root2, fact)).join("\n");
  const sections2 = facts4.length ? [{ path: "bound facts", text: bound }, ...diff] : diff;
  return { sections: sections2, left };
};
var documents = (root2, { kind, phase }) => {
  const agent = readText(pluginFile("agents", `${AGENT_OF[kind]}.md`));
  if (!agent) {
    throw new Error(
      `the reviewer instructions agents/${AGENT_OF[kind]}.md are missing from the plugin`
    );
  }
  const folder = phaseDir(root2, phase);
  const scope = folder ? readText(join16(folder, "scope.md")) : null;
  if (!folder || !scope) throw new Error(`phase ${phase} has no scope.md to review`);
  const tasks = readText(join16(folder, "tasks.md"));
  return [
    { path: "reviewer instructions", text: instructionsOf(agent) },
    { path: "scope.md", text: scope },
    ...tasks ? [{ path: "tasks.md", text: tasks }] : []
  ];
};
var buildBrief = (root2, reviewing) => {
  const { kind, phase, provider, base: base2 = null } = reviewing;
  const own2 = documents(root2, reviewing);
  const { sections: sections2, left } = kind === "docs" ? learned2(root2) : changed(root2, base2);
  const title = `Phase ${phase}, ${kind} review.${base2 ? ` Base commit: ${base2}.` : ""}`;
  return assemble({ providerKind: provider.kind, title, sections: [...own2, ...sections2], left });
};

// src/reviews/io/command.ts
import { spawnSync as spawnSync7 } from "node:child_process";
import { existsSync as existsSync8, mkdtempSync, readFileSync as readFileSync6, rmSync as rmSync3 } from "node:fs";
import { tmpdir } from "node:os";
import { join as join17 } from "node:path";

// src/reviews/io/process.ts
import { spawn, spawnSync as spawnSync6 } from "node:child_process";
var KEPT_OUTPUT = 2e6;
var KEPT_ERRORS = 2e4;
var KILL_WAIT_MS = 1500;
var tail = (limit) => {
  const chunks2 = [];
  const text = () => chunks2.join("").slice(-limit);
  const add2 = (chunk) => {
    chunks2.push(String(chunk));
    if (chunks2.length > 64) chunks2.splice(0, chunks2.length, text());
  };
  return { add: add2, text };
};
var killTree = (child) => {
  const killed = attempt(() => {
    if (process.platform === "win32")
      spawnSync6("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
    else process.kill(-Number(child.pid), "SIGKILL");
  });
  if (!killed.ok) child.kill("SIGKILL");
};
var start = ({ path, args, cwd, env }) => spawn(path, args, {
  cwd,
  env,
  detached: process.platform !== "win32",
  stdio: ["pipe", "pipe", "pipe"],
  windowsHide: true
});
var run = (wanted) => new Promise((done, fail3) => {
  const child = start(wanted);
  const stdout = tail(KEPT_OUTPUT);
  const stderr = tail(KEPT_ERRORS);
  const finish3 = (isLate, code) => done({ isLate, code, stdout: stdout.text(), stderr: stderr.text() });
  const closedInTime = (code) => {
    clearTimeout(timer);
    finish3(false, code);
  };
  const timer = setTimeout(() => {
    child.off("close", closedInTime).on("close", (code) => finish3(true, code));
    killTree(child);
    setTimeout(() => finish3(true, null), KILL_WAIT_MS);
  }, wanted.timeoutMs);
  child.stdout.on("data", stdout.add);
  child.stderr.on("data", stderr.add);
  child.stdin.on("error", () => void 0);
  child.stdin.end(wanted.input);
  child.on("error", (error) => {
    clearTimeout(timer);
    fail3(error);
  });
  child.on("close", closedInTime);
});

// src/reviews/io/command.ts
var status = (root2) => {
  const result = spawnSync7("git", ["status", "--porcelain=v1", "-z", "--untracked-files=all"], {
    cwd: root2,
    encoding: "utf8",
    timeout: 3e4,
    maxBuffer: 256 * 1024 * 1024
  });
  return result.status === 0 ? result.stdout : null;
};
var failure = ({ name: name2, provider }, { isLate, code, stderr }) => {
  if (isLate)
    return `${name2} did not finish within ${duration(provider.timeoutMs)} and was stopped`;
  if (code === 0) return null;
  const last = stderr.trim().split("\n").slice(-3).join(" | ").slice(0, 300);
  return `${name2} exited with code ${code}: ${last}`;
};
var answer = async (program2, question, { root: root2, out }) => {
  const { provider, path, name: name2 } = program2;
  const { model, brief, env } = question;
  const args = provider.command.slice(1).map(
    (arg) => arg.replaceAll("{model}", () => model).replaceAll("{out}", () => out).replaceAll("{prompt}", () => brief)
  );
  const input = provider.input === "arg" ? "" : brief;
  const { timeoutMs } = provider;
  const finished2 = await run({ path, args, cwd: root2, env, input, timeoutMs });
  const failed3 = failure(program2, finished2);
  if (failed3) throw new Error(failed3);
  const reply2 = existsSync8(out) ? readFileSync6(out, "utf8") : finished2.stdout;
  if (!reply2.trim()) throw new Error(`${name2} finished without any text`);
  return reply2;
};
var askCommand = async (root2, program2, question) => {
  const { name: name2, path } = program2;
  if (!existsSync8(path)) {
    throw new Error(programGone(path, name2));
  }
  const folder = mkdtempSync(join17(tmpdir(), "phaseproof-out-"));
  const before = status(root2);
  try {
    const reply2 = await answer(program2, question, { root: root2, out: join17(folder, "reply.md") });
    const after = status(root2);
    return { reply: reply2, changed: before !== null && after !== null && before !== after };
  } finally {
    rmSync3(folder, { recursive: true, force: true });
  }
};

// src/reviews/io/http.ts
var send = async (provider, { url, key }, question) => {
  const timer = new AbortController();
  const stop2 = setTimeout(() => timer.abort(), provider.timeoutMs);
  const host = hostOf(provider);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...key ? { authorization: `Bearer ${key}` } : {},
        ...provider.headers
      },
      body: JSON.stringify({
        model: question.model,
        messages: [{ role: "user", content: question.brief }],
        stream: false
      }),
      signal: timer.signal,
      redirect: "error"
    });
    const body = await response.text();
    const retryAfter = response.headers.get("retry-after");
    return { status: response.status, isOk: response.ok, retryAfter, body };
  } catch (error) {
    if (timer.signal.aborted) {
      const late = `${host} did not answer within ${duration(provider.timeoutMs)}`;
      throw new Error(late, { cause: error });
    }
    if (!(error instanceof TypeError)) throw error;
    const code = isRecord(error.cause) ? error.cause["code"] : void 0;
    const why = `cannot reach ${host} (${code ?? error.message}). Is it running?`;
    throw new Error(why, { cause: error });
  } finally {
    clearTimeout(stop2);
  }
};
var sleep = (ms) => new Promise((done) => setTimeout(done, ms));
var isWorthRetrying = ({ status: status3 }) => status3 === 429 || status3 >= 500;
var sendTwice = async (provider, sending, question) => {
  const first2 = await send(provider, sending, question);
  if (!isWorthRetrying(first2)) return first2;
  await sleep(Math.min(60, Math.max(0, Number(first2.retryAfter) || 2)) * 1e3);
  return send(provider, sending, question);
};
var member = (value2, name2) => isRecord(value2) ? value2[name2] : void 0;
var firstOf = (value2) => Array.isArray(value2) ? value2[0] : member(value2, "0");
var textIn = (provider, body, shown5) => {
  const host = hostOf(provider);
  const parsed2 = attempt(() => parseJson(body));
  if (!parsed2.ok) {
    throw new Error(`${host} answered with something that is not JSON: ${shown5.slice(0, 100)}`);
  }
  const choice = firstOf(member(parsed2.value, "choices"));
  const text = member(member(choice, "message"), "content");
  if (typeof text !== "string" || !text.trim()) {
    throw new Error(`${host} answered without any text`);
  }
  return text;
};
var refusal = (provider, { status: status3 }, sent) => {
  const host = hostOf(provider);
  if (status3 === 401 || status3 === 403) {
    return `${host} refused the key (HTTP ${status3}). Check the value of ${provider.keyEnv ?? "the key variable"}`;
  }
  if (status3 === 404) {
    return `${sent.url} answered 404. Check baseUrl and that the model "${sent.model}" exists there`;
  }
  return `${host} answered HTTP ${status3}: ${sent.shown.slice(0, 200)}`;
};
var askHttp = async (provider, question) => {
  const { keyEnv } = provider;
  const key = keyEnv ? question.env[keyEnv] : null;
  if (keyEnv && !key) {
    throw new Error(`the environment variable ${keyEnv} is not set, so nothing was sent`);
  }
  const url = `${provider.baseUrl.replace(/(?<!\/)\/+$/, "")}/chat/completions`;
  const answer5 = await sendTwice(provider, { url, key }, question);
  const shown5 = key ? answer5.body.split(key).join("***") : answer5.body;
  if (!answer5.isOk) {
    throw new Error(refusal(provider, answer5, { url, model: question.model, shown: shown5 }));
  }
  return textIn(provider, answer5.body, shown5);
};

// src/reviews/io/ask.ts
var allowedProvider = ({ root: root2, providers: providers2 }, name2) => {
  const provider = providers2[name2];
  const state = provider ? allowState(root2, provider, name2) : "not allowed";
  if (state !== "allowed" || !provider) throw new Error(refusalFor(name2, state));
  return provider;
};
var roundOf = (review2, entries2, { key, name: name2 }) => {
  const used = Math.max(roundsUsed(entries2, key), gitCount(review2.root, key));
  if (used < MAX_ROUNDS) return used + 1;
  throw new Error(
    `${name2} has reviewed phase ${review2.phase} ${review2.kind} ${MAX_ROUNDS} times, the most there is. The owner runs: /phaseproof:allow ${name2}`
  );
};
var assertChanged = (review2, entries2, asked2) => {
  const { root: root2, phase, kind } = review2;
  const { key, reviewer, fingerprint, settings } = asked2;
  const last = lastAsked(entries2, key, settings);
  const isSame4 = last && last["fingerprint"] === fingerprint;
  if (!isSame4 && !gitAsked(root2, key, { fingerprint, settings })) return;
  const name2 = reviewer.provider;
  const round = last ? ` (round ${last["round"]}, ${last["verdict"]})` : "";
  const file = reviewer.first ? `phase-${phase}-${kind}.md` : outsideName(phase, kind, name2);
  throw new Error(
    `nothing changed since its last review${round}. Change the ${kind} first, or the owner runs /phaseproof:allow ${name2} to ask again about the same ${kind}; the saved review is .phaseproof/reviews/${file}`
  );
};
var fingerprinted = ({ root: root2, phase, kind, base: base2 }) => {
  const fingerprint = fingerprintOf(root2, phase, { kind, base: base2 });
  if (fingerprint) return fingerprint;
  throw new Error(
    `the ${kind} could not be fingerprinted (is this a git repository with a commit?)`
  );
};
var prepare = (review2, reviewer) => {
  const { root: root2, phase, kind, base: base2 } = review2;
  const name2 = reviewer.provider;
  const provider = allowedProvider(review2, name2);
  const ledger = readLedger(root2);
  if (!ledger.ok) throw new Error(ledger.why);
  const key = { phase, kind, provider: reviewer.first ? `first:${name2}` : name2 };
  const round = roundOf(review2, ledger.entries, { key, name: name2 });
  const fingerprint = fingerprinted(review2);
  const settings = settingsHash(provider);
  assertChanged(review2, ledger.entries, { key, reviewer, fingerprint, settings });
  const seen = reviewer.first && kind === "code" ? codeFingerprint(root2, base2) : null;
  return { provider, key, round, fingerprint, settings, seen };
};
var briefFor = (review2, reviewer, provider) => {
  const { root: root2, phase, kind, base: base2 } = review2;
  const brief = buildBrief(root2, { kind, phase, provider, base: base2 });
  checkSize(brief, provider.maxChars, reviewer.provider);
  return brief;
};
var programPath = (root2, name2) => {
  const recorded2 = recordedPath(readAllowed(root2).providers[name2]);
  if (recorded2.kind === "path") return recorded2.path;
  throw new Error(programGone(recorded2.written, name2));
};
var ask = async (review2, { reviewer, provider, brief }) => {
  const { root: root2, env } = review2;
  const question = { model: reviewer.model, brief, env };
  if (provider.kind === "http") {
    return { reply: await askHttp(provider, question), changed: false };
  }
  const name2 = reviewer.provider;
  return askCommand(root2, { name: name2, provider, path: programPath(root2, name2) }, question);
};

// src/reviews/io/save.ts
import { writeFileSync as writeFileSync2 } from "node:fs";
var headed = ({ provider, model }, reply2) => `<!-- outside review: provider=${provider} model=${model} at=${(/* @__PURE__ */ new Date()).toISOString()} -->
${reply2}`;
var because = (error) => reasonOf(error).replace(/^is /, "");
var appendRecord = (review2, received, verdict) => {
  const { root: root2, phase, kind } = review2;
  const { reviewer, prepared, file } = received;
  const { key, round, fingerprint, settings, provider } = prepared;
  try {
    appendLedger(root2, {
      type: "review",
      phase,
      kind,
      provider: key.provider,
      ...reviewer.first ? { slot: "first" } : {},
      model: reviewer.model,
      round,
      verdict,
      review: sha256(file),
      fingerprint,
      settings,
      address: where(provider),
      at: (/* @__PURE__ */ new Date()).toISOString()
    });
    return null;
  } catch (error) {
    return `${reviewer.provider}: its reply arrived (${verdict}) but the record ${ledgerFile(root2)} could not be written (${because(error)}). The request is counted in the git directory. Fix that path, then the owner runs /phaseproof:allow ${reviewer.provider}`;
  }
};
var saveFile = (review2, received, verdict) => {
  const { root: root2, phase, kind } = review2;
  const { reviewer, prepared, file } = received;
  const target = reviewer.first ? reviewFile(root2, phase, kind) : outsideFile(root2, { phase, kind }, reviewer.provider);
  try {
    writeFileSync2(target, file);
    if (!reviewer.first) return null;
    recordHistory(root2, target);
    if (kind === "code" && prepared.seen) recordReview(root2, target, prepared.seen);
    return null;
  } catch (error) {
    return `${reviewer.provider}: round ${prepared.round} is recorded (${verdict}) and this input cannot be asked again as it is, but the review could not be saved to ${target} (${because(error)}). Fix that path, then the owner runs /phaseproof:allow ${reviewer.provider} to ask again. The reply's verdict and blockers are printed above`;
  }
};
var save = (review2, received) => {
  const { prepared, file } = received;
  const { key, fingerprint, settings } = prepared;
  const outcome2 = verdictOf(file);
  const unrecorded = appendRecord(review2, received, outcome2.verdict);
  const isCounted = bumpCount(review2.root, key, { fingerprint, settings });
  const failure2 = unrecorded ?? saveFile(review2, received, outcome2.verdict);
  return { outcome: outcome2, isCounted, failure: failure2 };
};

// src/reviews/io/run.ts
var reviewersFor = (root2, role2) => {
  const roles2 = loadRoles(root2);
  const [problem3] = roles2.problems;
  if (problem3) throw new Error(`${problem3.key} ${problem3.message} (.phaseproof/config.json)`);
  return roles2.outside.filter((entry2) => entry2.role === role2);
};
var tell = (out, told4) => {
  const { name: name2, saved: saved2, round, seconds: seconds2, leftOut: leftOut2, isChanged } = told4;
  const { verdict, blockers } = saved2.outcome;
  const left = leftOut2 ? `, ${plural(leftOut2, "file")} left out of the brief` : "";
  out(
    `${name2.padEnd(10)} ${verdict.padEnd(5)} ${plural(blockers.length, "blocker")}, ${seconds2}s, round ${round}/${MAX_ROUNDS}${left}`
  );
  for (const blocker of blockers.slice(0, 3)) out(`           ${blocker.trim()}`);
  if (!saved2.isCounted) {
    out(
      `           WARNING: the round count in the git directory could not be written; only the in-tree record counted this round`
    );
  }
  if (isChanged) {
    out(
      `           WARNING: ${name2} changed files in the project while it ran (git status differs). Look at git status before going on`
    );
  }
};
var reviewOne = async (review2, reviewer) => {
  const prepared = prepare(review2, reviewer);
  const { provider, round } = prepared;
  const brief = briefFor(review2, reviewer, provider);
  const startedMs = Date.now();
  const { reply: reply2, changed: changed3 } = await ask(review2, { reviewer, provider, brief: brief.text });
  const saved2 = save(review2, { reviewer, prepared, file: headed(reviewer, reply2) });
  const seconds2 = ((Date.now() - startedMs) / 1e3).toFixed(1);
  const leftOut2 = brief.left.length;
  const name2 = reviewer.provider;
  tell(review2.out, { name: name2, saved: saved2, round, seconds: seconds2, leftOut: leftOut2, isChanged: changed3 });
  return saved2.failure;
};
var approvalFor = (root2, { phase, kind }) => {
  const approval = readJson(approvalFile(root2, phase), null);
  if (kind === "code") {
    if (!approval) {
      throw new Error(
        `phase ${phase} is not approved yet, so there is no base to take the diff from`
      );
    }
    if (configChanged(root2, phase)) {
      throw new Error(
        "the roles or providers in .phaseproof/config.json changed since the approval. The owner approves again first"
      );
    }
  }
  if (!phaseDir(root2, phase)) {
    throw new Error(
      `phase ${phase} has no folder under phases/, and .phaseproof/state.json says it is the current phase. Check the file with the Read tool`
    );
  }
  return approval;
};
var chosen2 = (root2, wanted) => {
  const { kind, only = null, outsideOnly = false } = wanted;
  const listed9 = reviewersFor(root2, kind === "code" ? "code-reviewer" : "doc-reviewer");
  const first2 = outsideOnly ? null : firstReviewer2(root2, kind);
  const all = first2 ? [first2, ...listed9] : listed9;
  if (!only) return all;
  const named5 = all.filter((reviewer) => reviewer.provider === only);
  if (!named5.length) throw new Error(`${only} is not an outside ${kind} reviewer in the roles`);
  return named5;
};
var failureOf = async (review2, reviewer) => {
  try {
    return await reviewOne(review2, reviewer);
  } catch (error) {
    return `${reviewer.provider}: ${messageOf(error)}`;
  }
};
var askEach = (review2, reviewers) => reviewers.reduce(async (before, reviewer) => {
  const failures = await before;
  const failure2 = await failureOf(review2, reviewer);
  return failure2 === null ? failures : [...failures, failure2];
}, Promise.resolve([]));
var runReviews = async (root2, wanted) => {
  const { phase, kind, env = process.env, out } = wanted;
  const base2 = baseOf(approvalFor(root2, wanted));
  const reviewers = chosen2(root2, wanted);
  if (!reviewers.length) {
    return out(`no outside ${kind} reviewers are set in the roles. Nothing to do`);
  }
  const { providers: providers2 } = loadProviders(root2);
  assertWritable(
    root2,
    reviewers.map(
      (reviewer) => reviewer.first ? reviewFile(root2, phase, kind) : outsideFile(root2, { phase, kind }, reviewer.provider)
    )
  );
  const release = takeLock(root2);
  const review2 = { root: root2, phase, kind, base: base2, providers: providers2, env, out };
  const failures = await askEach(review2, reviewers).finally(release);
  if (failures.length) throw new Error(failures.join("\n"));
};

// src/reviews/io/status.ts
import { existsSync as existsSync9 } from "node:fs";
var lastOf = (ledger, phase, { role: role2, provider }) => {
  if (!ledger.ok) return "record damaged";
  const kind = role2 === "code-reviewer" ? "code" : "docs";
  const last = reviewsOf(ledger.entries, { phase, kind, provider }).at(-1);
  return last ? `${last["verdict"]}, round ${last["round"]}/${MAX_ROUNDS}` : "not reviewed";
};
var outsideLines = (root2, phase) => {
  const reviewers = loadRoles(root2).outside;
  const ledger = readLedger(root2);
  return reviewers.map((reviewer) => {
    const kind = reviewer.role === "code-reviewer" ? "code" : "docs";
    const need = reviewer.required ? "required" : "advisory";
    return `  ${kind} review by ${reviewer.provider} (${need})  ${lastOf(ledger, phase, reviewer)}`;
  });
};
var outsideReport = (root2) => {
  const ledger = readLedger(root2);
  if (!ledger.ok) return [`Outside reviews: ${ledger.why}`];
  const groups = /* @__PURE__ */ new Map();
  for (const entry2 of reviewsOf(ledger.entries, {})) {
    const key = `${entry2["phase"]} ${entry2["kind"]} ${entry2["provider"]}`;
    const group3 = groups.get(key) ?? [];
    group3.push(entry2);
    groups.set(key, group3);
  }
  return [...groups].map(
    ([key, list]) => `outside: phase ${key}: ${plural(list.length, "review")}, last ${list.at(-1)?.["verdict"]}`
  );
};
var describeOutside = (root2, reviewer) => {
  const { role: role2, provider: name2, model, required } = reviewer;
  const provider = loadProviders(root2).providers[name2];
  const state = provider ? allowState(root2, provider, name2) : "unknown";
  const address = () => {
    if (!provider) return "?";
    return provider.kind === "http" ? hostOf(provider) : `the command ${where(provider)}`;
  };
  const need = required ? "required" : "advisory";
  const note2 = state === "allowed" ? "" : `, ${state.toUpperCase()}`;
  return `${role2} + ${name2} (${model}) at ${address()}, ${need}${note2}`;
};
var outsideInUse = (root2) => existsSync9(allowFile(root2)) || loadRoles(root2).outside.length > 0;

// src/closing/approval-notes.ts
var quickNote = (existingDocs) => existingDocs && !parseVerdict(existingDocs).pass ? "Approved as quick even though its docs review failed." : "Approved as quick: no docs review.";
var LOST = "The earlier approval could not be read, so what changed in the scope since then was not checked, and tests and budget are compared from this approval on.";
var openingNotes = (opening3) => {
  const { noGit, isLost, quick, existingDocs, allowance, locked, wasLocked } = opening3;
  const dropped = wasLocked.filter((path) => !locked.includes(path));
  return [
    ...noGit ? [noGit] : [],
    ...isLost ? [LOST] : [],
    ...quick ? [quickNote(existingDocs)] : [],
    ...allowance ? [`The scope allows removing tests: ${allowance}.`] : [],
    ...locked.length ? [`Locked tests, closed to edits until the gate: ${listed(locked)}.`] : [],
    ...dropped.length ? [`No longer locked: ${listed(dropped)}.`] : []
  ];
};
var signedNote = (table2) => {
  const changed3 = differsFromDefaults(table2);
  return changed3.length ? `Roles signed: ${changed3.map(describeRole).join(", ")}; the others are at their defaults.` : "Roles signed: all seven at their defaults.";
};
var startNote = ({ table: table2, used }) => {
  if (!used) {
    return "No doc-reviewer start was recorded for this phase, so the model behind the docs review is not known.";
  }
  const signed = table2.find((row2) => row2.role === "doc-reviewer");
  const last = `${used.model}/${used.effort}`;
  return used.model === signed?.model && used.effort === signed.effort ? `The last recorded doc-reviewer start used ${last}, the one being signed.` : `Warning: the last recorded doc-reviewer start used ${last}, but doc-reviewer is being signed as ${signed?.model}/${signed?.effort}.`;
};
var skippedNote = (docsOutside) => {
  const names2 = docsOutside.map((o) => `${o.provider}${o.required ? " (required)" : ""}`);
  return `Skipped, because this is a quick approval with no docs review: ${names2.join(", ")} as outside doc reviewer.`;
};
var roleNotes = (signing) => {
  const { quick, table: table2, described, docsOutside } = signing;
  const weak = weakReviewerNote(table2);
  return [
    signedNote(table2),
    ...quick ? [] : [startNote(signing)],
    ...described.length ? [`Outside reviewers signed: ${described.join("; ")}.`] : [],
    ...quick && docsOutside.length ? [skippedNote(docsOutside)] : [],
    ...weak ? [`Warning: ${weak}`] : []
  ];
};
var checksNote = (checks, runs) => {
  if (checks.length) return `The gate will run: ${checks.join(" ; ")}.`;
  return runs.length ? "No project checks are configured." : "No checks are configured, so the gate cannot pass until .phaseproof/config.json has some.";
};
var count2 = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"}`;
var budgetNote = ({ lines: lines3, files }) => {
  const parts = [
    lines3 !== null ? count2(lines3, "line") : null,
    files !== null ? count2(files, "file") : null
  ];
  return `Budget: ${parts.filter(Boolean).join(", ")} of code.`;
};
var docsNote = (docPaths) => {
  const usable = docPaths.filter(usableDocPath).join(", ");
  return `Always writable as docs: ${usable || "Markdown files only"}.`;
};
var planNotes = ({ config, runs, budget }) => {
  const { checks, docPaths } = config;
  const numbered = runs.map((run3, at4) => `(${at4 + 1}) ${run3}`).join(" ");
  const isDefault = JSON.stringify(docPaths) === JSON.stringify(DEFAULT_CONFIG.docPaths);
  return [
    checksNote(checks, runs),
    ...runs.length ? [`For this phase it also runs: ${numbered}.`] : [],
    ...budget ? [budgetNote(budget)] : [],
    ...isDefault ? [] : [docsNote(docPaths)]
  ];
};

// src/closing/options.ts
var FLAGS = ["--quick", "--new-base"];
var approveOptions = (args, current) => {
  const unknown = args.filter((arg) => arg.startsWith("--") && !FLAGS.includes(arg));
  if (unknown.length) {
    refuse(`unknown option ${unknown.join(", ")}. Options: ${FLAGS.join(", ")}`);
  }
  const phase = padPhase(args.find((arg) => !arg.startsWith("--")) ?? current);
  if (phase !== current) refuse(`current phase is ${current}, not ${phase}`);
  return { phase, quick: args.includes("--quick"), newBase: args.includes("--new-base") };
};

// src/closing/proof-note.ts
var dockerNote = ({ docker }) => docker ? `docker: ${docker.path}, endpoint ${docker.endpoint ?? "unknown"}, daemon ${String(docker.daemonId).slice(0, 12)}. sim run uses this program and refuses any other daemon.` : "Docker was not found or is not answering, so no docker program is recorded. sim run refuses until you approve again with Docker running.";
var proofNote = (proof2) => {
  const signed = `Proof required. Signed ${Object.keys(proof2.files).length} files under sim/. They are closed to edits now; a change by any route closes code until you approve again.`;
  const overlay = proof2.lines.length ? ["What the overlay does to each service:", ...proof2.lines] : [];
  return [signed, ...overlay, dockerNote(proof2)].join("\n");
};

// src/closing/io/require.ts
import { basename as basename3 } from "node:path";
var oneFolder = (root2, phase) => {
  const dirs = phaseDirs(root2, phase);
  if (dirs.length > 1) {
    const names2 = dirs.map((dir) => basename3(dir)).join(", ");
    refuse(
      `phase ${phase} has ${dirs.length} folders (${names2}). Keep one; a quick fix waits for the current phase or goes into its scope.`
    );
  }
  return dirs[0] ?? null;
};
var removalAllowance = (root2, phase) => scopeList(scopeText(root2, phase), SCOPE_LINES.removesTests).join(", ");
var reviewRefusal = ({ phase, kind }, why) => refuse(
  `${kind} review for phase ${phase}: ${why} (.phaseproof/reviews/phase-${phase}-${kind}.md)`
);
var passedReview = (root2, review2) => {
  const text = readText(reviewFile(root2, review2.phase, review2.kind));
  const verdict = parseVerdict(text);
  if (!verdict.pass || text === null) return reviewRefusal(review2, verdict.reason);
  return text;
};
var firstSeen = (root2, review2, { text, approval = null }) => {
  if (!strictFirst(root2, review2.kind)) return null;
  const found2 = firstReview(root2, review2, { text, approval });
  if (!found2.ok) return reviewRefusal(review2, found2.why);
  return found2;
};
var hostsInPlace = (root2, hostProblems2, approvedWith = null) => {
  const [problem3] = hostProblems2(root2);
  if (problem3 !== void 0) refuse(problem3);
  const installed2 = installedHosts(root2);
  const signed = Array.isArray(approvedWith) ? approvedWith : [];
  const missing3 = signed.filter((host) => !installed2.some((name2) => name2 === host));
  if (missing3.length) {
    refuse(
      `phase was approved with ${missing3.join(", ")} installed, but .phaseproof/approvals/hosts.json no longer lists it. The owner runs phaseproof install ${String(missing3[0])}, then approves again`
    );
  }
};
var rolesInOrder = (root2) => {
  const roles2 = loadRoles(root2);
  const [problem3] = roles2.problems;
  if (problem3) refuse(`${problem3.key} ${problem3.message} (.phaseproof/config.json)`);
  return roles2;
};

// src/closing/io/scope-lines.ts
import { realpathSync as realpathSync3, statSync as statSync6 } from "node:fs";
import { relative as relative2 } from "node:path";

// src/affected/io/base.ts
import { existsSync as existsSync10 } from "node:fs";

// src/affected/dependents.ts
var FOUND_BY_NAME = 10;
var idOf = (path) => sha256(path).slice(0, 10);
var hasScopeLines = (approval) => touchesOf(approval) !== null || usedByOf(approval) !== null;
var outsideTouches = (files, touches, docPaths) => {
  if (touches === null || touches === "any") return [];
  return files.filter(
    ({ path }) => !touches.some((pattern2) => globMatches(pattern2, path)) && !isDoc(path, docPaths) && !isTestOrBesideTests(path) && !path.split("/").some(inStateDir)
  );
};
var dependentsOf = (sources) => {
  const { usedBy: usedBy2, entries: entries2, outside: outside3, gone = /* @__PURE__ */ new Set() } = sources;
  const named5 = new Set(usedBy2.map(({ path }) => path));
  const changed3 = new Set(outside3.map(({ path }) => path));
  const byPath2 = new Map(entries2.map((entry2) => [entry2.path, entry2]));
  const asListed2 = (path) => {
    const { line = null, names: names2 = [] } = byPath2.get(path) ?? {};
    return { id: idOf(path), path, line, names: names2, isGone: gone.has(path) };
  };
  const others = entries2.filter(({ path }) => !named5.has(path));
  return {
    named: [...named5].filter((path) => !changed3.has(path)).map(asListed2),
    found: others.slice(0, FOUND_BY_NAME).map(({ path }) => asListed2(path)),
    more: others.slice(FOUND_BY_NAME),
    outside: outside3.map(({ path, kind }) => ({ id: idOf(path), path, kind }))
  };
};

// src/affected/io/git-env.ts
var ELSEWHERE = /* @__PURE__ */ new Set([
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_COMMON_DIR",
  "GIT_INDEX_FILE",
  "GIT_OBJECT_DIRECTORY",
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_NAMESPACE",
  "GIT_PREFIX"
]);
var gitEnv = () => Object.fromEntries(Object.entries(process.env).filter(([name2]) => !ELSEWHERE.has(name2)));

// src/affected/io/base.ts
var DEFAULT_BRANCHES = [
  "refs/remotes/origin/HEAD",
  "refs/remotes/origin/main",
  "refs/remotes/origin/master",
  "refs/heads/main",
  "refs/heads/master"
];
var answer2 = (cwd, args) => {
  const result = spawnGit(cwd, args, { env: gitEnv() });
  return result.status === 0 ? result.stdout.trim() : null;
};
var isNotInstalled = (error) => error !== void 0 && "code" in error && error.code === "ENOENT";
var noTreeAt = (cwd, said) => {
  const isSo = (question) => answer2(cwd, ["rev-parse", question]) === "true";
  if (said.includes("bare repository")) return "no-work-tree";
  if (isSo("--is-inside-git-dir") || isSo("--is-bare-repository")) return "no-work-tree";
  if (said.includes("not a git repository")) return "no-repository";
  throw new Error(`git failed: ${said}`);
};
var noGitAt = (cwd) => {
  const env = { ...gitEnv(), LC_ALL: "C" };
  const result = spawnGit(cwd, ["rev-parse", "--show-toplevel"], { env });
  if (isNotInstalled(result.error)) return "no-program";
  if (result.error || result.signal) throw result.error ?? new Error(`git: ${result.signal}`);
  return result.status === 0 ? null : noTreeAt(cwd, result.stderr);
};
var isBelowTop = (cwd) => Boolean(answer2(cwd, ["rev-parse", "--show-prefix"]));
var commitQuery = (name2) => [
  "rev-parse",
  "--verify",
  "--quiet",
  `${name2}^{commit}`
];
var commitOf = (cwd, name2) => answer2(cwd, commitQuery(name2));
var commitThere = (cwd, name2) => {
  const result = spawnGit(cwd, commitQuery(name2), { env: gitEnv() });
  if (result.status === 0) return result.stdout.trim();
  if (result.status === 1) return null;
  throw result.error ?? new Error(`git failed: ${result.stderr || result.signal}`);
};
var topOf = (cwd) => answer2(cwd, ["rev-parse", "--show-toplevel"]);
var rootOf = (cwd) => {
  const project = findRoot(cwd);
  const top2 = topOf(cwd);
  if (top2 === null) return isActive(project) ? project : cwd;
  return isActive(project) && topOf(project) === top2 ? project : top2;
};
var openApproval = (root2) => {
  const phase = currentPhase(root2);
  if (!phase || existsSync10(gateFile(root2, phase)) || !existsSync10(approvalFile(root2, phase))) {
    return null;
  }
  return loadApproval(root2, phase);
};
var lastCommitAt = (cwd) => {
  if (commitOf(cwd, "HEAD~1")) return "there";
  return answer2(cwd, ["rev-parse", "--is-shallow-repository"]) === "true" ? "shallow" : "only";
};
var approvedAt = (cwd, approval) => {
  const base2 = baseOf(approval);
  const commit = typeof base2 === "string" && !base2.startsWith("-") ? commitThere(cwd, base2) : null;
  return commit ? { ok: true, commit, from: "approval" } : { ok: false, reason: "approval-base" };
};
var approvalWithLines = (cwd) => {
  const approval = openApproval(rootOf(cwd));
  return approval && hasScopeLines(approval) ? approval : null;
};
var leftAt = (cwd, head) => {
  const branch = DEFAULT_BRANCHES.map((ref2) => commitOf(cwd, ref2)).find((commit2) => commit2);
  const commit = branch ? answer2(cwd, ["merge-base", branch, head]) : null;
  return commit ? { ok: true, commit, from: "branch" } : { ok: true, commit: head, from: "head" };
};
var namedBy = (cwd, given) => {
  const commit = given.startsWith("-") ? null : commitOf(cwd, given);
  return commit ? { ok: true, commit, from: "given" } : { ok: false, reason: "no-base" };
};
var headOf2 = (cwd) => {
  const cause = noGitAt(cwd);
  if (cause !== null) return { ok: false, reason: "no-git", cause };
  const head = commitThere(cwd, "HEAD");
  return head === null ? { ok: false, reason: "no-commit" } : { head };
};
var orFailed = (find) => {
  const found2 = attempt(find);
  return found2.ok ? found2.value : { ok: false, reason: "git-failed", error: found2.error };
};
var findPhaseBase = (cwd, approval) => orFailed(() => {
  const found2 = headOf2(cwd);
  return "head" in found2 ? approvedAt(cwd, approval) : found2;
});
var baseFrom = (cwd, given) => {
  const found2 = headOf2(cwd);
  if (!("head" in found2)) return found2;
  const { head } = found2;
  if (given !== null) return namedBy(cwd, given);
  const approval = openApproval(rootOf(cwd));
  return approval ? approvedAt(cwd, approval) : leftAt(cwd, head);
};
var findBase = (cwd, given) => orFailed(() => baseFrom(cwd, given));

// src/affected/io/dependents.ts
import { existsSync as existsSync11 } from "node:fs";
import { join as join19 } from "node:path";

// src/affected/diff.ts
var NUMSTAT = /^(\d+|-)\t(\d+|-)\t/;
var recordOf = (header, next2) => {
  const [oldMode = "", newMode, oldId = "", , code = ""] = header.slice(1).split(" ");
  const status3 = code.slice(0, 1);
  const first2 = next2();
  const isPair2 = status3 === "R";
  return {
    status: status3,
    path: isPair2 ? next2() : first2,
    from: isPair2 ? first2 : null,
    oldId,
    isSameFile: status3 === "M" && oldMode === newMode && oldMode.startsWith("100")
  };
};
var countOf2 = (token, next2) => {
  const [counted3 = "", added2] = NUMSTAT.exec(token) ?? [];
  const inline2 = token.slice(counted3.length);
  if (!inline2) next2();
  return [inline2 || next2(), { isBinary: added2 === "-" }];
};
var summaryOf = (output2) => {
  const tokens = output2.split("\0").values();
  const next2 = () => tokens.next().value ?? "";
  const records = [];
  const counts = /* @__PURE__ */ new Map();
  for (const token of tokens) {
    if (token.startsWith(":")) records.push(recordOf(token, next2));
    else if (NUMSTAT.test(token)) counts.set(...countOf2(token, next2));
  }
  return { records, counts };
};
var pathIn = (header) => {
  const pathAfter = (mark3) => {
    const line = header.find((each) => each.startsWith(mark3));
    return line ? plusPath(line) : null;
  };
  return pathAfter("+++ ") ?? pathAfter("--- ");
};
var sectionsOf = (patch) => `
${patch}`.split("\ndiff --git ").flatMap((section) => {
  const lines3 = section.split("\n");
  const hunk = lines3.findIndex((line) => line.startsWith("@@"));
  const path = hunk < 0 ? null : pathIn(lines3.slice(0, hunk));
  return path === null ? [] : [{ path, hunks: lines3.slice(hunk) }];
});
var linesByPath = (patch) => {
  const files = /* @__PURE__ */ new Map();
  for (const { path, hunks } of sectionsOf(patch)) {
    const found2 = files.get(path) ?? { added: [], removed: [] };
    files.set(path, found2);
    for (const line of hunks) {
      if (line.startsWith("+")) found2.added.push(line.slice(1));
      else if (line.startsWith("-")) found2.removed.push(line.slice(1));
    }
  }
  return files;
};
var HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
var hunkOf = (line) => {
  const found2 = HUNK.exec(line);
  if (!found2) return [];
  const [, oldAt, oldCount = "1", at4, count3 = "1"] = found2;
  return [
    { oldAt: Number(oldAt), oldCount: Number(oldCount), at: Number(at4), count: Number(count3) }
  ];
};
var hunksByPath = (patch) => new Map(sectionsOf(patch).map(({ path, hunks }) => [path, hunks.flatMap(hunkOf)]));
var generatedIn = (output2) => {
  const fields3 = output2.split("\0");
  return new Set(
    fields3.filter((_, at4) => at4 % 3 === 0 && ["set", "true"].includes(fields3[at4 + 2] ?? ""))
  );
};

// src/affected/left-out.ts
import { basename as basename4 } from "node:path";
var MAX_BYTES2 = 1024 * 1024;
var MAX_LINE = 4096;
var LOCKFILES = /* @__PURE__ */ new Set([
  "package-lock.json",
  "npm-shrinkwrap.json",
  "pnpm-lock.yaml",
  "bun.lockb",
  "go.sum",
  "go.work.sum",
  "packages.lock.json",
  "Package.resolved",
  ".terraform.lock.hcl",
  "conda-lock.yml"
]);
var isLockfile = (path) => {
  const name2 = basename4(path);
  return LOCKFILES.has(name2) || name2.endsWith(".lock") || name2.endsWith(".lockfile");
};
var PATH_RULES = [
  ["state", (path) => path.split("/").some(inStateDir)],
  ["secret", (path) => looksSecret(path)],
  ["docs", (path, { docPaths }) => isDoc(path, docPaths)],
  ["test", (path) => isTestOrBesideTests(path)],
  ["lockfile", (path) => isLockfile(path)],
  ["generated", (path, { isGenerated }) => isGenerated(path)]
];
var hasLongLine = (text) => text.split("\n").some((line) => line.length - (line.endsWith("\r") ? 1 : 0) > MAX_LINE);
var judgeFile = (path, content, rules) => {
  const ruled = PATH_RULES.find(([, holds]) => holds(path, rules));
  if (ruled) return { kept: false, why: ruled[0] };
  if (content.size > MAX_BYTES2) return { kept: false, why: "large" };
  const text = content.read();
  if (text === null) return { kept: false, why: "unreadable" };
  if (text.includes("\0")) return { kept: false, why: "binary" };
  return hasLongLine(text) ? { kept: false, why: "long-line" } : { kept: true, text };
};

// src/affected/names.ts
import { posix } from "node:path";

// src/affected/comments.ts
import { extname } from "node:path";
var SLASHES = ["//", "/*"];
var STAR = /^\*(?:[ /]|\r?$)/;
var STYLES = [
  {
    endings: "js mjs cjs jsx ts mts cts tsx vue svelte java kt kts scala groovy go rs swift dart c h cc cpp hpp cs m mm php proto",
    marks: SLASHES,
    hasStar: true
  },
  { endings: "css scss less", marks: SLASHES },
  { endings: "py rb sh bash zsh pl r ex exs yml yaml toml tf", marks: ["#"] },
  { endings: "sql lua hs", marks: ["--"] },
  { endings: "html xml svg vue svelte", marks: ["<!--"] }
];
var stylesOf = (path) => {
  const ending2 = extname(path).slice(1).toLowerCase();
  return STYLES.filter(({ endings }) => endings.split(" ").includes(ending2));
};
var codeLines = (lines3, path) => {
  const styles = stylesOf(path);
  const marks2 = styles.flatMap((style) => style.marks);
  const hasStar = styles.some((style) => style.hasStar);
  return lines3.filter((line) => {
    const start4 = line.trimStart();
    return !(marks2.some((mark3) => start4.startsWith(mark3)) || hasStar && STAR.test(start4));
  });
};

// src/affected/language-words.ts
var WORDS2 = `
abstract accessor actual alias align alignas alignof allowed alter annotation anyopaque argc
argv arguments array assert associatedtype asserts async auto await become begin between bigint
bool boolean break byte bytes case cast catch chan char charset class clone cobegin column
commit companion concept const consteval constexpr constinit constraint constructor contextual
continue contract copy covariant crate create crossinline cursor database debugger declare
decltype default defer define deinit delegate delete deriving descending distinct double dynamic
each echo elif else elseif elsif encoding endif enum ensure esac eval event except exception
exec exit expect explicit export extends extension extern external fallthrough false fileprivate
final finally fixed float fold foreach foreign friend from func function generated global goto
grant group guard having hiding identifier immutable impl implements implicit import include
index indirect infer infix init inline inner inout insert instance instanceof int8 integer
interface internal into intrinsic join keyof lambda lateinit lazy left lemma limit local lock
long loop macro match method mixin module mutable mutating namespace native never next noexcept
noinline nonisolated nonlocal nonmutating none null nullptr number numeric object offset only
opaque open operator optional order outer override package packed params pass perform precedence
precision primary print private procedure prop property protected protocol public pure qualified
raise range readonly record recur redo reference references register reified reinterpret repeat
require required requires rescue restrict retry return returning right rollback root satisfies
sealed select self sender setof short signed sizeof some source stackalloc static strictfp
string struct subscript super suspend switch symbol synchronized table tailrec template then
this thread throw throws trait transaction transient trigger true truncate type typealias
typedef typeid typename typeof typeset undefined uint union unique unit unknown unless unsafe
unsigned until update using vararg varchar virtual void volatile weak when where while with
without yield

Array ArrayBuffer AssertionError AttributeError BaseException BigDecimal BigInt Boolean Buffer
Byte Callable Char Character Class Collection Comparable Console DataView Date DateTime Decimal
Dictionary Double Enum Error EvalError Exception False FileNotFoundError Float Float32Array
Float64Array Function Generator Hash HashMap HashSet ImportError IndexError Infinity Int16Array
Int32Array Int8Array Integer Intl IOError Iterable Iterator JSON KeyError LinkedList List Long
Match Math Module NameError None NotImplementedError Nothing Null Number Object Option Optional
OSError Pair Partial Path Pick Promise Proxy RangeError Readonly ReadonlyArray Record Reflect
RegExp Result RuntimeError Self Sequence Short Some StopIteration String StringBuilder Symbol
SyntaxError System Thread Throwable Time True Tuple Type TypeError Uint16Array Uint32Array
Uint8Array Union Unit URIError ValueError Vector Void WeakMap WeakSet

append apply bind call ceil charAt charCodeAt chomp clear close concat console contains count
dict each_with_index endsWith entries enumerate equals every extend fetch fill filter find
findIndex first flat flatMap floor format freeze fromEntries fromkeys getattr get_class getClass
getOrDefault getOrElse hasattr hash hashCode hasOwnProperty includes indexOf input inspect
isArray isEmpty isinstance issubclass items iter keys last lastIndexOf length listOf lower
lowercase main make mapOf merge mutableListOf mutableMapOf mutableSetOf name ones panic parse
parseFloat parseInt preventDefault printf println process prototype push puts pytest read
readline reduce reject remove repr require_once require_relative resolve reverse round setattr
setInterval setOf setTimeout shift size slice sort sorted sourced split sprintf startsWith
stderr stdin stdout strconv strlen strings strip substr substring test toList toLowerCase
toString toUpperCase trim trimEnd trimStart tuple unshift upper uppercase value valueOf values
vector window document write attr attr_accessor attr_reader attr_writer each_pair elements empty
exists describe assertEquals assertEqual assertTrue assertFalse raises self__ __init__ __main__
__name__ __str__ __repr__ __proto__ __dirname __filename __file__ __class__ __dict__ __all__

usize isize uint8 uint16 uint32 uint64 int16 int32 int64 float32 float64 size_t ssize_t uint8_t
uint16_t uint32_t uint64_t int8_t int16_t int32_t int64_t wchar_t nullptr_t

error errors args kwargs rune iota recover complex complex64 complex128 uintptr imag real
staticmethod classmethod dataclass frozenset bytearray memoryview globals locals reversed
callable Override Nullable Deprecated Throws unwrap isset unset endforeach endwhile include_once
exports localStorage HTMLElement malloc calloc memcpy memset ifdef ifndef pragma NULL proc
`;
var LANGUAGE_WORDS = new Set(WORDS2.split(/\s+/).filter(Boolean));

// src/affected/words.ts
var RUN = /[\p{L}\p{M}\p{N}_$\u200C\u200D]{4,}/gu;
var LETTER = new RegExp("\\p{L}", "gu");
var MIN_LETTERS = 4;
var runsIn = (line) => line.match(RUN) ?? [];
var isName = (word2) => !LANGUAGE_WORDS.has(word2) && (word2.match(LETTER)?.length ?? 0) >= MIN_LETTERS;
var wordsIn = (text) => runsIn(nfc(text));
var firstLines = (text, isWanted2) => {
  const found2 = /* @__PURE__ */ new Map();
  for (const [at4, line] of nfc(text).split("\n").entries()) {
    for (const word2 of runsIn(line)) {
      if (!found2.has(word2) && isWanted2(word2)) found2.set(word2, at4 + 1);
    }
  }
  return found2;
};

// src/affected/names.ts
var contentOf = (lines3) => {
  const text = lines3.join("\n");
  return { size: Buffer.byteLength(text), read: () => text };
};
var wordsOfLines = (lines3, path) => codeLines(lines3, path).flatMap(wordsIn);
var removedLines = (edit) => {
  const { size, read: read3 } = contentOf(edit.removed);
  return size > MAX_BYTES2 || hasLongLine(read3() ?? "") ? [] : edit.removed;
};
var fromLines = (edit, content, rules) => {
  const now2 = judgeFile(edit.path, content, rules);
  if (!now2.kept) return [];
  if (edit.kind === "new") return wordsOfLines(now2.text.split("\n"), edit.path);
  return [
    ...wordsOfLines(edit.added, edit.path),
    ...wordsOfLines(removedLines(edit), edit.from ?? edit.path)
  ];
};
var importName = (path) => {
  const { name: name2, dir } = posix.parse(path);
  return wordsIn(name2).some(isName) ? name2 : posix.basename(dir);
};
var fromOldName = (edit, content, rules) => {
  if (edit.kind !== "moved" && edit.kind !== "deleted") return [];
  const old = edit.from ?? edit.path;
  return judgeFile(old, content, rules).kept ? wordsIn(importName(old)) : [];
};
var nameChange = (edit, current, rules) => {
  const { kind, path, from } = edit;
  const content = kind === "deleted" ? contentOf(edit.removed) : current;
  const isReadable3 = content !== null && !edit.isBinary;
  const words = isReadable3 ? [...fromLines(edit, content, rules), ...fromOldName(edit, content, rules)] : [];
  return { kind, path, from, names: new Set(words.filter(isName)) };
};
var allNames = (changes2) => new Set(changes2.flatMap((change2) => [...change2.names]));

// src/affected/why.ts
var NO_GIT2 = {
  "no-repository": "this folder is not a git repository",
  "no-work-tree": "there are no checked-out files here (this is a bare repository, or the inside of .git)",
  "no-program": "git is not installed, or is not on PATH"
};
var notCompared2 = (why) => {
  if (why.reason === "no-git") return NO_GIT2[why.cause];
  return why.reason === "no-commit" ? "there is no commit yet" : "the commit this phase started on is not there to compare with";
};
var gitSaid = (error) => {
  const [first2 = ""] = (error instanceof Error ? error.message : String(error)).trim().split("\n");
  return printable(first2);
};
var UnreadableFile = class extends Error {
};
var whatFailed = (error) => error instanceof UnreadableFile ? {
  why: `${printable(error.message)} could not be read`,
  fix: "Give yourself permission to read it"
} : {
  why: `git could not read this repository (${gitSaid(error)})`,
  fix: 'Run "git status" here to see what is wrong'
};

// src/affected/io/files.ts
import { lstatSync as lstatSync8, readFileSync as readFileSync7 } from "node:fs";
import { join as join18 } from "node:path";
var gitOutput = (root2, args, call3) => {
  const result = spawnGit(root2, ["-c", "core.quotePath=false", ...args], {
    ...call3,
    env: gitEnv()
  });
  if (result.status !== 0) {
    throw new Error(`git failed: ${result.stderr || result.error?.message}`);
  }
  return result.stdout;
};
var untrackedFiles2 = (root2) => nulList(gitOutput(root2, ["ls-files", "-z", "--others", "--exclude-standard"]));
var trackedFiles = (root2) => nulList(gitOutput(root2, ["ls-files", "-z", "--cached"]));
var generatedFiles = (root2, paths2) => {
  if (paths2.length === 0) return /* @__PURE__ */ new Set();
  const input = paths2.map((path) => `${path}\0`).join("");
  const args = ["check-attr", "-z", "--stdin", "linguist-generated"];
  return generatedIn(gitOutput(root2, args, { input }));
};
var contentAt = (root2, path) => {
  const file = join18(root2, path);
  const found2 = attempt(() => lstatSync8(file));
  if (!found2.ok || !found2.value.isFile()) return null;
  return {
    size: found2.value.size,
    read: () => readOrDefault(() => readFileSync7(file, "utf8"), null)
  };
};

// src/affected/io/changes.ts
var DIFF2 = ["-c", `core.bigFileThreshold=${MAX_BYTES2 + 1}`, "diff-index", "--relative"];
var AS_IT_IS = ["--no-ext-diff", "--no-textconv", "--no-color", "--ignore-submodules=dirty"];
var KINDS2 = {
  A: "new",
  D: "deleted",
  R: "moved"
};
var diffOf = (root2, { base: base2, renames }, output2) => {
  const found2 = renames ? "--find-renames" : "--no-renames";
  return gitOutput(root2, [...DIFF2, ...AS_IT_IS, found2, ...output2, base2, "--"]);
};
var quoted = (path) => `"${path.replace(/[\\"]/g, "\\$&").replace(/\n/g, "\\n")}"
`;
var untouched = (root2, { records, counts }) => {
  const suspects = records.filter(
    ({ isSameFile, path }) => isSameFile && (counts.get(path)?.isBinary ?? true)
  );
  if (suspects.length === 0) return /* @__PURE__ */ new Set();
  const prefix = gitOutput(root2, ["rev-parse", "--show-prefix"]).replace(/\n$/, "");
  const input = suspects.map(({ path }) => quoted(`${prefix}${path}`)).join("");
  const ids = gitOutput(root2, ["hash-object", "--stdin-paths"], { input }).split("\n");
  return new Set(suspects.filter(({ oldId }, at4) => ids[at4] === oldId).map(({ path }) => path));
};
var summaryAt = (root2, query) => {
  const summary2 = summaryOf(diffOf(root2, query, ["--raw", "--numstat", "-z", "--abbrev=64"]));
  const same = untouched(root2, summary2);
  return { ...summary2, records: summary2.records.filter(({ path }) => !same.has(path)) };
};
var fileOf = ({ status: status3, path, from }) => ({
  kind: KINDS2[status3] ?? "changed",
  path,
  from
});
var filesOf = (root2, summary2) => {
  const untracked = untrackedFiles2(root2);
  const added2 = new Set(untracked);
  return [
    ...summary2.records.map(fileOf).filter(({ path }) => !added2.has(path)),
    ...untracked.map((path) => ({ kind: "new", path, from: null }))
  ];
};
var hadFile = (record3) => record3 !== void 0 && record3.status !== "A" && record3.status !== "T";
var patchOf = (root2, query) => {
  const patch = ["--patch", "--unified=0", "--inter-hunk-context=0"];
  return diffOf(root2, query, [...patch, "--src-prefix=b/", "--dst-prefix=b/"]);
};
var readDiff = (root2, base2) => {
  const query = { base: base2, renames: true };
  const summary2 = summaryAt(root2, query);
  const records = new Map(summary2.records.map((record3) => [record3.path, record3]));
  const files = filesOf(root2, summary2).map((file) => {
    const record3 = file.kind === "new" ? void 0 : records.get(file.path);
    const oldId = hadFile(record3) ? record3?.oldId ?? null : null;
    return { ...file, oldId, isBinary: summary2.counts.get(file.path)?.isBinary === true };
  });
  return { files, hunks: hunksByPath(patchOf(root2, query)) };
};
var readChangedFiles = (root2, base2) => filesOf(root2, summaryAt(root2, { base: base2, renames: false }));
var changedContent = (root2, path) => {
  const content = contentAt(root2, path);
  if (content === null) return null;
  const read3 = () => {
    const text = content.read();
    if (text === null) throw new UnreadableFile(path);
    return text;
  };
  return { size: content.size, read: read3 };
};
var readChanges = (root2, base2, docPaths) => {
  const query = { base: base2, renames: true };
  const summary2 = summaryAt(root2, query);
  const files = filesOf(root2, summary2);
  const lines3 = linesByPath(patchOf(root2, query));
  const paths2 = files.flatMap(({ path, from }) => from === null ? [path] : [path, from]);
  const generated = generatedFiles(root2, paths2);
  const rules = { docPaths, isGenerated: (path) => generated.has(path) };
  return files.map((file) => {
    const edit = {
      ...file,
      isBinary: summary2.counts.get(file.path)?.isBinary === true,
      added: lines3.get(file.path)?.added ?? [],
      removed: lines3.get(file.path)?.removed ?? []
    };
    return nameChange(edit, changedContent(root2, file.path), rules);
  });
};

// src/affected/io/dependents.ts
var outsideIn = ({ root: root2, base: base2 }, approval) => {
  const touches = touchesOf(approval);
  if (touches === null || touches === "any") return [];
  const files = readChangedFiles(root2, base2.commit);
  return outsideTouches(files, touches, loadConfig(root2).docPaths);
};
var goneOf = (root2, usedBy2) => new Set(usedBy2.map(({ path }) => path).filter((path) => !existsSync11(join19(root2, path))));
var phaseDependents = ({ root: root2, approval }, listing2) => {
  const usedBy2 = usedByOf(approval) ?? [];
  const gone = goneOf(root2, usedBy2);
  if (!listing2.ok) {
    if (listing2.reason === "git-failed") return { state: "failed", error: listing2.error };
    const dependents2 = dependentsOf({ usedBy: usedBy2, entries: [], outside: [], gone });
    return { state: "named", why: listing2, dependents: dependents2 };
  }
  const outside3 = attempt(() => outsideIn(listing2, approval));
  if (!outside3.ok) return { state: "failed", error: outside3.error };
  const { base: since, changes: changes2, entries: entries2, common, isBelowTop: isBelowTop2 } = listing2;
  const dependents = dependentsOf({ usedBy: usedBy2, entries: entries2, outside: outside3.value, gone });
  const changed3 = changes2.length;
  return { state: "compared", since, changed: changed3, isBelowTop: isBelowTop2, common, dependents };
};

// src/affected/rank.ts
var MAX_USERS = 30;
var SHOWN_NAMES = 5;
var divisorOf = (first2, second) => second === 0 ? first2 : divisorOf(second, first2 % second);
var UNIT = Array.from({ length: MAX_USERS }, (_, at4) => at4 + 1).reduce(
  (multiple, count3) => multiple / divisorOf(multiple, count3) * count3,
  1
);
var byCodeUnit = (first2, second) => first2 < second ? -1 : Number(first2 > second);
var usersOf = (scans, names2) => {
  const users = /* @__PURE__ */ new Map();
  for (const { lines: lines3 } of scans) {
    for (const name2 of lines3.keys()) {
      if (names2.has(name2)) users.set(name2, (users.get(name2) ?? 0) + 1);
    }
  }
  return users;
};
var commonNames = (scans, names2) => [...usersOf(scans, names2)].filter(([, users]) => users > MAX_USERS).sort(([first2, few], [second, many]) => few - many || byCodeUnit(first2, second)).map(([name2]) => name2);
var scored = ({ path, lines: lines3 }, users) => {
  const used = [...lines3].flatMap(([name2, line]) => {
    const count3 = users.get(name2);
    return count3 === void 0 || count3 > MAX_USERS ? [] : [{ name: name2, line, users: count3 }];
  });
  if (used.length === 0) return null;
  used.sort((first2, second) => first2.users - second.users || byCodeUnit(first2.name, second.name));
  return {
    path,
    line: used.reduce((least, { line }) => Math.min(least, line), Infinity),
    names: used.slice(0, SHOWN_NAMES).map(({ name: name2 }) => name2),
    score: used.reduce((sum, each) => sum + UNIT / each.users, 0)
  };
};
var rank = (scans, names2) => {
  const users = usersOf(scans, names2);
  return scans.flatMap((scan2) => scored(scan2, users) ?? []).sort((first2, second) => second.score - first2.score || byCodeUnit(first2.path, second.path)).map(({ path, line, names: shown5 }) => ({ path, line, names: shown5 }));
};

// src/affected/io/list.ts
var scanFiles = (root2, { docPaths, names: names2, changed: changed3 }) => {
  if (names2.size === 0) return [];
  const all = /* @__PURE__ */ new Set([...trackedFiles(root2), ...untrackedFiles2(root2)]);
  const paths2 = [...all].filter((path) => !changed3.has(path));
  const generated = generatedFiles(root2, paths2);
  const rules = { docPaths, isGenerated: (path) => generated.has(path) };
  return paths2.flatMap((path) => {
    const content = contentAt(root2, path);
    const judged3 = content && judgeFile(path, content, rules);
    if (!judged3?.kept) return [];
    return [{ path, lines: firstLines(judged3.text, (word2) => names2.has(word2)) }];
  });
};
var listFrom = (cwd, base2) => {
  const root2 = rootOf(cwd);
  const { docPaths } = loadConfig(root2);
  const changes2 = readChanges(root2, base2.commit, docPaths);
  const names2 = allNames(changes2);
  const changed3 = new Set(changes2.map(({ path }) => path));
  const scans = scanFiles(root2, { docPaths, names: names2, changed: changed3 });
  const entries2 = rank(scans, names2);
  const common = commonNames(scans, names2);
  const place = { isBelowTop: isBelowTop(root2), lastCommit: lastCommitAt(root2) };
  return { ok: true, root: root2, base: base2, changes: changes2, entries: entries2, common, ...place };
};
var listSince = (cwd, found2) => {
  if (!found2.ok) return found2;
  const listed9 = attempt(() => listFrom(cwd, found2));
  return listed9.ok ? listed9.value : { ok: false, reason: "git-failed", error: listed9.error };
};
var listAffected = (cwd, base2) => listSince(cwd, findBase(cwd, base2));

// src/closing/touches-lines.ts
import { isAbsolute as isAbsolute4 } from "node:path";

// src/closing/scope-entry.ts
var refused2 = (reason2) => ({ ok: false, reason: reason2 });
var outside = (name2, written4) => refused2(
  `**${name2}:** in scope.md names "${printable(written4)}", which is outside this project. A phase can only name files of its own project`
);
var openBrackets = (text) => text.split("(").length - text.split(")").length;
var unread = (name2, line) => {
  if (line.isDropping) {
    return `part of the **${name2}:** list in scope.md would not be read, because a blank line or a wrapped line cuts it off. Keep the bullets together, one line each, under a heading line with nothing after it`;
  }
  if (!line.isInline || line.items.every((item) => openBrackets(item) === 0)) return null;
  return openBrackets(line.items.join()) === 0 ? `**${name2}:** in scope.md has a comma inside brackets on one line, which splits it there. Put each file in its own bullet, where a comma is safe` : `**${name2}:** in scope.md has a bracket that is not closed. Close it, or take it out`;
};
var isRunTogether = (reason2) => [...reason2.matchAll(/\(|\)(\s*,)?/g)].reduce(
  (state, [bracket, comma]) => {
    if (bracket === "(") return { ...state, depth: state.depth + 1 };
    if (state.depth > 0) return { ...state, depth: state.depth - 1 };
    return { ...state, isTwo: state.isTwo || comma !== void 0 };
  },
  { depth: 0, isTwo: false }
).isTwo;
var isThere = (disk, path) => {
  const now2 = disk.now(path);
  const kind = now2.kind === "missing" ? disk.before(now2.path) : now2.kind;
  return kind === "file" || kind === "folder";
};
var joined = (name2, items2, disk) => {
  const found2 = items2.find((item) => {
    const { path, reason: reason2 } = readerOf(item);
    if (reason2 !== null && isRunTogether(reason2)) return true;
    return path.includes(",") && !isThere(disk, path);
  });
  return found2 === void 0 ? null : refused2(
    `**${name2}:** in scope.md has several paths in one bullet, "${printable(found2)}". To name each one, give each its own bullet`
  );
};

// src/closing/touches-lines.ts
var NOT_A_LIMIT = "Name the files and folders this phase may change, write any, or take the line out";
var WHOLE_PROJECT = '**Touches:** in scope.md is ".", the whole project. Write any if this phase may change every file, or name the files and folders it may change';
var headOf3 = (written4, before, disk) => {
  const literal2 = before.join("/") || (isAbsolute4(written4) ? "/" : "");
  const found2 = literal2 ? disk.now(literal2) : null;
  if (found2?.kind === "outside") return null;
  return found2 === null || found2.kind === "root" ? [] : [found2.path];
};
var below = (signed, last) => `${signed}/${last !== "**" && last.includes("*") ? "**/*" : "**"}`;
var pattern = (written4, disk) => {
  const parts = toForwardSlashes(written4).split("/");
  const first2 = parts.findIndex((part2) => part2.includes("*"));
  const head = headOf3(written4, parts.slice(0, first2), disk);
  if (head === null || parts.slice(first2).includes("..")) {
    return outside(SCOPE_LINES.touches, written4);
  }
  const rest2 = parts.slice(first2).filter((part2) => part2 !== "" && part2 !== ".");
  const signed = [...head, ...rest2].join("/");
  const value2 = parts.at(-1) === "" ? below(signed, rest2.at(-1) ?? "") : signed;
  return { ok: true, value: value2, note: null };
};
var touched = (written4, disk) => {
  if (written4.includes("*")) return pattern(written4, disk);
  const { path, kind } = disk.now(written4);
  if (kind === "outside") return outside(SCOPE_LINES.touches, written4);
  if (kind === "root") return refused2(WHOLE_PROJECT);
  const hasSlash = toForwardSlashes(written4).endsWith("/");
  if (kind !== "missing") {
    return { ok: true, value: kind === "folder" ? `${path}/` : path, note: null };
  }
  const note2 = hasSlash ? null : `${printable(written4)} does not exist yet, so it is read as one file. End it with a slash if it is a folder.`;
  return { ok: true, value: hasSlash ? `${path}/` : path, note: note2 };
};
var everything = (written4) => {
  if (!written4.some((path) => path === "." || path.toLowerCase() === "any")) return null;
  if (written4.length > 1) {
    return refused2(
      `**Touches:** in scope.md mixes "any" or "." with other entries. ${NOT_A_LIMIT}`
    );
  }
  return written4[0] === "." ? refused2(WHOLE_PROJECT) : { ok: true, touches: "any", notes: [] };
};
var touchesFrom = (line, disk) => {
  const why = unread(SCOPE_LINES.touches, line);
  if (why !== null) return refused2(why);
  const together = joined(SCOPE_LINES.touches, line.items, disk);
  if (together) return together;
  const written4 = line.items.map(cleanPath).filter((path) => path && path.toLowerCase() !== "none");
  if (written4.length === 0) {
    return refused2(
      `**Touches:** in scope.md is empty or says none, which would leave no file to change. ${NOT_A_LIMIT}`
    );
  }
  const whole2 = everything(written4);
  if (whole2) return whole2;
  const entries2 = written4.map((path) => touched(path, disk));
  const bad3 = entries2.find((entry2) => !entry2.ok);
  if (bad3) return bad3;
  const signed = entries2.flatMap((entry2) => entry2.ok ? [entry2] : []);
  const notes = signed.flatMap(({ note: note2 }) => note2 ?? []);
  return { ok: true, touches: signed.map(({ value: value2 }) => value2), notes };
};

// src/closing/used-by-lines.ts
var covers = (touches, path) => touches === null || touches === "any" || touches.some((pattern2) => globMatches(pattern2, path));
var EACH = 'Name each file on its own, as "path" or "path (the reason it can stay)"';
var notAFile = (written4, kind) => {
  if (kind === "folder" || kind === "root" || written4.endsWith("/")) {
    return `which is a folder. ${EACH}`;
  }
  if (kind !== "missing") return null;
  return openBrackets(written4) === 0 ? `which is not a file of this project, now or in the commit this phase is compared with. ${EACH}` : "where a bracket is not closed. Close it, or take it out";
};
var readerFrom = ({ path: written4, reason: reason2 }, { touches, disk }) => {
  const named5 = `**Used by:** in scope.md names "${printable(written4)}"`;
  if (written4.includes("*")) return refused2(`${named5}, which is a pattern. ${EACH}`);
  const now2 = disk.now(written4);
  if (now2.kind === "outside") return outside(SCOPE_LINES.usedBy, written4);
  const why = notAFile(written4, now2.kind === "missing" ? disk.before(now2.path) : now2.kind);
  if (why !== null) return refused2(`${named5}, ${why}`);
  if (reason2 === null && !covers(touches, now2.path)) {
    return refused2(
      `${named5}, which **Touches:** does not cover. Add it to **Touches:**, or give the reason it can stay as it is in brackets after it`
    );
  }
  return { ok: true, reader: { path: now2.path, reason: reason2 } };
};
var readersFrom = (line, named5) => {
  const why = unread(SCOPE_LINES.usedBy, line);
  if (why !== null) return refused2(why);
  const together = joined(SCOPE_LINES.usedBy, line.items, named5.disk);
  if (together) return together;
  const written4 = line.items.map(readerOf).filter(({ path }) => path);
  if (written4.length === 0) {
    return refused2(
      "**Used by:** in scope.md is empty. Name the files that depend on what this phase changes, or write none if you looked and found none"
    );
  }
  const read3 = written4.filter(({ path }) => path.toLowerCase() !== "none").map((reader) => readerFrom(reader, named5));
  const bad3 = read3.find((each) => !each.ok);
  if (bad3) return bad3;
  return { ok: true, usedBy: read3.flatMap((each) => each.ok ? [each.reader] : []) };
};

// src/closing/scope-lines.ts
var readerWords = ({ path, reason: reason2 }) => reason2 === null ? printable(path) : `${printable(path)} (${printable(reason2)})`;
var touchesNote = (touches) => touches === "any" ? "Touches: any file may change." : `Touches, the only code that may change besides tests: ${touches.map(printable).join(", ")}.`;
var usedByNote = (usedBy2) => usedBy2.length ? `Used by, the files that depend on what changes: ${usedBy2.map(readerWords).join(", ")}.` : "Used by: none, no file was found to depend on what changes.";
var NO_LINE = { ok: true, signed: {}, notes: [] };
var touchesPart = (line, disk) => {
  if (line === null) return NO_LINE;
  const read3 = touchesFrom(line, disk);
  if (!read3.ok) return read3;
  const { touches, notes } = read3;
  return { ok: true, signed: { touches }, notes: [touchesNote(touches), ...notes] };
};
var usedByPart = (line, named5) => {
  if (line === null) return NO_LINE;
  const read3 = readersFrom(line, named5);
  if (!read3.ok) return read3;
  const { usedBy: usedBy2 } = read3;
  return { ok: true, signed: { usedBy: usedBy2 }, notes: [usedByNote(usedBy2)] };
};
var planLines = ({ touches, usedBy: usedBy2 }, disk) => {
  const limit = touchesPart(touches, disk);
  if (!limit.ok) return limit;
  const readers = usedByPart(usedBy2, { touches: limit.signed.touches ?? null, disk });
  if (!readers.ok) return readers;
  const signed = { ...limit.signed, ...readers.signed };
  return { ok: true, signed, notes: [...limit.notes, ...readers.notes] };
};

// src/closing/io/scope-lines.ts
var diskPath = (path) => readOrDefault(() => realpathSync3.native(path), path);
var nowAt = (root2, written4) => {
  const target = diskPath(writeTarget(root2, written4));
  const inside2 = toProjectPath(root2, target);
  if (inside2 === null) {
    const kind = relative2(diskPath(root2), target) === "" ? "root" : "outside";
    return { path: toForwardSlashes(written4), kind };
  }
  const path = process.platform === "darwin" ? nfc(inside2) : inside2;
  const found2 = attempt(() => statSync6(target));
  if (!found2.ok) return { path, kind: "missing" };
  return { path, kind: found2.value.isDirectory() ? "folder" : "file" };
};
var beforeAt = (root2, base2, path) => {
  if (typeof base2 !== "string" || base2.startsWith("-")) return "missing";
  if (toProjectPath(root2, path) === null) return "missing";
  const asked2 = spawnGit(root2, ["cat-file", "-t", `${base2}:./${path}`], { env: gitEnv() });
  const type = asked2.status === 0 ? asked2.stdout.trim() : "";
  if (type === "tree") return "folder";
  return type === "blob" ? "file" : "missing";
};
var signedLines = (root2, { phase, base: base2 }) => {
  const scope = scopeText(root2, phase);
  const stray = [SCOPE_LINES.touches, SCOPE_LINES.usedBy].find(
    (name2) => isLineNotRead(scope, name2)
  );
  if (stray) {
    refuse(
      `scope.md has a ${stray} line in a shape that is not read, so approving would leave it out. Write it at the start of its own line as **${stray}:** ..., without a bullet or a space before it`
    );
  }
  const disk = {
    now: (written4) => nowAt(root2, written4),
    before: (path) => beforeAt(root2, base2, path)
  };
  const lines3 = {
    touches: scopeLine(scope, SCOPE_LINES.touches),
    usedBy: scopeLine(scope, SCOPE_LINES.usedBy)
  };
  const read3 = planLines(lines3, disk);
  return read3.ok ? read3 : refuse(read3.reason);
};

// src/closing/io/signable.ts
import { existsSync as existsSync12 } from "node:fs";
import { basename as basename5, join as join21 } from "node:path";

// src/sim/environment/compose.ts
import { join as join20 } from "node:path";

// src/sim/environment/manifest-types.ts
var MANIFEST = "sim/sim.json";
var OVERLAY = "sim/compose.sim.yml";
var DOOR = "door";
var NAME2 = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
var problem = (key, message3) => ({ key, message: message3 });
var ManifestError = class extends Error {
};
var isPort = (value2) => typeof value2 === "number" && Number.isInteger(value2) && value2 >= 1 && value2 <= 65535;
var isWholeFrom = (value2, from, to) => typeof value2 === "number" && Number.isInteger(value2) && value2 >= from && value2 <= to;
var formatProblems = (problems) => problems.map((found2) => `${MANIFEST}: ${found2.key}: ${found2.message}`).join("\n");

// src/sim/environment/compose.ts
var DOOR_DIGEST = "sha256:2192246648c6f5e77d39051cc572201eca0eb006a4bad0347eeab4768415b682";
var DOOR_IMAGE = `nginx:1.30.9-alpine3.24-slim@${DOOR_DIGEST}`;
var PROBE_IMAGE = "curlimages/curl:8.24.0@sha256:7e4453d5b75226300a567e6b7b865d8c0da503d1550bbf5cd57849d69c8d9d4c";
var MOCK_IMAGE = "wiremock/wiremock:3.13.2";
var sealedNetwork = (project) => `${project}_sealed`;
var probeName = (project) => `${project}-probe`;
var projectFilter = (project) => `label=com.docker.compose.project=${project}`;
var base = ({ root: root2, project }) => [
  "compose",
  "-p",
  project,
  "--project-directory",
  root2
];
var composeArgs = (compose, manifest, rest2) => {
  const files = [...manifest.compose ?? [], manifest.overlay ?? OVERLAY].map(
    (file) => join20(compose.root, file)
  );
  return [...base(compose), ...files.flatMap((file) => ["-f", file]), ...rest2];
};
var renderedArgs = (compose, file, rest2) => [...base(compose), "-f", file, ...rest2];
var doorHealth = (port) => ({
  test: ["CMD", "nc", "-z", "127.0.0.1", String(port)],
  interval: "3s",
  timeout: "3s",
  retries: 20
});
var doorSpec = (door) => {
  const servers = Object.entries(door).map(
    ([service, port]) => `server { listen ${port}; set $up ${service}:${port}; proxy_pass $up; }`
  );
  const start4 = `printf '%s\\n' "$DOOR_CONF" > /tmp/door.conf && exec nginx -c /tmp/door.conf -g 'daemon off;'`;
  return {
    image: DOOR_IMAGE,
    conf: `events {} stream { resolver 127.0.0.11 valid=5s; ${servers.join(" ")} }`,
    entrypoint: ["/bin/sh", "-c", start4],
    ports: Object.values(door),
    health: doorHealth(Object.values(door)[0] ?? 80),
    service: DOOR
  };
};

// src/sim/environment/diagnostics.ts
var warn2 = (text) => ({ level: "warn", text });
var ok2 = (text) => ({ level: "ok", text });
var MIN_COMPOSE = [2, 18, 0];
var ARCH = { x86_64: "amd64", aarch64: "arm64" };
var atLeast = (version, minimum) => {
  const got = version.split(".").map(Number);
  const differs = minimum.findIndex((wanted, at4) => (got[at4] ?? 0) !== wanted);
  return differs === -1 || (got[differs] ?? 0) > (minimum[differs] ?? 0);
};
var chipName = (architecture) => ARCH[architecture] ?? architecture;
var composeDiagnostic = (answered2, version) => {
  if (!answered2) return warn2("the docker compose plugin was not found. Install Docker Compose v2");
  if (atLeast(version, MIN_COMPOSE)) return ok2(`docker compose ${version}`);
  return warn2(
    `docker compose ${version} is older than ${MIN_COMPOSE.join(".")}, the oldest phaseproof has been run against. Update Docker`
  );
};

// src/sim/environment/docker-client.ts
var DockerError = class extends Error {
};
var tail2 = (text, lines3 = 20) => String(text).trim().split("\n").slice(-lines3).join("\n");

// src/sim/environment/manifest-browser.ts
var HSTS_NAMES = [
  ...["app", "dev", "page", "new", "day", "foo", "how", "soy", "zip", "mov", "nexus", "channel"]
];
var KEYS = ["playwright", "app", "viewports", "mode", "command", "timeoutSeconds"];
var VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
var VIEW = /^[a-z][a-z0-9-]{0,20}$/;
var MODES = ["container", "host"];
var versionProblems = ({ playwright }) => {
  if (typeof playwright === "string" && VERSION.test(playwright)) return [];
  const message3 = 'must be the exact Playwright version, like "1.65.2": it names the image, and the test files must install the same one';
  return [problem("browser.playwright", message3)];
};
var appProblems = ({ app }, services) => {
  if (!isRecord(app) || !(String(app["service"]) in services) || !isPort(app["port"])) {
    const message4 = 'must name a service of the simulation and its port, {"service": "...", "port": 3000}: the address the browser opens';
    return [problem("browser.app", message4)];
  }
  const service = app["service"];
  if (typeof service !== "string" || !HSTS_NAMES.includes(service)) return [];
  const message3 = `"${service}" is also a top-level domain that Chromium always opens over https, so http://${service}:${app["port"]} never loads. Give the service another name in the compose files`;
  return [problem("browser.app.service", message3)];
};
var isSize = (size) => isWholeFrom(size, 200, 4e3);
var isViewport = (name2, view) => VIEW.test(name2) && isRecord(view) && Object.keys(view).sort().join() === "height,width" && [view["width"], view["height"]].every(isSize);
var viewportProblems = ({ viewports }) => {
  if (viewports === void 0) return [];
  const count3 = isRecord(viewports) ? Object.keys(viewports).length : 0;
  if (!isRecord(viewports) || count3 === 0 || count3 > 8) {
    const message3 = 'must list 1 to 8 named sizes, like {"desktop": {"width": 1280, "height": 720}}: the first is the default (1280 by 720 when not set)';
    return [problem("browser.viewports", message3)];
  }
  return Object.entries(viewports).filter(([name2, view]) => !isViewport(name2, view)).map(
    ([name2]) => problem(
      `browser.viewports.${name2}`,
      'must be a lower-case name with {"width", "height"} whole numbers from 200 to 4000'
    )
  );
};
var isArgument = (value2) => typeof value2 === "string" && value2 !== "" && value2.length < 500;
var isCommand = (command3) => Array.isArray(command3) && command3.length > 0 && command3.length <= 20 && command3.every(isArgument);
var commandProblems = ({ mode, command: command3 }) => {
  if (mode !== "host") {
    return command3 === void 0 ? [] : [problem("browser.command", "is only for host mode")];
  }
  if (isCommand(command3)) return [];
  const message3 = 'host mode needs the command to run, as a list: ["npx", "playwright", "test"]';
  return [problem("browser.command", message3)];
};
var modeProblems = ({ mode }) => {
  if (mode === void 0 || MODES.includes(mode)) return [];
  const message3 = 'must be "container" (the default, sealed) or "host" (a browser on this machine, never proof)';
  return [problem("browser.mode", message3)];
};
var timeoutProblems = ({ timeoutSeconds }) => {
  if (timeoutSeconds === void 0 || isWholeFrom(timeoutSeconds, 10, 1800)) return [];
  const message3 = "must be a whole number of seconds from 10 to 1800";
  return [problem("browser.timeoutSeconds", message3)];
};
var browserProblems = (section, services) => {
  if (!isRecord(section) || Object.keys(section).some((key) => !KEYS.includes(key))) {
    const message3 = "must be an object with playwright, app, viewports, mode, command and timeoutSeconds only";
    return [problem("browser", message3)];
  }
  return [
    ...versionProblems(section),
    ...appProblems(section, services),
    ...viewportProblems(section),
    ...modeProblems(section),
    ...commandProblems(section),
    ...timeoutProblems(section)
  ];
};

// src/sim/environment/manifest-noise.ts
var RULES = ["ignore", "any-id", "sort"];
var FIELD = /^[A-Za-z][A-Za-z0-9_]{0,30}$/;
var EXACT = /^[a-z0-9][a-z0-9-]{0,60}$/;
var KEYS2 = ["scenario", "capture", "field", "rule", "by"];
var MAX_RULES = 100;
var isShaped = (rule) => isRecord(rule) && Object.keys(rule).every((key) => KEYS2.includes(key));
var targetOf = (rule) => `${rule["scenario"]}/${rule["capture"]}/${rule["field"]}`;
var nameProblems = (rule, at4) => ["scenario", "capture"].flatMap((key) => {
  const value2 = rule[key];
  if (typeof value2 === "string" && EXACT.test(value2)) return [];
  const message3 = `must name one ${key} exactly: no wildcard, no list, no empty value`;
  return [problem(`${at4}.${key}`, message3)];
});
var fieldProblems = (rule, at4) => {
  const field2 = rule["field"];
  if (typeof field2 === "string" && FIELD.test(field2)) return [];
  const message3 = "must name one field exactly: no wildcard, no path, no empty value, and never the whole capture";
  return [problem(`${at4}.field`, message3)];
};
var sortProblems = (rule, at4) => {
  const by = rule["by"];
  const isSortField = rule["rule"] === "sort" && typeof by === "string" && FIELD.test(by);
  if (by === void 0 || isSortField) return [];
  return [problem(`${at4}.by`, "is only for the sort rule and must be one field name")];
};
var ruleProblems = (rule, at4, first2) => [
  ...nameProblems(rule, at4),
  ...fieldProblems(rule, at4),
  ...first2 === -1 ? [] : [
    problem(
      at4,
      `names the same scenario, capture and field as noise.${first2}: one rule each, so the first does not silently win`
    )
  ],
  ...RULES.includes(rule["rule"]) ? [] : [problem(`${at4}.rule`, `must be one of ${RULES.join(", ")}`)],
  ...sortProblems(rule, at4)
];
var noiseProblems = (noise) => {
  if (!Array.isArray(noise) || noise.length > MAX_RULES) {
    return [problem("noise", `must be a list of at most ${MAX_RULES} rules`)];
  }
  const rules = noise;
  const targets = rules.map((rule) => isShaped(rule) ? targetOf(rule) : null);
  return rules.flatMap((rule, index) => {
    const at4 = `noise.${index}`;
    if (!isShaped(rule)) {
      return [problem(at4, "must be an object with scenario, capture, field and rule")];
    }
    const first2 = targets.indexOf(targetOf(rule));
    return ruleProblems(rule, at4, first2 < index ? first2 : -1);
  });
};

// src/sim/environment/manifest-parts.ts
import { isAbsolute as isAbsolute5 } from "node:path";
var HEALTH = ["healthcheck", "exit0"];
var ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;
var isPath2 = (value2) => typeof value2 === "string" && value2 !== "" && !isAbsolute5(value2) && !/^[A-Za-z]:/.test(value2) && !value2.split(/[\\/]/).includes("..");
var unless = (isFine, key, message3) => isFine ? [] : [problem(key, message3)];
var headProblems = (manifest) => {
  const { version, name: name2, compose, overlay, timeoutSeconds } = manifest;
  const paths2 = "must be a list of paths inside the project";
  return [
    ...unless(version === 1, "version", "must be 1"),
    ...unless(
      typeof name2 === "string" && NAME2.test(name2),
      "name",
      'must be a short name made of letters, digits, "-" and "_"'
    ),
    ...unless(
      compose === void 0 || Array.isArray(compose) && compose.every(isPath2),
      "compose",
      paths2
    ),
    ...unless(
      overlay === void 0 || isPath2(overlay),
      "overlay",
      "must be a path inside the project"
    ),
    ...unless(
      timeoutSeconds === void 0 || isWholeFrom(timeoutSeconds, 1, 1800),
      "timeoutSeconds",
      "must be a whole number of seconds from 1 to 1800"
    )
  ];
};
var serviceProblems = (name2, service) => {
  const at4 = `services.${name2}`;
  if (name2 === DOOR) {
    return [problem(at4, `"${DOOR}" is the proxy phaseproof adds; do not list it`)];
  }
  if (!NAME2.test(name2)) return [problem(at4, "is not a valid service name")];
  if (!isRecord(service) || service["health"] === void 0) {
    const message4 = `service "${name2}" has no health check: set it to "healthcheck" (its compose definition has one) or "exit0" (a job that runs once and finishes)`;
    return [problem(`${at4}.health`, message4)];
  }
  if (HEALTH.includes(service["health"])) return [];
  const message3 = `service "${name2}" has health "${service["health"]}", which is not known: use "healthcheck" or "exit0"`;
  return [problem(`${at4}.health`, message3)];
};
var servicesProblems = (listed9) => {
  const services = isRecord(listed9) ? listed9 : {};
  const isEmpty = !isRecord(listed9) || Object.keys(services).length === 0;
  const message3 = "list every service of the simulation, each with how to tell it is healthy";
  return [
    ...unless(!isEmpty, "services", message3),
    ...Object.entries(services).flatMap(([name2, service]) => serviceProblems(name2, service))
  ];
};
var doorProblems = (door, services) => {
  if (!isRecord(door) || Object.keys(door).length === 0) {
    const message3 = "name at least one service and its port, so the host has a way in";
    return [problem("door", message3)];
  }
  const taken = /* @__PURE__ */ new Set();
  return Object.entries(door).flatMap(([name2, port]) => {
    const at4 = `door.${name2}`;
    const unknown = unless(name2 in services, at4, `service "${name2}" is not in services`);
    if (!isPort(port)) return [...unknown, problem(at4, "must be a port number from 1 to 65535")];
    const repeated = unless(
      !taken.has(port),
      at4,
      `port ${port} is already used by another door entry`
    );
    taken.add(port);
    return [...unknown, ...repeated];
  });
};
var mockShapeProblems = (api, mock, services) => {
  const at4 = `mocks.${api}`;
  if (!NAME2.test(api)) return [problem(at4, "is not a valid API name")];
  if (!isRecord(mock) || !(String(mock["service"]) in services)) {
    const message3 = `must name a service of the simulation that runs the mock for "${api}"`;
    return [problem(`${at4}.service`, message3)];
  }
  if (!isPort(mock["port"])) {
    return [problem(`${at4}.port`, "must be a port number from 1 to 65535")];
  }
  const spec = mock["spec"];
  return unless(
    spec === void 0 || isPath2(spec),
    `${at4}.spec`,
    "must be a path inside the project"
  );
};
var mockEnvProblems = (api, mock, services) => {
  const env = isRecord(mock) && isRecord(mock["env"]) ? mock["env"] : {};
  return Object.entries(env).filter(
    ([service, key]) => !(service in services && typeof key === "string" && ENV_KEY.test(key))
  ).map(
    ([service]) => problem(
      `mocks.${api}.env.${service}`,
      "must name a service of the simulation and an environment key"
    )
  );
};
var mocksProblems = (mocks, services) => {
  const isFine = mocks === void 0 || isRecord(mocks);
  const entries2 = Object.entries(isRecord(mocks) ? mocks : {});
  return [
    ...unless(isFine, "mocks", "must be an object with one entry per mocked API"),
    ...entries2.flatMap(([api, mock]) => [
      ...mockShapeProblems(api, mock, services),
      ...mockEnvProblems(api, mock, services)
    ])
  ];
};

// src/sim/environment/manifest.ts
var MAX_HIDDEN = 200;
var MAX_HIDDEN_LENGTH = 4e3;
var isHidden = (value2) => typeof value2 === "string" && value2.length <= MAX_HIDDEN_LENGTH;
var redactProblems = (redact2) => {
  if (redact2 === void 0) return [];
  if (Array.isArray(redact2) && redact2.length <= MAX_HIDDEN && redact2.every(isHidden)) return [];
  const message3 = `must be a list of at most ${MAX_HIDDEN} texts to keep out of the proof report`;
  return [problem("redact", message3)];
};
var checkManifest = (manifest) => {
  if (!isRecord(manifest)) return [problem("sim.json", "the file must hold one JSON object")];
  const services = isRecord(manifest["services"]) ? manifest["services"] : {};
  const { noise, browser: browser2 } = manifest;
  return [
    ...headProblems(manifest),
    ...servicesProblems(manifest["services"]),
    ...doorProblems(manifest["door"], services),
    ...mocksProblems(manifest["mocks"], services),
    ...noise === void 0 ? [] : noiseProblems(noise),
    ...redactProblems(manifest["redact"]),
    ...browser2 === void 0 ? [] : browserProblems(browser2, services)
  ];
};
var isManifest = (value2) => checkManifest(value2).length === 0;

// src/sim/environment/overlay-rules.ts
import { isDeepStrictEqual } from "node:util";

// src/sim/scenarios/property.ts
var isObject = (value2) => typeof value2 === "object" && value2 !== null;
var propertyOf = (value2, name2) => isObject(value2) ? value2[name2] : void 0;

// src/sim/environment/overlay-rules.ts
var MOUNTS = ["volumes", "tmpfs", "configs", "secrets"];
var targetOf2 = (mount) => String(propertyOf(mount, "target") ?? mount);
var byTarget = (list) => {
  const mounts = Array.isArray(list) ? list : [];
  return [...mounts].sort((a, b) => targetOf2(a).localeCompare(targetOf2(b)));
};
var buildProblems = (name2, was, now2) => {
  if (isDeepStrictEqual(was["build"], now2["build"])) return [];
  const message3 = "the overlay changes how this service is built";
  return [{ service: name2, key: "build", message: message3 }];
};
var mountProblems = (name2, was, now2) => {
  if (!was["build"]) return [];
  const message3 = "the overlay mounts something over a service that is built from the repo";
  return MOUNTS.filter((key) => !isDeepStrictEqual(byTarget(was[key]), byTarget(now2[key]))).map(
    (key) => ({ service: name2, key, message: message3 })
  );
};
var overlayProblems = (base2, merged3) => Object.entries(base2).flatMap(([name2, was]) => {
  const now2 = merged3[name2];
  if (!now2) return [];
  return [...buildProblems(name2, was, now2), ...mountProblems(name2, was, now2)];
});
var describeMount = (mount) => {
  if (mount === null) throw new TypeError("the compose model holds an empty mount");
  return `${propertyOf(mount, "source") ?? "volume"}:${propertyOf(mount, "target")}`;
};
var mountText = (service) => byTarget(service["volumes"]).map(describeMount).join(", ") || "none";
var environmentOf = (service) => {
  const environment = service?.["environment"];
  return isRecord(environment) ? environment : {};
};
var sourceText = ({ build: build2, image }) => {
  if (!build2) return `image ${image}`;
  return `built from ${typeof build2 === "string" ? build2 : propertyOf(build2, "context")}`;
};
var overrides = (was, now2) => {
  const keys = [.../* @__PURE__ */ new Set([...Object.keys(was), ...Object.keys(now2)])];
  const changed3 = keys.filter(
    (key) => key !== "environment" && !isDeepStrictEqual(was[key], now2[key])
  );
  const [before, after] = [environmentOf(was), environmentOf(now2)];
  const set = Object.keys(after).filter((key) => !isDeepStrictEqual(before[key], after[key]));
  return [...changed3, ...set.map((key) => `environment.${key}`)];
};
var summaryLine = (name2, was, now2) => {
  const what = sourceText(now2);
  if (!was) return `  ${name2}: new in the overlay, ${what}, mounts ${mountText(now2)}`;
  const sets = overrides(was, now2).join(", ") || "nothing";
  return `  ${name2}: ${what}, mounts ${mountText(now2)}, overrides ${sets}`;
};
var overlaySummary = (base2, merged3) => Object.entries(merged3).map(([name2, service]) => summaryLine(name2, base2[name2], service));
var overlayFile = (manifest) => manifest.overlay ?? OVERLAY;

// src/sim/environment/probe.ts
var PROBE_SCRIPT = `t() { n=$1; shift; "$@" >/dev/null 2>&1; r=$?; case $r in 0) echo "$n=open";; 126|127) echo "$n=broken";; *) echo "$n=blocked";; esac; }
t https curl -sS --max-time 5 https://example.com
t dns timeout 5 nslookup example.com
t host curl -sS --max-time 5 "http://host.docker.internal:$1/"
t door sh -c "curl -s --max-time 5 --proxy http://${DOOR}:$2 http://example.com/ | grep -q 'Example Domain' || curl -s -o /dev/null --max-time 5 --proxy http://${DOOR}:$2 https://example.com"
t control curl -s -o /dev/null --max-time 5 "http://${DOOR}:$2/"`;
var WHAT = {
  https: "an HTTPS request to the internet",
  dns: "a DNS lookup of an outside name",
  host: "a request to the host machine's own address",
  door: "a request to the outside by way of the door"
};
var readProbe = (output2) => Object.fromEntries(
  output2.split("\n").flatMap((line) => {
    const match = /^(https|dns|host|door|control)=(open|blocked|broken)$/.exec(line.trim());
    return match ? [[match[1] ?? "", match[2] ?? ""]] : [];
  })
);
var probeProblems = ({ results, error }) => {
  const through = Object.entries(WHAT).filter(([check2]) => results[check2] === "open").map(([, what]) => `${what} got through`);
  const unknown = Object.keys(WHAT).filter(
    (check2) => results[check2] !== "blocked" && results[check2] !== "open"
  );
  if (unknown.length === 0 && results["control"] === "open") return through;
  const why = unknown.length ? `no clear answer for ${unknown.join(", ")}` : "it could not reach the door";
  const detail = error ? `: ${error}` : "";
  return [...through, `the probe could not run its checks (${why}${detail}), so it proves nothing`];
};

// src/sim/environment/seal-fields.ts
var fieldsOf = (value2) => isRecord(value2) ? value2 : {};
var at = (value2, ...path) => path.reduce((found2, name2) => fieldsOf(found2)[name2], value2);
var listOf2 = (value2) => {
  if (Array.isArray(value2)) return value2;
  return value2 === null || value2 === void 0 ? [] : [value2];
};
var isNone = (value2) => {
  if (value2 === null || value2 === void 0) return true;
  if (Array.isArray(value2)) return value2.length === 0;
  if (typeof value2 === "object") return Object.keys(value2).length === 0;
  return value2 === "" || value2 === false || value2 === 0;
};
var isSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);
var entriesOf2 = (value2) => Object.entries(value2 ?? {});
var isIterable = (value2) => typeof value2 === "string" || typeof value2 === "object" && value2 !== null && Symbol.iterator in value2;
var itemsOf = (value2) => {
  const list = value2 ?? [];
  if (isIterable(list)) return [...list];
  throw new TypeError("docker inspect holds a field that is not a list");
};
var lengthOf = (value2) => typeof value2 === "string" || Array.isArray(value2) ? value2.length : Number(at(value2, "length") ?? 0);
var portsOf = (bindings) => entriesOf2(bindings).map(([port]) => port.split("/")[0] ?? port);
var namesOf = (list) => listOf2(list).join(", ");

// src/sim/environment/seal-door.ts
var SECOND_NS = 1e9;
var wrong = (field2, got) => `is the door, but ${field2} is not what phaseproof wrote${got ? ` (${got})` : ""}`;
var isPinned = (digest) => {
  if (typeof digest === "string") return digest.endsWith(`@${DOOR_DIGEST}`);
  throw new TypeError("docker inspect names an image digest that is not text");
};
var isFromPinned = (image) => {
  const digests = at(image, "RepoDigests");
  return Array.isArray(digests) && digests.some(isPinned);
};
var imageReasons = ({ container, door, image }) => {
  const named5 = at(container, "Config", "Image");
  const content = "the image behind it was not pulled from the pinned digest, so it may be built locally or be another image under the same name";
  return [
    ...named5 === door.image ? [] : [wrong("Image", named5)],
    ...isFromPinned(image) ? [] : [wrong("image content", content)]
  ];
};
var isOurHealth = (health, { health: ours }) => isSame(at(health, "Test"), ours.test) && at(health, "Interval") === 3 * SECOND_NS && at(health, "Timeout") === 3 * SECOND_NS && at(health, "Retries") === ours.retries && isNone(at(health, "StartPeriod"));
var environmentOf2 = (container, door, image) => {
  const given = [...itemsOf(at(container, "Config", "Env"))].sort();
  const expected3 = [...itemsOf(at(image, "Config", "Env")), `DOOR_CONF=${door.conf}`].sort();
  return isSame(given, expected3);
};
var startReasons = ({ container, door, image }) => {
  const config = fieldsOf(at(container, "Config"));
  const health = config["Healthcheck"];
  return [
    ...isSame(config["Entrypoint"], door.entrypoint) ? [] : [wrong("Entrypoint", null)],
    ...isNone(config["Cmd"]) ? [] : [wrong("Cmd", null)],
    ...environmentOf2(container, door, image) ? [] : [wrong("Env", null)],
    ...isNone(health) || isOurHealth(health, door) ? [] : [wrong("Healthcheck", JSON.stringify(at(health, "Test")))]
  ];
};
var identityReasons = ({ container, image }) => ["User", "WorkingDir"].filter(
  (field2) => (at(container, "Config", field2) ?? "") !== (at(image, "Config", field2) ?? "")
).map((field2) => wrong(field2, null));
var isLoopbackFree = (bindings) => {
  if (!Array.isArray(bindings)) return false;
  const first2 = bindings[0];
  return bindings.length === 1 && at(first2, "HostIp") === "127.0.0.1" && ["", "0"].some((free) => free === at(first2, "HostPort"));
};
var portReasons = ({ door }, host) => {
  const listed9 = [...portsOf(host["PortBindings"])].sort();
  const wanted = door.ports.map(String).sort();
  const published = isSame(listed9, wanted) ? [] : [
    `publishes ${listed9.join(", ") || "nothing"}, but sim.json lists ${door.ports.join(", ")} (field PortBindings)`
  ];
  const open2 = entriesOf2(host["PortBindings"]).filter(([, list]) => !isLoopbackFree(list)).map(
    () => "publishes a port on an address or host port other than a free one on 127.0.0.1 (field PortBindings)"
  );
  return [...published, ...open2];
};
var doorReasons = (box, host) => [
  ...imageReasons(box),
  ...startReasons(box),
  ...identityReasons(box),
  ...isNone(host["CapDrop"]) ? [] : [wrong("CapDrop", null)],
  ...isSame(box.networks, box.wantedNetworks) ? [] : [
    `is attached to ${box.networks.join(", ")}, not to the sealed and front networks alone (field Networks)`
  ],
  ...portReasons(box, host)
];

// src/sim/environment/seal-host.ts
var NAMESPACES = [
  ["PidMode", [""]],
  ["IpcMode", ["", "private", "shareable"]],
  ["UTSMode", [""]],
  ["UsernsMode", [""]],
  ["CgroupnsMode", ["", "private"]]
];
var CHECKED = /* @__PURE__ */ new Set([
  ...["Binds", "Mounts", "NetworkMode", "PortBindings", "PublishAllPorts", "Privileged"],
  ...["CapAdd", "CapDrop", "SecurityOpt", "Devices", "DeviceRequests", "PidMode", "IpcMode"],
  ...["UTSMode", "UsernsMode", "CgroupnsMode", "MaskedPaths", "ReadonlyPaths"]
]);
var NO_REACH = /* @__PURE__ */ new Set([
  // bookkeeping
  ...["ContainerIDFile", "LogConfig", "RestartPolicy", "AutoRemove", "VolumeDriver"],
  ...["ConsoleSize", "Annotations", "ShmSize"],
  // how it runs
  ...["Runtime", "Init", "OomKillDisable", "OomScoreAdj", "Isolation"],
  // limits
  ...["CpuShares", "Memory", "NanoCpus", "CgroupParent", "BlkioWeight", "BlkioWeightDevice"],
  ...["BlkioDeviceReadBps", "BlkioDeviceWriteBps", "BlkioDeviceReadIOps"],
  ...["BlkioDeviceWriteIOps", "CpuPeriod", "CpuQuota", "CpuRealtimePeriod"],
  ...["CpuRealtimeRuntime", "CpusetCpus", "CpusetMems", "MemoryReservation", "MemorySwap"],
  ...["MemorySwappiness", "KernelMemory", "KernelMemoryTCP", "PidsLimit", "Ulimits", "CpuCount"],
  ...["CpuPercent", "IOMaximumIOps", "IOMaximumBandwidth"],
  // inside its own network namespace, which has no route out
  ...["Sysctls", "ExtraHosts", "Dns", "DnsOptions", "DnsSearch", "Links"],
  // narrower or in-memory
  ...["ReadonlyRootfs", "Tmpfs", "GroupAdd", "StorageOpt"]
]);
var MASKED = [
  ...["/proc/acpi", "/proc/kcore", "/proc/keys", "/proc/latency_stats", "/proc/sched_debug"],
  ...["/proc/scsi", "/proc/timer_list", "/proc/timer_stats", "/sys/firmware"]
];
var READONLY = ["/proc/bus", "/proc/fs", "/proc/irq", "/proc/sys", "/proc/sysrq-trigger"];
var missing2 = (list, wanted) => wanted.filter((path) => !(Array.isArray(list) && list.includes(path)));
var unknownFields2 = (host) => Object.entries(host).filter(([key, value2]) => !CHECKED.has(key) && !NO_REACH.has(key) && !isNone(value2)).map(([key, value2]) => {
  const shown5 = String(JSON.stringify(value2)).slice(0, 80);
  return `sets HostConfig.${key}, which phaseproof does not allow (${shown5})`;
});
var reachReasons = (host) => {
  const unmasked = [
    ...missing2(host["MaskedPaths"], MASKED),
    ...missing2(host["ReadonlyPaths"], READONLY)
  ];
  return [
    ...isNone(host["Privileged"]) ? [] : ["runs privileged (field Privileged)"],
    ...unmasked.length ? [
      `leaves ${unmasked.join(", ")} open, which Docker hides or makes read-only by default (fields MaskedPaths and ReadonlyPaths)`
    ] : [],
    ...isNone(host["PublishAllPorts"]) ? [] : ["publishes every port it exposes (field PublishAllPorts)"],
    ...isNone(host["CapAdd"]) ? [] : [`adds capabilities ${namesOf(host["CapAdd"])} (field CapAdd)`],
    ...isNone(host["Devices"]) && isNone(host["DeviceRequests"]) ? [] : ["is given host devices (field Devices or DeviceRequests)"]
  ];
};
var isNoNewPrivileges = (option) => /^no-new-privileges(:true)?$/.test(String(option));
var securityReasons = (host) => {
  const options = host["SecurityOpt"];
  if (isNone(options) || Array.isArray(options) && options.every(isNoNewPrivileges)) return [];
  return [`changes its security options to ${namesOf(options)} (field SecurityOpt)`];
};
var namespaceReasons = (host) => NAMESPACES.flatMap(([field2, allowed2]) => {
  const value2 = at(host, field2);
  const isAllowed3 = allowed2.some((mode) => mode === value2);
  if (value2 === null || value2 === void 0 || isAllowed3) return [];
  return [`shares a namespace with the host or another container (field ${field2} is "${value2}")`];
});
var hostReasons = (host) => [
  ...unknownFields2(host),
  ...reachReasons(host),
  ...securityReasons(host),
  ...namespaceReasons(host)
];

// src/sim/environment/seal-mounts.ts
var PROJECT_LABEL = "com.docker.compose.project";
var volumeReason = (name2, mounting) => {
  const volume = mounting.volumes[String(name2)];
  if (mounting.isDoor) return `mounts the volume ${name2}, which the door never has (field Mounts)`;
  if (!volume) return `mounts the volume ${name2}, which could not be inspected (field Mounts)`;
  const driver = at(volume, "Driver");
  const options = at(volume, "Options");
  if (driver !== "local" || !isNone(options)) {
    return `mounts the volume ${name2}, which is not a plain local volume (driver ${driver}, options ${JSON.stringify(options)}) (field Mounts)`;
  }
  const isOwn = at(volume, "Labels", PROJECT_LABEL) === mounting.project;
  if (isOwn || /^[0-9a-f]{64}$/.test(String(name2))) return null;
  return `mounts the volume ${name2}, which is not this project's (field Mounts)`;
};
var mountReason = (mount, mounting) => {
  const type = at(mount, "Type");
  if (type === "tmpfs") return null;
  if (type === "volume") return volumeReason(at(mount, "Name"), mounting);
  if (type !== "bind") return `has a mount of type ${type} (field Mounts)`;
  const source = at(mount, "Source");
  if (!mounting.isDoor && mounting.isCleanBind(source)) return null;
  return `bind-mounts ${source}, which is not inside sim/ without a link on the way (field Mounts)`;
};
var mountReasons = (container, binds, mounting) => {
  const mounts = itemsOf(at(container, "Mounts"));
  const reasons = mounts.flatMap((mount) => mountReason(mount, mounting) ?? []);
  const bound = mounts.filter((mount) => at(mount, "Type") === "bind").length;
  if (!(lengthOf(binds) > bound)) return reasons;
  return [...reasons, "has binds that are not in its mount list (field Binds)"];
};

// src/sim/environment/seal.ts
var reasonText = ({ container, service, reason: reason2 }) => container ? `service ${service} (container ${container}) ${reason2}` : reason2;
var serviceOf = (container) => String(at(container, "Config", "Labels", "com.docker.compose.service") ?? "");
var attached = ({ containers, network }) => {
  const ids = new Set(containers.map((container) => at(container, "Id")));
  return entriesOf2(at(network, "Containers")).filter(([id]) => !ids.has(id)).map(([id, found2]) => String(at(found2, "Name") ?? id));
};
var networkReasons = (inspected) => {
  const { network, project } = inspected;
  const sealed = sealedNetwork(project);
  if (!network) return [`the network ${sealed} does not exist`];
  return [
    ...at(network, "Internal") === true ? [] : [`the network ${sealed} is not marked internal (field Internal), so it has a route out`],
    ...at(network, "Labels", PROJECT_LABEL) === project ? [] : [
      `the network ${sealed} was not created by this run: it does not carry the label of compose project ${project}`
    ],
    ...attached(inspected).map(
      (name2) => `container ${name2} is attached to ${sealed} but is not part of this simulation`
    )
  ];
};
var modeReasons = (host, project, isDoor) => {
  const sealed = sealedNetwork(project);
  const mode = host["NetworkMode"] ?? "";
  const allowed2 = isDoor ? [sealed, `${project}_front`] : [sealed];
  if (allowed2.some((name2) => name2 === mode)) return [];
  const wanted = isDoor ? "the sealed or front network" : "the sealed network";
  return [`has network mode "${mode}", not ${wanted} (field NetworkMode)`];
};
var serviceNetworkReasons = (networks, host, project) => {
  const open2 = portsOf(host["PortBindings"]);
  return [
    ...isSame(networks, [sealedNetwork(project)]) ? [] : [
      `is attached to ${networks.join(", ") || "no network"}, not to the sealed network alone (field Networks)`
    ],
    ...open2.length ? [`publishes port ${open2.join(", ")} to the host (field PortBindings)`] : []
  ];
};
var judgeContainer = (container, inspected) => {
  const { project, door } = inspected;
  const name2 = String(at(container, "Name") ?? "").replace(/^\//, "");
  const labelled = at(container, "Config", "Labels", "com.docker.compose.service");
  const service = String(labelled ?? name2);
  const settings = entriesOf2(at(container, "NetworkSettings", "Networks"));
  const networks = settings.map(([network]) => network).sort();
  const host = Object.fromEntries(entriesOf2(at(container, "HostConfig")));
  const isDoor = (labelled ?? name2) === DOOR;
  const mounting = { ...inspected, isDoor };
  const image = inspected.images[String(at(container, "Image"))];
  const wantedNetworks = [`${project}_front`, sealedNetwork(project)].sort();
  const reasons = [
    ...hostReasons(host),
    ...modeReasons(host, project, isDoor),
    ...mountReasons(container, host["Binds"], mounting),
    ...isDoor ? doorReasons({ container, door, image, networks, wantedNetworks }, host) : serviceNetworkReasons(networks, host, project)
  ];
  return {
    row: { name: name2, service, networks },
    reasons: reasons.map((reason2) => ({ container: name2, service, reason: reason2 }))
  };
};
var judgeSeal = (inspected) => {
  const judged3 = inspected.containers.map((container) => judgeContainer(container, inspected));
  const nothing2 = inspected.containers.length ? [] : ["no container was created, so there is nothing to inspect"];
  const reasons = [
    ...[...networkReasons(inspected), ...nothing2].map((reason2) => ({
      container: null,
      service: null,
      reason: reason2
    })),
    ...judged3.flatMap((each) => each.reasons)
  ];
  return { sealed: reasons.length === 0, reasons, containers: judged3.map((each) => each.row) };
};

// src/sim/environment/refusal.ts
var SimRefusal = class extends Error {
};
var WARNING = "with the network on, these containers can reach anything this machine can";
var refuse2 = (message3) => {
  throw new SimRefusal(message3);
};
var ProofRefusal = class extends Error {
};

// src/sim/scenarios/journal.ts
var journalList = (text) => {
  const journal = parseJson(text);
  if (journal === null) throw new TypeError("the journal is not an object");
  return propertyOf(journal, "requests") ?? [];
};
var journalRequests = (text) => {
  const requests = journalList(text);
  if (!Array.isArray(requests)) throw new TypeError("the journal lists no requests");
  return requests;
};
var seenOf = (entry2) => {
  if (entry2 === null) throw new TypeError("the journal holds an empty request");
  const request2 = propertyOf(entry2, "request");
  const status3 = propertyOf(propertyOf(entry2, "response"), "status") ?? propertyOf(propertyOf(entry2, "responseDefinition"), "status") ?? null;
  return {
    method: propertyOf(request2, "method") ?? "?",
    url: propertyOf(request2, "url") ?? "?",
    status: status3
  };
};
var parseJournal = (text) => journalRequests(text).map(seenOf);

// src/sim/environment/init-args.ts
var InitRefusal = class extends Error {
};
var refuseInit = (message3) => {
  throw new InitRefusal(message3);
};
var USAGE = "usage: phaseproof sim init [--mock <api>=<openapi file>@<service>.<ENV_KEY>]...";
var MOCK = /^([A-Za-z0-9_-]+)=([^@]+?)(?:@(.+)\.([A-Za-z_]\w*))?$/;
var mockOf = (flag, value2) => {
  const match = flag === "--mock" ? MOCK.exec(value2 ?? "") : null;
  if (!match) return refuseInit(USAGE);
  const [, api = "", spec = "", service, envKey] = match;
  return { api, spec, service, envKey };
};
var parseMocks = (args) => Array.from(
  { length: Math.ceil(args.length / 2) },
  (_, index) => mockOf(args[index * 2], args[index * 2 + 1])
);

// src/sim/environment/init-text.ts
var dollars = (text) => text.replaceAll("$", "$$$$");
var keyOf = (name2) => /^[\w.-]+$/.test(name2) ? name2 : JSON.stringify(name2);
var yamlOf = (value2, depth = 0) => {
  const pad = "  ".repeat(depth);
  return Object.entries(value2).map(([name2, held2]) => {
    if (isRecord(held2)) return `${pad}${keyOf(name2)}:
${yamlOf(held2, depth + 1)}`;
    const text = JSON.stringify(
      held2,
      (_, part2) => typeof part2 === "string" ? dollars(part2) : part2
    );
    return `${pad}${keyOf(name2)}: ${text}
`;
  }).join("");
};
var entriesText = (value2) => Object.entries(value2).map(([name2, held2]) => `${JSON.stringify(name2)}: ${JSON.stringify(held2)}`).join(",\n    ");
var prettyManifest = (manifest) => {
  const lines3 = Object.entries(manifest).map(([name2, held2]) => {
    const text = isRecord(held2) ? `{
    ${entriesText(held2)}
  }` : JSON.stringify(held2);
    return `  ${JSON.stringify(name2)}: ${text}`;
  });
  return `{
${lines3.join(",\n")}
}
`;
};

// src/sim/environment/online.ts
var urlOf = (text) => URL.canParse(text) ? new URL(text) : null;
var addressOf = (api, key, env) => {
  if (!key) {
    throw new SimRefusal(
      `sim.json says the app reads the ${api} address from no variable (mocks.${api}.env), so there is no real address to call`
    );
  }
  return plainAddress(key, setAddress(api, key, env));
};
var setAddress = (api, key, env) => {
  const url = urlOf(String(propertyOf(env, key) ?? ""));
  if (url) return url;
  throw new SimRefusal(
    `${key} is not set to an address in your environment. Set it to the real or sandbox address of ${api} (for example ${key}=https://sandbox.example.com), then run this again`
  );
};
var plainAddress = (key, url) => {
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new SimRefusal(`${key} must be an http or https address`);
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new SimRefusal(
      `${key} must be the address only: no user name, password, query or fragment. A key belongs in the header the app sets from its own environment, and phaseproof records every address it prints`
    );
  }
  return `${url.origin}${url.pathname.replace(/\/$/, "")}`;
};
var addressesFrom = (manifest, env) => {
  const found2 = Object.entries(manifest.mocks ?? {}).map(([api, mock]) => {
    const [key] = Object.values(mock.env ?? {});
    return [api, addressOf(api, key === void 0 ? void 0 : String(key), env)];
  });
  if (!found2.length) {
    throw new SimRefusal("sim.json lists no mocked API, so there is nothing to run online");
  }
  return Object.fromEntries(found2);
};
var openNetwork = (network) => {
  if (!isRecord(network)) return network;
  return Object.fromEntries(Object.entries(network).filter(([key]) => key !== "internal"));
};
var passThrough = (mock, address) => {
  if (!isRecord(mock)) return mock;
  const kept2 = Object.entries(mock).filter(([key]) => key !== "volumes");
  return { ...Object.fromEntries(kept2), command: ["--proxy-all", address] };
};
var mapped = (value2, change2) => {
  if (!isRecord(value2)) return value2;
  return Object.fromEntries(
    Object.entries(value2).map(([name2, held2]) => [name2, change2(name2, held2)])
  );
};
var onlineModel = (model, addresses, manifest) => {
  const real = new Map(
    Object.entries(addresses).map(([api, address]) => [manifest.mocks?.[api]?.service, address])
  );
  const networks = mapped(model["networks"], (_, network) => openNetwork(network));
  const services = mapped(model["services"], (name2, service) => {
    const address = real.get(name2);
    return address === void 0 ? service : passThrough(service, address);
  });
  return {
    ...model,
    ...networks === void 0 ? {} : { networks },
    ...services === void 0 ? {} : { services }
  };
};

// src/sim/scenarios/redact.ts
var SECRET_KEY = /(?:secret|token|password|passwd|authorization|api[-_]?key|credential|signature|cookie|session)/i;
var SECRET_VALUE = /^(?:(?:Bearer|Basic)\s+\S+|(?:sk|pk|rk|ghp|gho|xox[abps])[-_][\w-]{8,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)$/;
var REDACTED = "<redacted>";
var MAX_DEPTH = 64;
var entryOf = (name2, value2, place) => {
  if (SECRET_KEY.test(name2) || place.named.has(name2.toLowerCase())) return [name2, REDACTED];
  if (place.isHeaders) return [name2, name2.toLowerCase() === "content-type" ? value2 : REDACTED];
  const below2 = { ...place, isHeaders: /^headers$/i.test(name2), depth: place.depth + 1 };
  return [name2, walk2(value2, below2)];
};
var walk2 = (value2, place) => {
  if (typeof value2 === "string") return SECRET_VALUE.test(value2.trim()) ? REDACTED : value2;
  if (value2 === null || typeof value2 !== "object") return value2;
  if (place.depth > MAX_DEPTH) return "<too deep>";
  if (Array.isArray(value2)) {
    const below2 = { ...place, depth: place.depth + 1 };
    return value2.map((item) => walk2(item, below2));
  }
  return Object.fromEntries(
    Object.entries(value2).map(([name2, held2]) => entryOf(name2, held2, place))
  );
};
var redact = (value2, names2 = []) => {
  const named5 = new Set(names2.map((name2) => name2.toLowerCase()));
  return walk2(value2, { named: named5, isHeaders: false, depth: 0 });
};

// src/sim/scenarios/spec-value.ts
var SpecError = class extends Error {
};
var quoted2 = (text) => {
  if (text.length < 2 || !text.endsWith(text.charAt(0))) {
    throw new SpecError(`a quote that is never closed: ${text}`);
  }
  if (text.startsWith('"')) return parseJson(text.replace(/\\(?!["\\/bfnrtu])/g, "\\\\"));
  return text.slice(1, -1).replaceAll("''", "'");
};
var WORDS3 = /* @__PURE__ */ new Map([
  ["true", true],
  ["false", false],
  ["null", null],
  ["~", null],
  ["", null]
]);
var scalar = (raw) => {
  const text = raw.trim();
  if (/^["']/.test(text)) return quoted2(text);
  if (/^[|>&*!%@`]/.test(text)) {
    throw new SpecError("block text, anchors and tags are not read; give the spec as JSON");
  }
  if (WORDS3.has(text)) return WORDS3.get(text);
  return /^-?\d+(?:\.\d+)?$/.test(text) ? Number(text) : text;
};

// src/sim/scenarios/spec-flow.ts
var PIECE = /[[\]{},:"'\\]| +|[^[\]{},:"'\\ ]+/g;
var END_OF_VALUE = [",", "]", "}"];
var END = "";
var waiting = (on) => ({ at: "waiting", on });
var isBlank = (piece) => piece.startsWith(" ");
var expected = (flow) => waiting(flow.open.at(-1)?.kind === "list" ? "item" : "entry");
var deliver = (flow, value2) => {
  const around2 = flow.open.at(-1);
  if (!around2) {
    flow.top.push(value2);
    return { at: "done" };
  }
  if (around2.kind === "list") around2.out.push(value2);
  else setField(around2.out, around2.keys.pop() ?? "", value2);
  return { at: "next" };
};
var open = (flow, bracket) => {
  const isList = bracket === "[";
  flow.open.push(isList ? { kind: "list", out: [] } : { kind: "map", out: {}, keys: [] });
  return waiting(isList ? "item" : "entry");
};
var close = (flow) => deliver(flow, flow.open.pop()?.out);
var neverClosed = (flow) => {
  const bracket = flow.open.at(-1)?.kind === "list" ? "[" : "{";
  throw new SpecError(`a ${bracket} that is never closed`);
};
var addKey = (flow, word2) => {
  const around2 = flow.open.at(-1);
  if (around2?.kind === "map") around2.keys.push(String(scalar(word2)));
  return waiting("value");
};
var keyThenColon = (flow, word2) => {
  addKey(flow, word2);
  return waiting("colon");
};
var startValue = (flow, piece) => {
  if (isBlank(piece)) return waiting("value");
  if (piece === "[" || piece === "{") return open(flow, piece);
  if (piece === '"' || piece === "'") {
    return { at: "quoted", role: "value", parts: [piece], isEscaped: false };
  }
  if (piece === END || END_OF_VALUE.includes(piece)) {
    return step2(flow, deliver(flow, scalar("")), piece);
  }
  return { at: "plain", role: "value", parts: [piece] };
};
var startItem = (flow, piece) => {
  if (isBlank(piece)) return waiting("item");
  if (piece === "]") return close(flow);
  if (piece === END) return neverClosed(flow);
  if (piece === "}") throw new SpecError("unexpected text after a value: }");
  return startValue(flow, piece);
};
var startEntry = (flow, piece) => {
  if (isBlank(piece)) return waiting("entry");
  if (piece === "}") return close(flow);
  if (piece === END) return neverClosed(flow);
  if (piece === '"' || piece === "'") {
    return { at: "quoted", role: "key", parts: [piece], isEscaped: false };
  }
  if (piece === ":") return addKey(flow, "");
  return { at: "plain", role: "key", parts: [piece] };
};
var passColon = (flow, piece) => {
  if (piece === END) return startValue(flow, piece);
  return piece.length > 1 ? startValue(flow, piece.slice(1)) : waiting("value");
};
var inPlain = (flow, state, piece) => {
  const isKey = state.role === "key";
  const isOver5 = piece === END || (isKey ? piece === ":" : END_OF_VALUE.includes(piece));
  if (!isOver5) {
    state.parts.push(piece);
    return state;
  }
  const word2 = state.parts.join("");
  if (!isKey) return step2(flow, deliver(flow, scalar(word2)), piece);
  const after = addKey(flow, word2);
  return piece === END ? step2(flow, after, piece) : after;
};
var inQuotes = (flow, state, piece) => {
  const quote2 = state.parts[0];
  const isOver5 = piece === END || !state.isEscaped && piece === quote2;
  state.parts.push(piece);
  if (!isOver5) {
    const isEscaped = !state.isEscaped && quote2 === '"' && piece === "\\";
    return { ...state, isEscaped };
  }
  const word2 = state.parts.join("");
  const after = state.role === "key" ? keyThenColon(flow, word2) : deliver(flow, scalar(word2));
  return piece === END ? step2(flow, after, piece) : after;
};
var afterValue = (flow, piece) => {
  if (isBlank(piece)) return { at: "next" };
  return piece === "," ? expected(flow) : step2(flow, expected(flow), piece);
};
var starting = (flow, on, piece) => {
  switch (on) {
    case "item":
      return startItem(flow, piece);
    case "entry":
      return startEntry(flow, piece);
    case "value":
      return startValue(flow, piece);
    case "colon":
      return passColon(flow, piece);
  }
};
var step2 = (flow, state, piece) => {
  switch (state.at) {
    case "waiting":
      return starting(flow, state.on, piece);
    case "next":
      return afterValue(flow, piece);
    case "done":
      return state;
    case "plain":
      return inPlain(flow, state, piece);
    case "quoted":
      return inQuotes(flow, state, piece);
  }
};
var readFlow = (text) => {
  const pieces2 = text.match(PIECE) ?? [];
  const flow = { open: [], top: [] };
  const start4 = waiting("value");
  const end = pieces2.reduce((state, piece, index) => {
    if (state.at === "done" && !isBlank(piece)) {
      throw new SpecError(`unexpected text after a value: ${pieces2.slice(index).join("")}`);
    }
    return step2(flow, state, piece);
  }, start4);
  step2(flow, end, END);
  return flow.top[0];
};

// src/sim/scenarios/spec.ts
var inline = (text) => /^[[{]/.test(text) ? readFlow(text) : scalar(text);
var rowsOf = (text) => text.split("\n").map((line) => line.replace(/(^|\s)#.*$/, "")).filter((line) => line.trim() && line.trim() !== "---").map((line) => ({ indent: line.length - line.trimStart().length, text: line.trim() }));
var isItem = (row2) => row2.text.startsWith("- ");
var openFrame = (row2) => isItem(row2) ? { kind: "list", indent: row2.indent, out: [] } : { kind: "map", indent: row2.indent, out: {}, waiting: [] };
var accepts = (frame, row2) => row2.indent === frame.indent && frame.kind === "list" === isItem(row2);
var settleKey = (frames, row2) => {
  const frame = frames.at(-1);
  if (frame?.kind !== "map") return;
  const key = frame.waiting.pop();
  if (key === void 0) return;
  const isBelow3 = row2.indent > frame.indent || row2.indent === frame.indent && isItem(row2);
  if (!isBelow3) {
    setField(frame.out, key, null);
    return;
  }
  const child = openFrame(row2);
  setField(frame.out, key, child.out);
  frames.push(child);
};
var closeBlocks = (frames, row2) => {
  const at4 = frames.findLastIndex(
    (frame) => accepts(frame, row2) || frame.kind === "map" && row2.indent > frame.indent
  );
  const stays = frames[at4];
  if (stays && !accepts(stays, row2)) {
    throw new SpecError(`unexpected indentation at: ${row2.text}`);
  }
  frames.splice(at4 + 1);
};
var entryRow = (frame, row2) => {
  const match = /^("[^"]*"|'[^']*'|[^:]+?):(?:\s+(.*))?$/.exec(row2.text);
  if (!match) throw new SpecError(`cannot read this line: ${row2.text}`);
  const [, name2 = "", rest2] = match;
  const key = String(scalar(name2));
  if (rest2 !== void 0 && rest2 !== "") setField(frame.out, key, inline(rest2));
  else frame.waiting.push(key);
};
var itemRow = (frames, frame, row2) => {
  const rest2 = row2.text.slice(2);
  if (!/^[\w"'][^:]*:(\s|$)/.test(rest2) || /^[[{]/.test(rest2)) {
    frame.out.push(inline(rest2));
    return;
  }
  const inner = { indent: row2.indent + 2, text: rest2 };
  const child = openFrame(inner);
  frame.out.push(child.out);
  frames.push(child);
  if (child.kind === "map") entryRow(child, inner);
};
var readRow = (frames, row2) => {
  settleKey(frames, row2);
  closeBlocks(frames, row2);
  const frame = frames.at(-1);
  if (frame?.kind === "map") entryRow(frame, row2);
  if (frame?.kind === "list") itemRow(frames, frame, row2);
};
var settleLast = (frame) => {
  if (frame?.kind !== "map") return;
  const key = frame.waiting.pop();
  if (key !== void 0) setField(frame.out, key, null);
};
var readBlocks = (rows3) => {
  const [first2] = rows3;
  if (!first2) throw new SpecError("the spec is empty");
  const root2 = openFrame(first2);
  const frames = [root2];
  for (const row2 of rows3) {
    if (frames.length === 0) break;
    readRow(frames, row2);
  }
  settleLast(frames.at(-1));
  return root2.out;
};
var parseSpec = (text) => {
  const clean = text.replace(/\r\n/g, "\n");
  if (!/^\s*[{[]/.test(clean)) return readBlocks(rowsOf(clean));
  try {
    return parseJson(clean);
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new SpecError(`the spec is not valid JSON (${why})`, { cause: error });
  }
};

// src/sim/scenarios/stubs.ts
var METHODS = ["get", "post", "put", "patch", "delete", "head", "options"];
var slug = (path) => path.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
var pathPattern = (path) => path.split("/").map(
  (part2) => /^\{[^}]+\}$/.test(part2) ? "[^/]+" : part2.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
).join("/");
var stubOf = ({ method, path, status: status3, body, headers }) => {
  const response = {
    status: status3,
    headers: Object.fromEntries([
      ["Content-Type", "application/json"],
      ...Object.entries(headers ?? {})
    ]),
    ...body !== null && body !== void 0 ? { jsonBody: body } : {}
  };
  const url = path.includes("{") ? { urlPathPattern: pathPattern(path) } : { urlPath: path };
  return {
    file: `${method.toLowerCase()}-${slug(path)}.json`,
    mapping: { name: `${method} ${path}`, request: { method, ...url }, response }
  };
};
var exampleOf = (response) => {
  const json = propertyOf(propertyOf(response, "content"), "application/json");
  const examples = propertyOf(json, "examples");
  const first2 = examples ? Object.values(examples)[0] : null;
  return propertyOf(first2, "value") ?? propertyOf(json, "example") ?? propertyOf(propertyOf(json, "schema"), "example") ?? null;
};
var operationStub = (method, path, operation) => {
  const responses = propertyOf(operation, "responses") ?? {};
  const [ok4] = Object.keys(responses).filter((status3) => /^2\d\d$/.test(status3)).sort();
  const body = ok4 ? exampleOf(propertyOf(responses, ok4)) : null;
  return stubOf({ method, path, status: ok4 ? Number(ok4) : 200, body });
};
var stubsFromSpec = (spec) => Object.entries(propertyOf(spec, "paths") ?? {}).flatMap(
  ([path, item]) => METHODS.flatMap((method) => {
    const operation = propertyOf(item, method);
    return operation ? [operationStub(method.toUpperCase(), path, operation)] : [];
  })
);

// src/sim/scenarios/actions.ts
var SERVICE_ACTIONS = [
  ...["stop", "start", "pause", "resume", "disconnect", "connect"]
];
var MOCK_ACTIONS = ["slow", "error", "drop", "restore"];

// src/sim/scenarios/limits.ts
var SCENARIOS = "sim/scenarios";
var LIMITS = {
  steps: 40,
  cleanup: 10,
  within: 300,
  argv: 30,
  text: 2e3,
  says: 200,
  manual: 30,
  entries: 30,
  files: 50,
  bytes: 128 * 1024,
  timeout: 120
};
var BROWSER_TIMEOUT = 600;
var MAX_NESTING2 = 1e3;
var NAME3 = /^[a-z0-9][a-z0-9-]{0,60}$/;
var REF = /^[a-z][a-z0-9-]{0,40}(\.[A-Za-z0-9_-]+)*$/;
var PATH = /^[A-Za-z_][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+){0,7}$/;
var STEP_KINDS = {
  request: { need: ["method", "path"], may: ["door", "headers", "body", "expect"] },
  run: { need: ["service", "argv"], may: ["expect"] },
  send: { need: ["service", "topic", "message"], may: [] },
  receive: { need: ["service", "topic", "within"], may: ["match"] },
  called: { need: ["api", "method", "path", "count"], may: ["body", "status"] },
  fault: { need: ["action"], may: ["service", "api", "method", "path", "ms", "status", "json"] },
  realtime: { need: ["path", "send", "match", "within"], may: ["door"] },
  browser: { need: ["test"], may: ["viewport"] },
  wait: { need: ["within", "poll"], may: ["every"] }
};
var SCENARIO_KEYS = ["title", "why", "manual", "steps", "cleanup"];
var POLLABLE = ["request", "run", "called"];

// src/sim/scenarios/noise.ts
var listOf3 = (value2) => Array.isArray(value2) ? value2 : [];
var keptBy = (rule, scenarios) => {
  const found2 = scenarios.find((each) => each.name === rule.scenario)?.scenario;
  const steps = [...listOf3(found2?.["steps"]), ...listOf3(found2?.["cleanup"])];
  const step7 = steps.find((each) => {
    const capture = propertyOf(each, "capture");
    return propertyOf(capture, "name") === rule.capture && isRecord(each);
  });
  const pick2 = propertyOf(propertyOf(step7, "capture"), "pick");
  return step7 === void 0 ? null : new Object(pick2);
};
var keyOf2 = (rule) => `${rule.scenario}/${rule.capture}`;
var ruleLine = (rule, index, pick2) => {
  if (!pick2)
    return [`sim/sim.json: noise.${index}.capture: names a capture that no scenario makes`];
  if (Object.hasOwn(pick2, String(rule.field))) return [];
  return [`sim/sim.json: noise.${index}.field: is not one of the fields that capture keeps`];
};
var hiddenLines = (rules, scenarios) => {
  const ignored = rules.filter(
    (rule) => rule.rule === "ignore" && Object.hasOwn(keptBy(rule, scenarios) ?? {}, String(rule.field))
  );
  const byCapture = new Map(ignored.map((rule) => [keyOf2(rule), rule]));
  return [...byCapture].flatMap(([key, rule]) => {
    const fields3 = new Set(
      ignored.filter((other2) => keyOf2(other2) === key).map((other2) => other2.field)
    );
    const isAll = Object.keys(keptBy(rule, scenarios) ?? {}).every((field2) => fields3.has(field2));
    if (!isAll) return [];
    return [
      `sim/sim.json: noise: the rules for ${key} ignore every field it keeps, which hides the whole capture`
    ];
  });
};
var checkNoiseAgainst = (manifest, scenarios) => {
  const rules = manifest.noise ?? [];
  return [
    ...rules.flatMap((rule, index) => ruleLine(rule, index, keptBy(rule, scenarios))),
    ...hiddenLines(rules, scenarios)
  ];
};

// src/sim/scenarios/references.ts
var firstFrom = (places, from, span) => {
  const { low, high } = span;
  if (low >= high) return places[low] ?? -1;
  const middle = low + high >> 1;
  const rest2 = (places[middle] ?? 0) < from ? { low: middle + 1, high } : { low, high: middle };
  return firstFrom(places, from, rest2);
};
var spansIn = (text) => {
  const ends = [...text.matchAll(/\}(?=\})/g)].map((match) => match.index);
  return [...text.matchAll(/\{\{/g)].flatMap(({ index }) => {
    const end = firstFrom(ends, index + 2, { low: 0, high: ends.length });
    if (end < 0) return [];
    const token = text.slice(index + 2, end).trim();
    const isReference = token.length <= 100 && REF.test(token);
    return isReference ? [{ start: index, stop: end + 2, token }] : [];
  });
};
var referencesIn = (value2, depth = 0) => {
  if (typeof value2 === "string") return spansIn(value2).map((span) => span.token);
  if (!Array.isArray(value2) && !isRecord(value2)) return [];
  if (depth > MAX_NESTING2) throw new RangeError("the file is nested too deeply");
  const inner = Array.isArray(value2) ? value2 : Object.values(value2);
  return inner.flatMap((each) => referencesIn(each, depth + 1));
};
var captureOf = (token) => token.split(".")[0] ?? token;

// src/sim/scenarios/values.ts
var when = (isBroken, key, message3) => isBroken ? [[key, message3]] : [];
var at2 = (place, broken2) => broken2.map(([key, message3]) => ({ at: place, key, message: message3 }));
var isText = (value2, max = LIMITS.text) => typeof value2 === "string" && value2.trim() !== "" && value2.length <= max;
var isWhole = (value2, min, max) => typeof value2 === "number" && Number.isInteger(value2) && value2 >= min && value2 <= max;
var isShort = (value2, max) => isRecord(value2) && Object.keys(value2).length <= max;

// src/sim/scenarios/step-expect.ts
var isStatus = (value2) => isWhole(value2, 100, 599);
var isStatusList = (value2) => Array.isArray(value2) ? value2.length > 0 && value2.every(isStatus) : isStatus(value2);
var isContains = (value2) => isRecord(value2) && Object.keys(value2).join() === "contains" && isText(value2["contains"]);
var namesBadPath = (entries2) => entries2.some(([name2]) => !PATH.test(name2));
var namesBadHeader = (entries2) => entries2.some(([name2, value2]) => !/^[a-z][a-z0-9-]*$/.test(name2) || typeof value2 !== "string");
var listBroken = (key, value2) => {
  if (value2 === void 0) return [];
  const entries2 = isRecord(value2) ? Object.entries(value2) : [];
  if (!entries2.length || entries2.length > LIMITS.entries) {
    return [[`expect.${key}`, `must list 1 to ${LIMITS.entries} entries`]];
  }
  if (key === "json") {
    return when(
      namesBadPath(entries2),
      "expect.json",
      "names a field that is not a plain dotted path"
    );
  }
  return when(
    namesBadHeader(entries2),
    "expect.headers",
    "needs lower-case header names with text values"
  );
};
var expectBroken = (kind, expect) => {
  if (expect === void 0) return [];
  const known = kind === "run" ? ["exit", "output"] : ["status", "json", "headers"];
  if (!isRecord(expect) || Object.keys(expect).some((key) => !known.includes(key))) {
    return [["expect", `must be an object with only ${known.join(", ")}`]];
  }
  const { exit, status: status3, output: output2, json, headers } = expect;
  return [
    ...when(
      exit !== void 0 && !isWhole(exit, 0, 255),
      "expect.exit",
      "must be a whole number from 0 to 255"
    ),
    ...when(
      status3 !== void 0 && !isStatusList(status3),
      "expect.status",
      "must be a status code or a list of them"
    ),
    ...when(
      output2 !== void 0 && !isContains(output2),
      "expect.output",
      'must be {"contains": text}'
    ),
    ...listBroken("json", json),
    ...listBroken("headers", headers)
  ];
};

// src/sim/scenarios/step-fault.ts
var KEYS3 = ["service", "api", "method", "path", "ms", "status", "json"];
var MOCK_KEYS = {
  slow: ["api", "method", "path", "ms", "status", "json"],
  error: ["api", "method", "path", "status"],
  drop: ["api", "method", "path"],
  restore: ["api"]
};
var missingBroken = (step7, allowed2) => {
  const optional = ["method", "json", ...step7["action"] === "slow" ? ["status"] : []];
  return allowed2.filter((key) => !optional.includes(key) && step7[key] === void 0).map((key) => [key, "is missing"]);
};
var valueBroken = ({ action, ms, status: status3, json }) => [
  ...when(
    ms !== void 0 && !isWhole(ms, 1, 6e4),
    "ms",
    "must be a whole number of milliseconds from 1 to 60000"
  ),
  ...when(
    action === "error" && status3 !== void 0 && !isWhole(status3, 400, 599),
    "status",
    "must be an error status from 400 to 599"
  ),
  ...when(
    action === "slow" && status3 !== void 0 && !isWhole(status3, 100, 599),
    "status",
    "must be a status code"
  ),
  ...when(json !== void 0 && !isRecord(json), "json", "must be one JSON object")
];
var faultBroken = (step7) => {
  const action = typeof step7["action"] === "string" ? step7["action"] : "";
  const forService = SERVICE_ACTIONS.includes(action);
  if (!forService && !MOCK_ACTIONS.includes(action)) {
    return [["action", `must be one of ${[...SERVICE_ACTIONS, ...MOCK_ACTIONS].join(", ")}`]];
  }
  const allowed2 = forService ? ["service"] : MOCK_KEYS[action] ?? [];
  return [
    ...KEYS3.filter((key) => step7[key] !== void 0 && !allowed2.includes(key)).map(
      (key) => [key, `is not used by ${action}`]
    ),
    ...missingBroken(step7, allowed2),
    ...valueBroken(step7)
  ];
};

// src/sim/scenarios/step-values.ts
var METHODS2 = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"];
var TOPIC = /^[A-Za-z0-9._][A-Za-z0-9._-]{0,248}$/;
var isPath3 = (path) => isText(path, 500) && path.startsWith("/") && !path.startsWith("//") && ![...path].some((letter) => letter <= " " || letter === "#" || letter === "\\");
var isTopic = (topic) => typeof topic === "string" && TOPIC.test(topic) && topic !== "." && topic !== "..";
var timeoutBroken = ({ kind, timeout }) => {
  const most = kind === "browser" ? BROWSER_TIMEOUT : LIMITS.timeout;
  return when(
    timeout !== void 0 && !isWhole(timeout, 1, most),
    "timeout",
    `must be a whole number of seconds from 1 to ${most}`
  );
};
var bounds = ({ within: within3, every, count: count3 }) => [
  ...when(
    within3 !== void 0 && !isWhole(within3, 1, LIMITS.within),
    "within",
    `must be a whole number of seconds from 1 to ${LIMITS.within}`
  ),
  ...when(
    every !== void 0 && !isWhole(every, 1, 30),
    "every",
    "must be a whole number of seconds from 1 to 30"
  ),
  ...when(count3 !== void 0 && !isWhole(count3, 0, 1e4), "count", "must be a whole number")
];
var isListedService = ({ kind, service }, services) => {
  if (typeof service !== "string") return false;
  if (kind === "fault" && /^\{\{[^{}]{1,100}\}\}$/.test(service)) return true;
  return Object.hasOwn(services, service);
};
var names = (step7, listed9) => {
  const { door, api, service } = step7;
  return [
    ...when(
      door !== void 0 && !Object.hasOwn(listed9.door, String(door)),
      "door",
      "must be a service listed under door in sim.json"
    ),
    ...when(
      api !== void 0 && !Object.hasOwn(listed9.mocks, String(api)),
      "api",
      "must be an API listed under mocks in sim.json"
    ),
    ...when(
      service !== void 0 && !isListedService(step7, listed9.services),
      "service",
      "must be a service of this simulation, listed in sim.json: a step never runs on the host or in another project"
    )
  ];
};
var sharedBroken = (step7, listed9) => {
  const { method, path, topic } = step7;
  return [
    ...timeoutBroken(step7),
    ...when(
      method !== void 0 && !METHODS2.includes(method),
      "method",
      `must be one of ${METHODS2.join(", ")}`
    ),
    ...when(
      path !== void 0 && !isPath3(path),
      "path",
      'must start with one "/" and hold no spaces, "#" or backslashes'
    ),
    ...bounds(step7),
    ...when(
      topic !== void 0 && !isTopic(topic),
      "topic",
      'must be a plain Kafka topic name: letters, digits, ".", "_" and "-", 1 to 249 characters, not starting with "-"'
    ),
    ...names(step7, listed9)
  ];
};
var isHeaders = (headers) => isShort(headers, 20) && isRecord(headers) && Object.values(headers).every((value2) => typeof value2 === "string");
var headersBroken = ({ kind, headers }) => when(
  kind === "request" && headers !== void 0 && !isHeaders(headers),
  "headers",
  "must be an object of up to 20 text values"
);

// src/sim/scenarios/step-kinds.ts
var TEST_FILE2 = /^[a-z0-9][a-z0-9._-]{0,60}\.spec\.mjs$/;
var NO_SLEEP = "a fixed sleep is not allowed: use a wait step with a condition and a limit";
var isArgument2 = (argument) => typeof argument === "string" && argument.length <= LIMITS.text;
var argvBroken = (argv) => {
  const listed9 = Array.isArray(argv) ? argv : [];
  if (!listed9.length || listed9.length > LIMITS.argv || !listed9.every(isArgument2)) {
    return [["argv", `must be a list of 1 to ${LIMITS.argv} text arguments`]];
  }
  const [tool = ""] = listed9;
  if (tool.startsWith("-") || tool === "") {
    return [["argv", "must start with the name of a tool, not an option"]];
  }
  const sleeps = listed9.some((argument) => argument.split(/[^A-Za-z0-9_]+/).includes("sleep"));
  return when(sleeps, "argv", NO_SLEEP);
};
var isMessage = (value2) => typeof value2 === "string" ? value2.length <= LIMITS.text : isRecord(value2);
var realtimeBroken = ({ send: send3, match }) => [
  ...when(!isMessage(send3), "send", "must be text or one JSON object"),
  ...when(
    isRecord(match) && !Object.keys(match).length,
    "match",
    "must name at least one field of the message to wait for"
  )
];
var viewportBroken = (viewport, browser2) => {
  if (!browser2) {
    const needed2 = 'needs a "browser" section in sim.json: the Playwright version, the app address and the sizes';
    return [["kind", needed2]];
  }
  const sizes = (isRecord(browser2) ? browser2["viewports"] : void 0) ?? { desktop: 1 };
  return when(
    viewport !== void 0 && !Object.hasOwn(new Object(sizes), String(viewport)),
    "viewport",
    "must be one of the sizes listed under browser.viewports in sim.json"
  );
};
var browserBroken = ({ test, viewport }, { browser: browser2 }) => [
  ...when(
    !(typeof test === "string" && TEST_FILE2.test(test)),
    "test",
    "must be the name of one file in sim/browser/ ending in .spec.mjs, with no folder"
  ),
  ...viewportBroken(viewport, browser2)
];
var fieldsBroken = (step7) => ["match", "body"].flatMap((key) => {
  const value2 = step7[key];
  const isPaths = isRecord(value2) && isShort(value2, LIMITS.entries) && Object.keys(value2).every((name2) => PATH.test(name2));
  const isBad = step7["kind"] !== "request" && value2 !== void 0 && !isPaths;
  return when(isBad, key, "must be an object of dotted field paths");
});
var kindBroken = (step7, listed9) => {
  const { kind, message: message3 } = step7;
  return [
    ...headersBroken(step7),
    ...kind === "run" ? argvBroken(step7["argv"]) : [],
    ...kind === "realtime" ? realtimeBroken(step7) : [],
    ...kind === "browser" ? browserBroken(step7, listed9) : [],
    ...when(kind === "send" && !isMessage(message3), "message", "must be text or one JSON object"),
    ...fieldsBroken(step7)
  ];
};

// src/sim/scenarios/step.ts
var SLEEPS = ["sleep", "delay", "pause"];
var FIXED = ["seconds", "ms", "duration", "for", "sleep"];
var NO_SLEEP2 = "a fixed sleep is not allowed: use a wait step with a condition and a limit";
var KINDS3 = new Map(Object.entries(STEP_KINDS));
var wantedOf = ({ kind }, isPoll) => {
  if (SLEEPS.includes(kind)) return [["kind", NO_SLEEP2]];
  const wanted = typeof kind === "string" ? KINDS3.get(kind) : void 0;
  if (wanted && (!isPoll || POLLABLE.includes(kind))) return wanted;
  const kinds = isPoll ? POLLABLE : Object.keys(STEP_KINDS);
  return [["kind", `must be one of ${kinds.join(", ")}`]];
};
var keyBroken = (step7, { need, may }, isPoll) => {
  const extra = isPoll ? [] : ["says", "capture", "timeout"];
  const allowed2 = ["kind", ...need, ...may, ...extra];
  return [
    ...when(
      Object.keys(step7).some((key) => !allowed2.includes(key)),
      "keys",
      "a key that is not part of this kind of step"
    ),
    ...need.filter((key) => step7[key] === void 0).map((key) => [key, "is missing"]),
    ...when(
      !isPoll && !isText(step7["says"], LIMITS.says),
      "says",
      "needs one plain sentence a tester can read"
    )
  ];
};
var calledBroken = ({ kind, status: status3 }) => when(
  kind === "called" && status3 !== void 0 && !isWhole(status3, 100, 599),
  "status",
  "must be a status code"
);
var referenceBroken = (step7, isEarlier) => referencesIn(step7).filter((token) => !isEarlier(captureOf(token))).map(() => ["capture", "a {{reference}} names a capture that no earlier step makes"]);
var pollFound = (step7, context, label) => {
  const poll = step7["poll"];
  const isPollable = isRecord(poll) && POLLABLE.includes(poll["kind"]);
  const inner = isPollable ? stepFound(poll, context, { label: `${label} poll`, isPoll: true }) : at2(label, [["poll", `must be a ${POLLABLE.join(", ")} step to repeat until it holds`]]);
  const isAimless = isRecord(poll) && poll["expect"] === void 0 && poll["kind"] !== "called";
  return [
    ...inner,
    ...at2(label, when(isAimless, "poll", "needs an expect, the condition to wait for"))
  ];
};
var stepFound = (step7, context, place) => {
  const { label, isPoll } = place;
  if (!isRecord(step7)) return at2(label, [["step", "must be an object"]]);
  const wanted = wantedOf(step7, isPoll);
  if (!("need" in wanted)) return at2(label, wanted);
  const { kind } = step7;
  if (kind === "wait" && FIXED.some((key) => key in step7)) return at2(label, [["kind", NO_SLEEP2]]);
  return [
    ...at2(label, [
      ...keyBroken(step7, wanted, isPoll),
      ...sharedBroken(step7, context),
      ...kindBroken(step7, context),
      ...expectBroken(kind, step7["expect"]),
      ...calledBroken(step7),
      ...kind === "fault" ? faultBroken(step7) : []
    ]),
    ...kind === "wait" ? pollFound(step7, context, label) : [],
    ...at2(label, referenceBroken(step7, context.isEarlier))
  ];
};

// src/sim/scenarios/step-capture.ts
var OUT = /^[A-Za-z][A-Za-z0-9_]{0,30}$/;
var captureName = (step7) => {
  const capture = isRecord(step7) ? step7["capture"] : void 0;
  if (!isRecord(capture)) return null;
  const name2 = capture["name"];
  return isText(name2, 41) && NAME3.test(name2) ? name2 : null;
};
var isPick = ([out, spec]) => {
  const path = isRecord(spec) ? spec["path"] : spec;
  if (!OUT.test(out) || !PATH.test(String(path))) return false;
  if (!isRecord(spec)) return true;
  return Object.keys(spec).sort().join() === "format,path" && spec["format"] === "cents";
};
var pickBroken = (pick2) => {
  const entries2 = isRecord(pick2) ? Object.entries(pick2) : [];
  if (!entries2.length || entries2.length > LIMITS.entries) {
    return [
      [
        "capture.pick",
        `must name 1 to ${LIMITS.entries} fields to keep: capture what you compare, never the whole answer`
      ]
    ];
  }
  const message3 = 'each entry is a field name and a dotted path, or {"path", "format": "cents"}';
  return entries2.filter((entry2) => !isPick(entry2)).map(() => ["capture.pick", message3]);
};
var captureBroken = (step7, isEarlier) => {
  const capture = isRecord(step7) ? step7["capture"] : void 0;
  if (capture === void 0) return [];
  const name2 = captureName(step7);
  if (name2 === null || !isRecord(capture)) {
    return [["capture.name", "must be a short lower-case name"]];
  }
  return [
    ...when(isEarlier(name2), "capture.name", "is used by an earlier capture in this scenario"),
    ...pickBroken(capture["pick"])
  ];
};

// src/sim/scenarios/scenario.ts
var ScenarioError = class extends Error {
};
var isManual = (manual) => Array.isArray(manual) && manual.length > 0 && manual.length <= LIMITS.manual && manual.every((line) => isText(line, 300));
var headBroken = (scenario) => [
  ...when(
    Object.keys(scenario).some((key) => !SCENARIO_KEYS.includes(key)),
    "keys",
    "a key that is not part of a scenario"
  ),
  ...when(!isText(scenario["title"], 120), "title", "is missing"),
  ...when(
    !isText(scenario["why"], 400),
    "why",
    "is missing: one line on why this scenario matters"
  ),
  ...when(
    !isManual(scenario["manual"]),
    "manual",
    "is missing: the steps a person follows to check this by hand, in plain words"
  )
];
var listedSteps = (value2) => Array.isArray(value2) ? value2 : [];
var countBroken = (steps, cleanup) => [
  ...when(
    !steps.length || steps.length > LIMITS.steps,
    "steps",
    `needs 1 to ${LIMITS.steps} steps`
  ),
  ...when(
    !Array.isArray(cleanup) || cleanup.length > LIMITS.cleanup,
    "cleanup",
    `must be a list of at most ${LIMITS.cleanup} steps`
  )
];
var checkScenario = (scenario, listed9) => {
  if (!isRecord(scenario)) {
    return at2("file", [["scenario", "must hold one JSON object"]]);
  }
  const steps = listedSteps(scenario["steps"]);
  const cleanup = scenario["cleanup"] === void 0 ? [] : scenario["cleanup"];
  const all = [...steps, ...listedSteps(cleanup)];
  const names2 = all.map((step7, index) => [captureName(step7), index]);
  const madeAt = new Map([...names2].reverse());
  const found2 = all.flatMap((step7, index) => {
    const label = index < steps.length ? `step ${index + 1}` : `cleanup ${index - steps.length + 1}`;
    const isEarlier = (name2) => (madeAt.get(name2) ?? index) < index;
    const context = { ...listed9, isEarlier };
    return [
      ...stepFound(step7, context, { label, isPoll: false }),
      ...at2(label, captureBroken(step7, isEarlier))
    ];
  });
  const head = [...headBroken(scenario), ...countBroken(steps, cleanup)];
  return [...at2("file", head), ...found2];
};
var formatScenarioProblems = (file, problems) => problems.map(({ at: place, key, message: message3 }) => `${file}: ${place}: ${key}: ${message3}`).join("\n");

// src/sim/browser/evidence.ts
var KEEP_RUNS = 3;
var LARGE_VIDEO = 50 * 1024 * 1024;
var EVIDENCE_LIMITS = {
  entries: 3e3,
  depth: 8,
  file: 1024 * 1024 * 1024,
  index: 256 * 1024,
  shots: 200
};
var EvidenceError = class extends Error {
};
var SHOT = /^[a-z0-9][a-z0-9-]{0,40}$/;
var VERDICTS = ["written", "same", "changed", "new"];
var NOT_A_SHOT = "shots/index.json has an entry that is not {name, file, verdict, diff}";
var isShot = (shot) => {
  if (!isRecord(shot)) return false;
  const { name: name2, file, verdict, diff } = shot;
  if (typeof name2 !== "string" || !SHOT.test(name2) || file !== `${name2}.png`) return false;
  return VERDICTS.includes(verdict) && (diff === void 0 || diff === `${name2}.diff.png`);
};
var checkShots = (list) => {
  if (!Array.isArray(list) || list.length > EVIDENCE_LIMITS.shots) {
    throw new EvidenceError(
      `shots/index.json must be a list of at most ${EVIDENCE_LIMITS.shots} screenshots`
    );
  }
  const entries2 = list;
  const names2 = new Map(entries2.map((shot, index) => [isShot(shot) ? shot.name : null, index]));
  return entries2.map((shot, index) => {
    if (!isShot(shot)) throw new EvidenceError(NOT_A_SHOT);
    if (names2.get(shot.name) !== index) {
      throw new EvidenceError(
        `two screenshots are both called ${shot.name}: each needs its own name`
      );
    }
    return shot;
  });
};
var shotFiles = (shot, { scenario, step: step7 }) => {
  const { name: name2, file, verdict, diff } = shot;
  const compared3 = diff ? { diff: `${scenario}.${step7}.diff.${name2}.png` } : {};
  const extra = { verdict, ...compared3 };
  const screenshot = { kind: "screenshot", name: name2, from: `shots/${file}`, extra };
  if (!diff) return [screenshot];
  return [screenshot, { kind: "diff", name: name2, from: `shots/${diff}`, extra: {} }];
};
var recording = (path) => {
  const match = /^results\/(?:.*\/)?([^/]+)\/(video\.webm|trace\.zip)$/.exec(path);
  if (!match) return [];
  const [, test = "", file] = match;
  const name2 = test.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").slice(0, 80) || "test";
  return [{ kind: file === "video.webm" ? "video" : "trace", name: name2, from: path, extra: {} }];
};
var wantedFiles = (shots, paths2, where3) => [
  ...shots.flatMap((shot) => shotFiles(shot, where3)),
  ...paths2.flatMap(recording)
];
var keptName = ({ kind, name: name2, from }, { scenario, step: step7 }) => `${scenario}.${step7}.${kind}.${name2}${from.slice(from.lastIndexOf("."))}`;

// src/sim/scenarios/fault-types.ts
var FaultError = class extends Error {
  constructor(why, message3) {
    super(message3);
    Object.assign(this, { why });
  }
};
var UNDO = {
  stop: "start",
  pause: "resume",
  disconnect: "connect"
};
var startedBy = (action) => Object.keys(UNDO).find((start4) => UNDO[start4] === action);
var COMMANDS = {
  stop: "kill",
  start: "start",
  pause: "pause",
  resume: "unpause"
};
var dockerArgs = (action, id) => {
  const command3 = COMMANDS[action];
  if (!command3) throw new TypeError(`docker has no command for the action ${action}`);
  return [command3, id];
};
var reconnectReason = ({ service, project, networks }, aliases) => {
  const net = sealedNetwork(project);
  const names2 = Object.keys(networks);
  if (names2.length !== 1 || names2[0] !== net) {
    return `${service} is attached to ${names2.join(", ") || "no network"} after it was reconnected, not to the sealed network alone`;
  }
  if (Array.isArray(aliases) && aliases.includes(service)) return null;
  return `${service} no longer answers to its name on the sealed network after it was reconnected, so the other services would not find it`;
};

// src/sim/browser/mount.ts
var READ_ONLY = "the sim/browser mount must be read-only, a bind of the test files at /work/tests";
var mountProblem = (container) => {
  const held2 = at(container, "Mounts") ?? [];
  const mounts = Array.isArray(held2) ? held2 : [];
  if (mounts.length !== 1) {
    return `the browser container must have exactly one mount, the test files, and has ${mounts.length}`;
  }
  const [mount] = mounts;
  const isRight = at(mount, "Type") === "bind" && at(mount, "Destination") === "/work/tests" && at(mount, "RW") === false;
  return isRight ? null : READ_ONLY;
};

// src/sim/browser/spec.ts
var BrowserFail = class extends Error {
  constructor(why, message3) {
    super(message3);
    Object.assign(this, { why });
  }
};
var PINNED = {
  "1.65.2": {
    tag: "v1.65.2-noble",
    digest: "sha256:d25b33f3d4d72b7cdc149823ebe8ced8df5d9cd2ceb543cfc92e1bfac071d2e5",
    size: "about 1 GB to download and about 3.6 GB on disk"
  }
};
var BROWSER_DIR = "sim/browser";
var DEFAULT_SECONDS = 180;
var DEFAULT_VIEWPORTS = { desktop: { width: 1280, height: 720 } };
var IMAGES = new Map(Object.entries(PINNED));
var pinnedOf = (version) => {
  const pinned = IMAGES.get(version);
  if (!pinned) throw new TypeError(`no browser image is pinned for Playwright ${version}`);
  return pinned;
};
var isPinned2 = (version) => IMAGES.has(version);
var unknownVersion = (version) => `sim.json pins Playwright ${version}, and this phaseproof knows the image for ${Object.keys(PINNED).join(", ")} only`;
var imageRef = (version) => {
  const { tag, digest } = pinnedOf(version);
  return `mcr.microsoft.com/playwright:${tag}@${digest}`;
};
var notHere = (version) => `the browser image ${imageRef(version)} is not on this machine (${pinnedOf(version).size}). Pull it once with phaseproof sim pull-browser: that is a download of this size, and the owner decides`;
var browserSpec = (manifest) => {
  const section = manifest.browser;
  if (!section) return null;
  const viewports = section.viewports ?? DEFAULT_VIEWPORTS;
  return {
    version: section.playwright,
    mode: section.mode ?? "container",
    app: section.app,
    viewports,
    first: String(Object.keys(viewports)[0]),
    command: section.command,
    seconds: section.timeoutSeconds ?? DEFAULT_SECONDS
  };
};
var usesBrowser = (scenarios) => scenarios.some(
  ({ scenario }) => [...scenario.steps, ...scenario.cleanup ?? []].some((step7) => step7.kind === "browser")
);
var lastChars = (hide, text, max) => text.length > max ? (hide?.(text) ?? text).slice(-max) : text;

// src/sim/scenarios/fill.ts
import { isDeepStrictEqual as isDeepStrictEqual2 } from "node:util";

// src/sim/scenarios/step-fail.ts
var MAX_BODY = 256 * 1024;
var NODE_22 = "this step needs Node 22, which has WebSocket built in";
var StepFail = class extends Error {
  constructor(why, message3) {
    super(message3);
    Object.assign(this, { why });
  }
};
var cutTo = (hide, text, max) => text.length > max ? (hide?.(text) ?? text).slice(0, max) : text;
var lastOf2 = (text) => String(text.trim().split("\n").pop());
var lastLine = (hide, error, max = 200) => {
  const line = lastOf2(error);
  return line.length > max ? cutTo(hide, lastOf2(hide?.(error) ?? error), max) : line;
};

// src/sim/scenarios/fill.ts
var own = (value2, name2) => isObject(value2) && Object.hasOwn(value2, name2);
var getPath = (value2, path) => String(path).split(".").reduce((found2, part2) => own(found2, part2) ? found2[part2] : void 0, value2);
var lookup = (captures2, token) => {
  const [name2 = "", ...rest2] = token.split(".");
  if (!own(captures2, name2)) {
    throw new StepFail("reference", `{{${token}}} names a capture that was not made`);
  }
  if (!rest2.length) return captures2[name2];
  const found2 = getPath(captures2[name2], rest2.join("."));
  if (found2 === void 0) {
    throw new StepFail(
      "reference",
      `{{${token}}} has no value: that capture did not keep this field`
    );
  }
  return found2;
};
var joined2 = (text, spans, captures2) => {
  const parts = spans.map(
    ({ start: start4, token }, i) => text.slice(spans[i - 1]?.stop ?? 0, start4) + String(lookup(captures2, token))
  );
  return parts.join("") + text.slice(spans.at(-1)?.stop ?? 0);
};
var fillText = (text, captures2) => {
  const spans = spansIn(text);
  const [only] = spans;
  if (only && only.start === 0 && only.stop === text.length) return lookup(captures2, only.token);
  return joined2(text, spans, captures2);
};
var fill = (value2, captures2) => {
  if (typeof value2 === "string") return fillText(value2, captures2);
  if (Array.isArray(value2)) return value2.map((item) => fill(item, captures2));
  if (!isObject(value2)) return value2;
  return Object.fromEntries(
    Object.entries(value2).map(([key, item]) => [key, fill(item, captures2)])
  );
};
var subset = (value2, want, { captures: captures2, what }) => {
  for (const [path, expected3] of Object.entries(want ?? {})) {
    const got = getPath(value2, path);
    if (!isDeepStrictEqual2(got, fill(expected3, captures2))) {
      const missing3 = got === void 0 ? " (it is missing)" : "";
      throw new StepFail("field", `${what} ${path} is not what the scenario expects${missing3}`);
    }
  }
};
var cents = (amount2) => {
  if (typeof amount2 !== "number" || !Number.isInteger(amount2)) return amount2;
  return `${Math.floor(amount2 / 100)}.${String(amount2 % 100).padStart(2, "0")}`;
};
var pick = (seen, spec) => {
  if (spec === null || spec === void 0) throw new TypeError("the capture picks nothing");
  const picked = Object.entries(spec).map(([name2, how]) => {
    if (how === null) throw new TypeError(`the capture picks nothing for ${name2}`);
    const value2 = getPath(seen, typeof how === "string" ? how : propertyOf(how, "path"));
    if (value2 === void 0) return [name2, null];
    return [name2, typeof how === "object" ? cents(value2) : value2];
  });
  return Object.assign(/* @__PURE__ */ Object.create(null), Object.fromEntries(picked));
};

// src/sim/scenarios/scrub.ts
var scrub = (value2, secrets = [], names2 = []) => parseJson(
  secrets.reduce(
    (text, secret) => text.split(JSON.stringify(secret).slice(1, -1)).join("<redacted>"),
    JSON.stringify(redact(value2, names2))
  )
);

// src/sim/compare/calls.ts
import { isDeepStrictEqual as isDeepStrictEqual3 } from "node:util";
var MAX_BODY2 = 64 * 1024;
var MAX_LEVELS2 = 20;
var ID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,})$/i;
var TEXT = /"(?:[^"\\]|\\[^])*(?:"|\\?$)/g;
var order = (a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1;
var normalise = (value2, rule) => {
  if (rule?.rule === "any-id") {
    return typeof value2 === "string" && ID.test(value2) ? "<id>" : value2;
  }
  if (rule?.rule !== "sort" || !Array.isArray(value2)) return value2;
  const { by } = rule;
  const keyOf5 = (item) => by ? getPath(item, by) : item;
  return [...value2].sort((a, b) => order(keyOf5(a), keyOf5(b)));
};
var depthOf = (text) => [...text.replace(TEXT, "").matchAll(/[{}[\]]/g)].reduce(
  ({ depth, deepest }, [bracket]) => {
    const next2 = depth + (bracket === "{" || bracket === "[" ? 1 : -1);
    return { depth: next2, deepest: Math.max(deepest, next2) };
  },
  { depth: 0, deepest: 0 }
).deepest;
var parseBody = (text) => {
  if (typeof text !== "string" || !text || text.length > MAX_BODY2) return null;
  if (depthOf(text) > MAX_DEPTH) return null;
  const parsed2 = attempt(() => parseJson(text));
  return parsed2.ok ? parsed2.value : null;
};
var keptCall = (entry2) => {
  if (entry2 === null || entry2 === void 0) {
    throw new TypeError("the journal holds an empty request");
  }
  const request2 = propertyOf(entry2, "request");
  const response = propertyOf(entry2, "response");
  const fault3 = propertyOf(response, "fault");
  return {
    at: propertyOf(request2, "loggedDate") ?? 0,
    method: propertyOf(request2, "method") ?? "?",
    path: String(propertyOf(request2, "url") ?? "?").split("?")[0],
    status: propertyOf(response, "status") ?? null,
    ...fault3 ? { fault: fault3 } : {},
    request: parseBody(propertyOf(request2, "body")),
    response: parseBody(propertyOf(response, "body"))
  };
};
var fieldLeaves = ([name2, item], place) => {
  const { rules, at: at4, depth } = place;
  const rule = at4 === "" ? rules.get(name2) ?? null : null;
  if (rule?.rule === "ignore") return [];
  return leaves(item, { rules, at: at4 ? `${at4}.${name2}` : name2, rule, depth: depth + 1 });
};
var leaves = (value2, place) => {
  const { rules, at: at4, rule, depth } = place;
  if (depth > MAX_LEVELS2) return [];
  const tidied = normalise(value2, rule);
  if (Array.isArray(tidied)) {
    return tidied.flatMap(
      (item, i) => leaves(item, { rules, at: `${at4}.${i}`, rule: null, depth: depth + 1 })
    );
  }
  if (!isObject(tidied)) return [[at4, tidied]];
  return Object.entries(tidied).flatMap((field2) => fieldLeaves(field2, place));
};
var leavesOf = (body, rules) => new Map(leaves(body, { rules, at: "", rule: null, depth: 0 }));
var show = (value2) => (typeof value2 === "string" ? JSON.stringify(value2) : String(JSON.stringify(value2))).slice(0, 40);
var statusOf2 = (call3) => {
  const fault3 = propertyOf(call3, "fault");
  return fault3 ? `fault ${String(fault3)}` : propertyOf(call3, "status");
};
var shownStatus = (call3) => String(propertyOf(call3, "fault") ?? propertyOf(call3, "status"));
var differences = (mock, real, rules) => {
  const status3 = statusOf2(mock) === statusOf2(real) ? [] : [`status mock ${shownStatus(mock)}, real ${shownStatus(real)}`];
  const a = leavesOf(propertyOf(mock, "response"), rules);
  const b = leavesOf(propertyOf(real, "response"), rules);
  const changed3 = [...a].flatMap(([path, value2]) => {
    if (!b.has(path)) return [`${path} is only in the mock`];
    if (isDeepStrictEqual3(value2, b.get(path))) return [];
    return [`${path}: mock ${show(value2)}, real ${show(b.get(path))}`];
  });
  const extra = [...b.keys()].filter((path) => !a.has(path));
  return [...status3, ...changed3, ...extra.map((path) => `${path} is only in the real API`)];
};

// src/sim/compare/drift-lines.ts
var MAX_SHOWN = 10;
var IN_PATH = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{24,}/gi;
var keyOf3 = (call3) => {
  const path = propertyOf(call3, "path");
  if (typeof path !== "string") throw new TypeError("a kept call has no path");
  return `${String(propertyOf(call3, "method")).toUpperCase()} ${path.replace(IN_PATH, "<id>")}`;
};
var listOf4 = (calls) => {
  if (Array.isArray(calls)) return calls;
  throw new TypeError("the kept calls are not a list");
};
var group = (calls) => {
  const by = /* @__PURE__ */ new Map();
  for (const call3 of listOf4(calls)) {
    const key = keyOf3(call3);
    const held2 = by.get(key);
    if (held2) held2.push(call3);
    else by.set(key, [call3]);
  }
  return by;
};
var lineOf = (label, { mine, theirs, rules }) => {
  if (!theirs) {
    return {
      same: false,
      text: `${label}: differs: the sealed run made this call and the online run did not`
    };
  }
  if (!mine) {
    return {
      same: false,
      text: `${label}: differs: the online run made this call and the sealed run did not`
    };
  }
  const found2 = differences(mine, theirs, rules);
  const more = found2.length > MAX_SHOWN ? ` (and ${found2.length - MAX_SHOWN} more)` : "";
  const said = found2.length ? `differs: ${found2.slice(0, MAX_SHOWN).join("; ")}${more}` : "same";
  return { same: !found2.length, text: `${label}: ${said}` };
};
var driftLines = ({ scenario, api, sealed, online }, noise) => {
  const rules = new Map(
    noise.filter((rule) => rule.scenario === scenario && rule.capture === api).map((rule) => [rule.field, rule])
  );
  const [a, b] = [group(sealed), group(online)];
  return [.../* @__PURE__ */ new Set([...a.keys(), ...b.keys()])].flatMap((key) => {
    const [mine, theirs] = [a.get(key) ?? [], b.get(key) ?? []];
    const label = `${scenario}  ${api}  ${key}`;
    return Array.from(
      { length: Math.max(mine.length, theirs.length) },
      (_, i) => lineOf(label, { mine: mine[i], theirs: theirs[i], rules })
    );
  });
};

// src/sim/compare/screens.ts
var screensOf = (run3, scenario) => {
  const evidence2 = run3.record.evidence ?? [];
  return new Map(
    evidence2.filter((entry2) => entry2.scenario === scenario && entry2.kind === "screenshot").map((entry2) => [`${String(entry2.step)}/${String(entry2.name)}`, entry2])
  );
};
var statusOf3 = ({ isKnown, again, verdict }) => {
  if (isKnown && again !== "same") return "noisy";
  if (!isKnown || verdict === "new" || verdict === "written") return "new";
  return verdict === "changed" ? "changed" : "same";
};
var compareScreens = (scenario, [b1, b2, a]) => {
  const [first2, again, after] = [
    screensOf(b1, scenario),
    screensOf(b2, scenario),
    screensOf(a, scenario)
  ];
  const seen = [...after].map(([key, shot]) => {
    const diff = shot.diff ? `.phaseproof/cache/sim/${a.record.run}/evidence/${String(shot.diff)}` : null;
    const sides = { isKnown: first2.has(key), again: again.get(key)?.verdict };
    const status3 = statusOf3({ ...sides, verdict: shot.verdict });
    const image = diff && status3 === "changed" ? { diff } : {};
    return { step: shot.step, name: shot.name, status: status3, ...image };
  });
  const gone = [...first2].filter(([key]) => !after.has(key)).map(([, shot]) => ({ step: shot.step, name: shot.name, status: "gone" }));
  return [...seen, ...gone];
};

// src/sim/compare/report.ts
var show2 = (value2) => typeof value2 === "string" ? value2 : JSON.stringify(value2);
var screenLine = (scenario, screen) => {
  const image = screen.diff ? `  difference image: ${screen.diff}` : "";
  const noise = screen.status === "noisy" ? "  it differs between two runs of the same before image" : "";
  return `${scenario} / ${String(screen.name)}: ${screen.status}${image}${noise}`;
};
var noisyLines = ({ name: name2, noisy }) => [
  `${name2}: noisy`,
  ...noisy.map(
    (field2) => `  ${field2.capture}.${field2.field} differs between two runs of the same before image: ${show2(field2.was)} then ${show2(field2.then)}. A noise rule in sim/sim.json may cover it, the narrowest one`
  )
];
var changedLines = ({ name: name2, changed: changed3 }) => {
  const [only] = changed3;
  if (only && changed3.length === 1) {
    return [`${name2}: changed  before ${show2(only.before)}  after ${show2(only.after)}`];
  }
  return [
    `${name2}: changed`,
    ...changed3.map(
      ({ capture, field: field2, before, after }) => `  ${capture}.${field2}  before ${show2(before)}  after ${show2(after)}`
    )
  ];
};
var captureLines = (verdict) => {
  const { name: name2, status: status3, note: note2 } = verdict;
  if (status3 === "failed") return [`${name2}: FAILED  ${String(note2)}`];
  if (status3 === "unchanged") return [`${name2}: unchanged`];
  return status3 === "noisy" ? noisyLines(verdict) : changedLines(verdict);
};
var describe3 = (verdict) => [
  ...captureLines(verdict),
  ...(verdict.screens ?? []).map((screen) => screenLine(verdict.name, screen))
];
var unfit = ({ name: name2, status: status3, note: note2 }, listed9) => {
  if (status3 === "failed") return [`${name2} did not pass: ${String(note2)}`];
  if (status3 === "noisy") return [`${name2} is noisy, so a change in it cannot be trusted`];
  if (status3 === "changed" && !listed9.includes(name2)) {
    return [`${name2} changed, and **Changes behaviour:** in the scope does not list it`];
  }
  return [];
};
var listedWrongly = (results, name2) => {
  const found2 = results.find((verdict) => verdict.name === name2);
  if (!found2) return [`**Changes behaviour:** lists ${name2}, which is not a scenario that ran`];
  return found2.status === "unchanged" ? [`${name2} is listed under **Changes behaviour:** and did not change`] : [];
};
var judge2 = (results, listed9, runs) => [
  ...results.flatMap((verdict) => unfit(verdict, listed9)),
  ...listed9.flatMap((name2) => listedWrongly(results, name2)),
  ...runs.filter(({ record: record3 }) => !record3.counts).map(
    ({ record: record3 }) => `the ${record3.role} run ${record3.run} cannot count as proof: ${record3.why.join("; ")}`
  )
];

// src/sim/scenarios/run-args.ts
var USAGE2 = "usage: phaseproof sim run [--ref base|head] [--before-image <service>=<image>]... [--online] [scenario...]";
var BEFORE_IMAGE = /^([A-Za-z0-9][A-Za-z0-9_.-]*)=([A-Za-z0-9][\w./:@-]*)$/;
var refuse3 = (message3) => {
  throw new SimRefusal(message3);
};
var askedRef = (rest2) => {
  const ref2 = rest2.next().value;
  if (ref2 !== "base" && ref2 !== "head") return refuse3(USAGE2);
  return { ref: ref2 };
};
var askedImage = (rest2) => {
  const found2 = BEFORE_IMAGE.exec(rest2.next().value ?? "");
  const [, service = "", image = ""] = found2 ?? [];
  return found2 ? { image: [service, image] } : refuse3(USAGE2);
};
var askedBy = (arg, rest2) => {
  if (arg === "--ref") return askedRef(rest2);
  if (arg === "--before-image") return askedImage(rest2);
  if (arg === "--online") return { online: true };
  if (arg.startsWith("-")) return refuse3(USAGE2);
  return { name: arg };
};
var optionsOf = (asked2) => {
  const images = asked2.flatMap((one) => "image" in one ? [one.image] : []);
  if (new Set(images.map(([service]) => service)).size < images.length) refuse3(USAGE2);
  return {
    ref: asked2.flatMap((one) => "ref" in one ? [one.ref] : []).at(-1) ?? "head",
    images: Object.fromEntries(images),
    names: asked2.flatMap((one) => "name" in one ? [one.name] : []),
    ...asked2.some((one) => "online" in one) ? { online: true } : {}
  };
};
var refuseMixed = ({ ref: ref2, images, online }) => {
  const hasImages = Object.keys(images).length > 0;
  if (online && (ref2 === "base" || hasImages)) {
    refuse3(
      "--online runs the code as it is, with the network on. It cannot go with --ref base, --before-image or compare"
    );
  }
  if (hasImages && ref2 !== "base") {
    refuse3('--before-image says what the "before" run uses, so it goes with --ref base');
  }
};
var parseRunArgs = (args) => {
  const asked2 = [];
  const rest2 = args.values();
  for (const arg of rest2) asked2.push(askedBy(arg, rest2));
  const options = optionsOf(asked2);
  refuseMixed(options);
  return options;
};

// src/sim/scenarios/run-summary.ts
var counted = (count3, word2) => `${count3} ${word2}${count3 === 1 ? "" : "s"}`;
var sealLine = ({ online, seal }) => {
  if (online) return "network: ON, not sealed. This run is never proof.";
  const start4 = seal.start.sealed ? "sealed at the start" : "not sealed at the start";
  const end = seal.end.sealed ? "sealed at the end" : "NOT sealed at the end";
  return `seal: ${start4}, ${end}`;
};
var sayBrowser = ({ browser: browser2 }, out) => {
  if (!browser2) return;
  if (!browser2.sealed) {
    out("browser: NOT sealed (it ran on this machine). This run is never proof.");
    return;
  }
  const image = String(browser2.imageId).slice(0, 19);
  out(
    `browser: in a container on the sealed network (Playwright ${browser2.playwright}, image ${image})`
  );
};
var sayEvidence = ({ evidence: evidence2, run: run3 }, out) => {
  if (!evidence2) return;
  const n = (kind) => evidence2.filter((entry2) => entry2.kind === kind).length;
  const traces = n("trace") ? `, ${counted(n("trace"), "trace")}` : "";
  const large = evidence2.some((entry2) => entry2.large) ? " (a video over 50 MB is kept but is not for embedding)" : "";
  out(
    `evidence: ${counted(n("video"), "video")}, ${counted(n("screenshot"), "screenshot")}${traces} in .phaseproof/cache/sim/${run3}/evidence/${large}`
  );
};
var recordLine = ({ online, counts, run: run3, why }) => {
  const file = `record: .phaseproof/runs/sim/${run3}.json`;
  if (online) {
    const called2 = Object.values(online.addresses).join(", ");
    return `${file}, not sealed, not proof (addresses called: ${called2})`;
  }
  if (counts) return `${file}, code and seal unchanged during the run`;
  return `${file}, CANNOT COUNT AS PROOF: ${why.join("; ")}`;
};
var summary = (record3, out) => {
  const steps = record3.scenarios.flatMap((scenario) => scenario.steps);
  const failed3 = record3.scenarios.filter((scenario) => !scenario.ok).map(({ name: name2 }) => name2);
  const count3 = record3.scenarios.length;
  out(
    `sim run (${record3.role}): ${counted(count3, "scenario")}, ${steps.length} steps, ${failed3.length ? `FAILED: ${failed3.join(", ")}` : "all ok"}`
  );
  out(sealLine(record3));
  sayBrowser(record3, out);
  sayEvidence(record3, out);
  for (const [service, image] of Object.entries(record3.images)) {
    const ref2 = image.ref ? ` (${image.ref})` : "";
    out(`image ${service}: ${image.how}${ref2} ${String(image.id).slice(0, 19)}`);
  }
  out(recordLine(record3));
  return failed3.length === 0 && (record3.counts || Boolean(record3.online));
};

// src/sim/environment/env-line.ts
var MAX_PER_LINE = 50;
var QUOTES = /* @__PURE__ */ new Set(['"', "'", "`"]);
var NAMED_VALUE = /(?<![A-Za-z0-9_.-])[A-Za-z_][A-Za-z0-9_.-]*\+?=/g;
var DECLARES = /(?:^|[\s;&|({])(?:export|declare|local|readonly|typeset)(?:[ \t]+-[A-Za-z]+)*[ \t]+$/;
var DECLARES_REACH = 60;
var closerOf = (marks2, quote2) => {
  for (const { 0: mark3, index } of marks2) {
    if (mark3 === quote2) return index;
    if (quote2 === "'" && mark3 === "\\'") return index + 1;
  }
  return null;
};
var quotedPairs = (text) => {
  const found2 = [];
  const marks2 = text.matchAll(/\\[\s\S]|["'`]/g);
  for (const { 0: mark3, index } of marks2) {
    if (!QUOTES.has(mark3)) continue;
    const to = closerOf(marks2, mark3);
    if (to !== null) found2.push([index, to]);
  }
  return found2;
};
var readLine = (text) => {
  const pairs2 = quotedPairs(text);
  const inQuotes2 = new Uint8Array(text.length);
  for (const [from, to] of pairs2) inQuotes2.fill(1, from, to + 1);
  return { text, pairs: pairs2, inQuotes: inQuotes2 };
};
var commentAt = ({ text, inQuotes: inQuotes2 }, from = 0) => {
  for (const { index } of text.matchAll(/\s#/g)) {
    if (index >= from && !inQuotes2[index]) return index;
  }
  return text.length;
};
var opensUnclosed = ({ text, inQuotes: inQuotes2 }, { from, to }) => {
  for (const { index } of text.matchAll(/(?<=^|[=\s])["'`]/g)) {
    if (index >= from && index < to && !inQuotes2[index]) return true;
  }
  return false;
};
var beginsAt = (text, at4, closed2) => {
  const before = text.charAt(at4 - 1);
  if (/[\s;(]/.test(before) || closed2.has(at4)) return true;
  if (QUOTES.has(before)) {
    return DECLARES.test(text.slice(Math.max(0, at4 - DECLARES_REACH), at4 - 1));
  }
  if (before === "{") return text[at4 - 2] !== "$";
  return (before === "&" || before === "|") && text[at4 - 2] === before;
};
var nextStarts = (line) => {
  const closed2 = new Set(line.pairs.map(([, to]) => to + 1));
  const comment2 = commentAt(line);
  const found2 = [];
  for (const { index } of line.text.matchAll(NAMED_VALUE)) {
    if (index > comment2) break;
    if (!index || !beginsAt(line.text, index, closed2)) continue;
    found2.push(index);
    if (found2.length === MAX_PER_LINE) break;
  }
  return found2;
};

// src/sim/environment/env-defaults.ts
var PIECE2 = /\$\{(?:([A-Za-z_][A-Za-z0-9_]*)(:?[-=+]))?|\}|[^$}]+|\$/g;
var add = (open2, text) => {
  const top2 = open2.pop();
  if (top2) open2.push({ ...top2, text: top2.text + text });
};
var close2 = ({ open: open2, found: found2 }, { crowded, seen }) => {
  const done = open2.pop();
  if (!done) return;
  if (!done.isDefault) {
    add(open2, `${done.as}${done.text}}`);
    return;
  }
  if (found2.length < MAX_PER_LINE) {
    found2.push(done.text);
    seen(done.name, done.text);
  } else crowded();
  add(open2, done.text);
};
var take2 = (scan2, found2, calls) => {
  const [piece, name2, operator] = found2;
  if (piece.startsWith("${")) {
    scan2.open.push({ as: piece, name: name2, isDefault: Boolean(operator), text: "" });
  } else if (piece === "}" && scan2.open.length > 1) close2(scan2, calls);
  else add(scan2.open, piece);
};
var withDefaults = (value2, crowded = () => {
}, seen = () => {
}) => {
  if (!value2.includes("${")) return [];
  const root2 = { as: "", name: void 0, isDefault: false, text: "" };
  const scan2 = { open: [root2], found: [] };
  for (const found2 of value2.matchAll(PIECE2)) take2(scan2, found2, { crowded, seen });
  const whole2 = scan2.open.map((frame) => `${frame.as}${frame.text}`).join("");
  return scan2.found.length ? [...scan2.found, whole2] : [];
};

// src/sim/environment/env-text.ts
var MAX_QUOTED_LINES = 200;
var SEPARATOR = /[\s;&|]/;
var PIECE3 = /(?<![A-Za-z0-9_.-])export|[^\s;&|e]+|[\s\S]/g;
var ESCAPED = { n: "\n", t: "	", r: "\r", "\n": "" };
var MARGIN = 6;
var REACHES = [64, 4096, Infinity];
var unescaped = (value2) => value2.replace(/\\(.)/gs, (_, char) => ESCAPED[char] ?? char);
var isJoining = (piece) => piece === "export" || SEPARATOR.test(piece);
var endWithin = (text, reach) => {
  const from = Math.max(0, text.length - reach);
  const found2 = [...text.slice(from).matchAll(PIECE3)];
  const last = found2.findLast((piece) => !isJoining(piece[0]));
  if (from === 0) return last ? last.index + last[0].length : 0;
  return last && last.index > MARGIN ? from + last.index + last[0].length : null;
};
var beforeNext = (text) => {
  for (const reach of REACHES) {
    const end = endWithin(text, reach);
    if (end !== null) return text.slice(0, end).trim();
  }
  return "";
};
var closing = (text, quote2) => {
  for (const found2 of text.matchAll(/\\[\s\S]|["'`]/g)) {
    if (found2[0] === quote2) return found2.index;
  }
  return -1;
};
var unquoted2 = (value2) => {
  const comment2 = value2.search(/\s#/);
  const plain3 = comment2 === -1 ? value2 : value2.slice(0, comment2).trim();
  const cut = plain3.indexOf(";");
  return [
    plain3,
    value2,
    ...cut > 0 ? [plain3.slice(0, cut).trim()] : [],
    ...plain3.includes("\\") ? [unescaped(plain3)] : []
  ];
};
var unfinished = (value2, quote2) => {
  const first2 = value2.indexOf(quote2, 1);
  return [value2.slice(1), value2, ...first2 === -1 ? [] : [value2.slice(1, first2)]];
};
var quotedBody = (value2, following) => {
  const quote2 = value2.charAt(0);
  const lines3 = [value2.slice(1), ...following.slice(0, MAX_QUOTED_LINES)];
  const closes = lines3.findIndex((line) => closing(line, quote2) !== -1);
  if (closes === -1) return null;
  const body = lines3.slice(0, closes + 1).join("\n");
  const last = lines3[closes] ?? "";
  return { body, end: body.length - last.length + closing(last, quote2) };
};
var closed = (value2, { body, end }) => {
  const quote2 = value2.charAt(0);
  const inner = body.slice(0, end);
  const first2 = body.indexOf(quote2);
  const after = body.slice(end + 1).split("\n")[0] ?? "";
  const goesOn = after.trim() && !/^\s+#|^\s*;/.test(after);
  return [
    inner,
    unescaped(inner),
    ...first2 === end ? [] : [body.slice(0, first2)],
    ...goesOn ? [body.slice(0, body.lastIndexOf(quote2)), value2] : []
  ];
};
var readings = (rest2, following) => {
  const value2 = rest2.trim();
  const quote2 = value2.charAt(0);
  if (quote2 !== '"' && quote2 !== "'" && quote2 !== "`") return unquoted2(value2);
  const found2 = quotedBody(value2, following);
  return found2 ? closed(value2, found2) : unfinished(value2, quote2);
};

// src/sim/environment/env-types.ts
var ASSIGNMENT = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*(\+?=|:)(.*)$/;

// src/sim/environment/env-unclear.ts
var MARKS = /\\[\s\S]|["'`$\\#<>\n]/g;
var charsOf = (text, { 0: mark3, index }) => {
  const first2 = { text, char: mark3.charAt(0), index, isEscaped: false };
  if (mark3.length === 1) return [first2];
  return [first2, { text, char: mark3.charAt(1), index: index + 1, isEscaped: true }];
};
var isSubstitution = ({ text, char, index }) => char === "`" || char === "$" && text[index + 1] === "(";
var afterClosing = ({ text, index }) => {
  const next2 = text[index + 1];
  return next2 !== void 0 && !/[\s;&|)]/.test(next2) ? true : null;
};
var quotedAt = (at4, quote2) => {
  if (quote2 !== "'") {
    if (at4.isEscaped) return void 0;
    if (isSubstitution(at4)) return true;
  }
  return at4.char === quote2 ? afterClosing(at4) : void 0;
};
var inQuote = (marks2, text, quote2) => {
  for (const mark3 of marks2) {
    for (const at4 of charsOf(text, mark3)) {
      const verdict = quotedAt(at4, quote2);
      if (verdict !== void 0) return verdict;
    }
  }
  return null;
};
var isOver2 = ({ text, char, index }, end) => index >= end || char === "\n" || char === "#" && /\s/.test(text.charAt(index - 1));
var isShellSyntax = ({ text, char, index }) => {
  if (char === "\\") return true;
  const isRedirect = char === ">" || char === "<";
  return isRedirect && index > 0 && !/\s/.test(text.charAt(index - 1));
};
var opening = ({ text, char, index }, shell) => {
  if (char !== '"' && char !== "'" || !shell && index) return null;
  if (index && !/\s/.test(text.charAt(index - 1))) return true;
  return char;
};
var outside2 = (at4, { end, shell }) => {
  const { text, char, index } = at4;
  if (isOver2(at4, end)) return false;
  if (isSubstitution(at4) || char === "$" && text[index + 1] === "'") return true;
  if (shell && isShellSyntax(at4)) return true;
  return opening(at4, shell);
};
var unclear = (text, end = text.length, shell = true) => {
  const marks2 = text.matchAll(MARKS);
  for (const mark3 of marks2) {
    for (const at4 of charsOf(text, mark3)) {
      const found2 = outside2(at4, { end, shell });
      const verdict = typeof found2 === "string" ? inQuote(marks2, text, found2) : found2;
      if (verdict !== null) return verdict;
    }
  }
  return false;
};

// src/sim/environment/env-value.ts
var OPENS_ASSIGNED = /^\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_.-]*\s*[=:]/;
var insideWrapper = (text, start4, raw) => {
  const quote2 = text.charAt(start4 - 1);
  const wrapper = start4 && QUOTES.has(quote2) ? raw.indexOf(quote2) : -1;
  return wrapper === -1 ? raw : raw.slice(0, wrapper);
};
var assignmentAt = ({ line, next: next2 }, start4, after) => {
  const found2 = ASSIGNMENT.exec(line.text.slice(start4));
  if (!found2) return null;
  const [whole2, name2 = "", sign = "", raw = ""] = found2;
  const from = start4 + whole2.length - raw.length;
  const rest2 = insideWrapper(line.text, start4, raw);
  const first2 = next2.findIndex((at4) => at4 > from);
  const moved2 = Math.max(after, first2 === -1 ? next2.length : first2);
  return { start: start4, name: name2, sign, rest: rest2, from, until: next2[moved2], after: moved2 };
};
var isCommand2 = ({ line, settings }, start4) => settings.shell || !OPENS_ASSIGNED.test(line.text) || /[;({]|&&|\|\|/.test(line.text.slice(0, start4));
var valuesOf = (position, found2) => {
  const { line, following } = position;
  const { start: start4, rest: rest2, from, until } = found2;
  const read3 = readings(rest2, following);
  const upToNext = until === void 0 ? [] : [beforeNext(line.text.slice(from, until))];
  const plain3 = rest2.trim();
  if (/^["'`]/.test(plain3)) return [...read3, ...upToNext];
  const word2 = isCommand2(position, start4) ? [plain3.split(/[\s;&|)]/, 1)[0] ?? ""] : [];
  return [...read3, ...upToNext, beforeNext(plain3), ...word2];
};
var isReal = ({ line, inside: inside2, closes }, start4) => {
  if (inside2 && (closes === -1 || start4 <= closes)) return false;
  const around2 = line.pairs.find(([, to]) => to >= start4);
  if (around2 && around2[0] < start4 - 1) return false;
  const list = line.text.lastIndexOf("=(", start4 - 2);
  return !(start4 && list !== -1 && line.text.indexOf(")", list) === -1);
};
var continued = (line) => (/(?<!\\)\\*$/.exec(line)?.[0].length ?? 0) % 2 === 1;
var isUnclear = (position, found2) => {
  const { line, following, settings } = position;
  const { sign, rest: rest2, from, until } = found2;
  const plain3 = rest2.trim();
  if (sign === "+=" || plain3.startsWith("(") || continued(line.text)) return true;
  const joined4 = /^\s*["']/.test(rest2) ? [plain3, ...following].join("\n") : plain3;
  const stop2 = until === void 0 ? joined4.length : until - from - (rest2.length - rest2.trimStart().length);
  return unclear(joined4, stop2, settings.shell);
};
var openedBy = ({ i, inside: inside2, following }, plain3, open2) => {
  const quote2 = plain3.charAt(0);
  if (!QUOTES.has(quote2) || inside2 || i <= open2.until) return open2;
  if (closing(plain3.slice(1), quote2) !== -1) return open2;
  const lines3 = following.findIndex((line) => closing(line, quote2) !== -1);
  if (lines3 === -1) return open2;
  return { until: i + 1 + lines3, at: closing(following[lines3] ?? "", quote2) };
};
var valuesAt = (position, start4, state) => {
  const found2 = assignmentAt(position, start4, state.after);
  if (!found2) return { values: [], state };
  const { settings } = position;
  const { name: name2, rest: rest2, after } = found2;
  const values = valuesOf(position, found2);
  const plain3 = rest2.trim();
  const real = isReal(position, start4);
  if (real && isUnclear(position, found2)) settings.unread(name2);
  if (real) settings.assigned(name2, values[0] ?? "", plain3[0]);
  const all = values.flatMap((value2) => [value2, ...withDefaults(value2, settings.crowded)]);
  return {
    values: all.map((value2) => [name2, value2]),
    state: { after, open: openedBy(position, plain3, state.open) }
  };
};

// src/sim/environment/env-parse.ts
var isComment = (text) => text.trimStart().startsWith("#");
var tell2 = (line, { inside: inside2, closes }, settings) => {
  const cut = commentAt(line, closes + 1);
  const runsOn = inside2 && closes === -1 || opensUnclosed(line, { from: closes + 1, to: cut });
  const name2 = ASSIGNMENT.exec(line.text)?.[1] ?? "";
  settings.written(runsOn ? line.text : line.text.slice(0, cut), name2);
};
var positionOf = (file, line, at4) => {
  const next2 = nextStarts(line);
  if (next2.length === MAX_PER_LINE) file.settings.crowded();
  const following = file.lines.slice(at4.i + 1, at4.i + 1 + MAX_QUOTED_LINES);
  return { ...at4, line, next: next2, following, settings: file.settings };
};
var allOn = (position, open2) => {
  const found2 = [];
  const starts = [0, ...position.next.slice(0, MAX_PER_LINE - 1)];
  const last = starts.reduce(
    (state, start4) => {
      const read3 = valuesAt(position, start4, state);
      found2.push(...read3.values);
      return read3.state;
    },
    { after: 0, open: open2 }
  );
  const once = new Map(
    found2.map((pair) => [`${pair[0]}=${pair[1]}`, [pair[0], pair[1]]])
  );
  return { values: [...once.values()], open: last.open };
};
var readRow2 = (file, i, open2) => {
  const text = file.lines[i] ?? "";
  const inside2 = i <= open2.until;
  const closes = inside2 && i === open2.until ? open2.at : -1;
  if (!inside2 && isComment(text)) return { values: [], open: open2 };
  const line = readLine(text);
  tell2(line, { inside: inside2, closes }, file.settings);
  if (isComment(text)) return { values: [], open: open2 };
  return allOn(positionOf(file, line, { i, inside: inside2, closes }), open2);
};
var parseEnv = (text, {
  shell = false,
  crowded = () => {
  },
  unread: unread4 = () => {
  },
  written: written4 = () => {
  },
  assigned: assigned3 = () => {
  }
} = {}) => {
  const file = {
    lines: text.replace(/\r\n/g, "\n").split("\n"),
    settings: { shell, crowded, unread: unread4, written: written4, assigned: assigned3 }
  };
  const found2 = [];
  [...file.lines.keys()].reduce(
    (open2, i) => {
      const row2 = readRow2(file, i, open2);
      for (const value2 of row2.values) found2.push(value2);
      return row2.open;
    },
    { until: -1, at: 0 }
  );
  return found2;
};

// src/sim/environment/secret-parts.ts
var PART = /(?<![A-Za-z0-9_.-])-*([A-Za-z_][A-Za-z0-9_.-]*)[ \t]?=[ \t]?\\*["']?(?=([^&;"'\r\n]{0,2048}))/g;
var FLAG = /(?<![A-Za-z0-9_.-])--?([A-Za-z][A-Za-z0-9_.-]*)[ \t]+(?:\\*["']([^"'\r\n]{1,2048})|([^\s"'&;-][^\s"'&;]{0,2047}))/g;
var JSON_PART = /"([A-Za-z_][A-Za-z0-9_.-]*)\\*"\s*:\s*(\\*)"/g;
var JSON_LIST = /"([A-Za-z_][A-Za-z0-9_.-]*)\\*"\s*:\s*\[([^\]]{0,2048})/g;
var WHICH_ONE = /^(?:value|current|default|primary|secondary|active|latest|old|new|prod|production|staging|dev|test|live|v?\d+)$/i;
var NOT_SECRET = /* @__PURE__ */ new Set([
  "author",
  "authors",
  "authsource",
  "authmechanism",
  "pinned",
  "passive",
  "keyboard",
  "monkey",
  "signal",
  "design"
]);
var MAX_STRING = 2048;
var URL_PASSWORD = /:\/\/[^\s/?#:@]*:([^\s/?#]*)@/g;
var decoded = (text) => {
  try {
    return decodeURIComponent(text);
  } catch (error) {
    if (error instanceof URIError) return text;
    throw error;
  }
};
var urlPasswords = (text) => [...text.matchAll(URL_PASSWORD)].flatMap(([, password = ""]) => [password, decoded(password)]);
var jsonString = (line, from, depth) => {
  const rest2 = line.slice(from, from + MAX_STRING);
  for (const found2 of rest2.matchAll(/(?<!\\)(\\*)"/g)) {
    if ((found2[1]?.length ?? 0) <= depth) return rest2.slice(0, found2.index);
  }
  return rest2;
};
var soundsSecret = (dotted) => {
  const names2 = dotted.split(".");
  const last = names2.findLastIndex((name3, i) => i === 0 || !WHICH_ONE.test(name3));
  const name2 = names2[last] ?? "";
  return isSecretName(name2) && !NOT_SECRET.has(name2.toLowerCase().replace(/[_-]/g, ""));
};
var assigned = (line) => [...line.matchAll(PART)].map(([, name2 = "", rest2 = ""]) => ({
  name: name2,
  values: () => [rest2, rest2.split(/[\s,}]/, 1)[0] ?? ""].flatMap((value2) => {
    const raw = value2.trim().replace(/(?<!\\)\\+$/, "");
    return [raw, decoded(raw)];
  })
}));
var flagged = (line) => [...line.matchAll(FLAG)].map(([, name2 = "", inQuotes2, bare = ""]) => ({
  name: name2,
  values: () => [inQuotes2 ?? bare]
}));
var fields = (line) => [...line.matchAll(JSON_PART)].map((found2) => {
  const [whole2, name2 = "", slashes = ""] = found2;
  const values = () => {
    const raw = jsonString(line, found2.index + whole2.length, slashes.length);
    return [raw, unescaped(raw), unescaped(unescaped(raw))];
  };
  return { name: name2, values };
});
var listed4 = (line) => [...line.matchAll(JSON_LIST)].map(([, name2 = "", items2 = ""]) => ({
  name: name2,
  values: () => items2.split(/[\s",\\]+/).filter(Boolean)
}));
var secretParts = (line, crowded = () => {
}) => {
  const parts = [...assigned(line), ...flagged(line), ...fields(line), ...listed4(line)];
  const wanted = parts.filter(({ name: name2 }) => soundsSecret(name2));
  wanted.slice(MAX_PER_LINE).forEach(() => crowded());
  return wanted.slice(0, MAX_PER_LINE).flatMap(({ values }) => values());
};

// src/sim/environment/env-read.ts
var REFERENCE = /\$(?:\{([A-Za-z_][A-Za-z0-9_]*)(?::?[-=]([^{}$]*))?\}|([A-Za-z_][A-Za-z0-9_]*))/g;
var LEFT = /\$\{[^{}]*\}|\$[A-Za-z_][A-Za-z0-9_]*/;
var VARIABLE_STYLE = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/;
var MAX_ROUNDS2 = 5;
var MAX_FILLED = 16 * 1024;
var BETWEEN = /[\s"'`${}()[\];&|<>,@:/?=]+/;
var ESCAPE = /\\+(?:u[0-9A-Fa-f]{4}|[nrt"'/])?/g;
var keyLike = (piece) => piece.length >= 8 && /[A-Za-z]/.test(piece) && /[0-9]/.test(piece);
var filledOnce = ({ text, room }, known) => {
  const parts = [];
  const last = [...text.matchAll(REFERENCE)].reduce(
    (sofar, match) => {
      const [whole2, braced, otherwise, bare] = match;
      const found2 = known.get(braced ?? bare ?? "") || otherwise;
      if (found2 === void 0 || found2.length > sofar.room) return sofar;
      parts.push(text.slice(sofar.end, match.index), found2);
      return { end: match.index + whole2.length, room: sofar.room - found2.length };
    },
    { end: 0, room }
  );
  return { text: parts.join("") + text.slice(last.end), room: last.room };
};
var filled = (sofar, known, rounds) => {
  if (!rounds || !sofar.text.includes("$")) return sofar.text;
  const next2 = filledOnce(sofar, known);
  return next2.text === sofar.text ? sofar.text : filled(next2, known, rounds - 1);
};
var fillReferences = (value2, known) => filled({ text: value2, room: MAX_FILLED }, known, MAX_ROUNDS2);
var loose = ({ name: name2, filled: text, services }) => {
  const parts = text.split(LEFT);
  if (parts.length < 2) return false;
  return parts.some((part2, i) => {
    const runs = part2.split(BETWEEN);
    const before = i ? [runs[0] ?? ""] : [];
    const after = i < parts.length - 1 ? [runs.at(-1) ?? ""] : [];
    return [...before, ...after].some(
      (run3) => run3.length >= MIN_LENGTH && !keyLike(run3) && !ordinary(name2, run3, services)
    );
  });
};
var defaultsOf = ({ services, crowded }, line, name2) => {
  const found2 = [];
  withDefaults(line, crowded, (owner, fallback) => {
    const bare = fallback.replace(/^["']|["']$/g, "");
    for (const value2 of [fallback, bare]) {
      const isOrdinary = ordinary(String(owner), value2, services) && ordinary(name2, value2, services);
      if (!isOrdinary) found2.push(value2);
    }
  });
  return found2;
};
var piecesOf = (gathering, line, name2) => {
  const { services, crowded } = gathering;
  const flat = line.replace(ESCAPE, " ");
  const forms = flat === line ? [line] : [line, flat];
  const inForms = forms.flatMap((form) => [
    ...form.split(BETWEEN).filter((p) => keyLike(p) && !ordinary(name2, p, services)),
    ...secretParts(form, crowded)
  ]);
  return [...inForms, ...urlPasswords(line), ...defaultsOf(gathering, line, name2)];
};
var assignments = () => {
  const names2 = /* @__PURE__ */ new Set();
  const known = /* @__PURE__ */ new Map();
  const given = [];
  const note2 = (name2, value2, quote2) => {
    names2.add(name2);
    known.set(name2, value2);
    if (quote2 !== "'" && value2.includes("$")) given.push([name2, value2]);
  };
  return { names: names2, known, given, note: note2 };
};
var referred = ({ known, services, crowded }, [name2, value2], unread4) => {
  const text = fillReferences(value2, known);
  const isNew = text !== value2;
  const whole2 = isNew && !ordinary(name2, text, services) ? [text] : [];
  const parts = isNew ? secretParts(text, crowded) : [];
  if (loose({ name: name2, filled: text, services })) unread4(name2);
  return [...whole2, ...parts];
};
var readEnv = (text, { shell = false, services = [], crowded = () => {
}, unread: unread4 = () => {
} } = {}) => {
  const gathering = { services, crowded };
  const { names: names2, known, given, note: note2 } = assignments();
  const pieces2 = [];
  const values = parseEnv(text, {
    shell,
    crowded,
    unread: unread4,
    written: (line, name2) => {
      for (const piece of piecesOf(gathering, line, name2)) pieces2.push(piece);
    },
    assigned: note2
  }).filter(([name2, value2]) => !ordinary(name2, value2, services)).map(([, value2]) => value2);
  const filledIn = given.flatMap((one) => referred({ ...gathering, known }, one, unread4));
  const kept2 = pieces2.filter((piece) => !(names2.has(piece) && VARIABLE_STYLE.test(piece)));
  return [...values, ...filledIn, ...kept2];
};

// src/sim/environment/secret-values.ts
var SECRET_HEADER = /authorization|cookie|token|api[-_]?key|secret|signature|session/i;
var PEM_MARK = /-----(?:BEGIN|END) [^-\r\n]*-----/g;
var linesIn2 = (text) => {
  const body = text.replace(PEM_MARK, " ");
  const isKey = body !== text;
  if (!/[\r\n]/.test(text) && (!isKey || /\\[nr]/.test(text))) return [];
  return body.split(isKey ? /\s+/ : /[\r\n]+/).map((line) => line.trim()).filter((line) => line.length >= 8);
};
var linesOf = (value2) => {
  if (/^[A-Za-z]:\\/.test(value2)) return [...new Set(linesIn2(value2))];
  const once = unescaped(value2);
  return [...new Set([value2, once, unescaped(once)].flatMap(linesIn2))];
};
var passwordOfUrl = (value2) => {
  if (!URL.canParse(value2)) return [];
  const { password } = new URL(value2);
  if (password.length < MIN_LENGTH) return [];
  try {
    return [password, decodeURIComponent(password)];
  } catch (error) {
    if (!(error instanceof URIError)) throw error;
    return [];
  }
};
var hideable = (value2) => {
  if (typeof value2 !== "string" || value2.length < MIN_LENGTH || value2.includes(HIDDEN)) return [];
  const lines3 = linesOf(value2);
  if (!value2.includes("://")) return [value2, ...lines3];
  const written4 = urlPasswords(value2).filter((password) => password.length >= MIN_LENGTH);
  return [value2, ...lines3, ...written4, ...passwordOfUrl(value2)];
};
var headerValue = (name2, value2) => {
  const bare = value2.replace(/^\s*(bearer|basic|token)\s+/i, "");
  const cookies = /cookie/i.test(name2) ? value2.split(";").map((pair) => pair.slice(pair.indexOf("=") + 1).trim()) : [];
  return [value2, bare, ...cookies];
};
var fromHeaders = (headers) => Object.entries(headers).flatMap(([name2, value2]) => {
  if (!SECRET_HEADER.test(name2)) return [];
  const values = [value2].flat().filter((one) => typeof one === "string");
  return values.flatMap((one) => headerValue(name2, one));
});
var headerValues = (value2, depth = 0) => {
  if (depth > MAX_NESTING || value2 === null || typeof value2 !== "object") return [];
  return Object.entries(value2).flatMap(([key, child]) => {
    const isHeaders2 = key.toLowerCase() === "headers" && child !== null && typeof child === "object";
    return [...isHeaders2 ? fromHeaders(child) : [], ...headerValues(child, depth + 1)];
  });
};

// src/closing/io/signable.ts
var phaseFolder2 = (root2, phase) => {
  const dir = oneFolder(root2, phase);
  if (!dir || !existsSync12(join21(dir, "scope.md"))) {
    return refuse(`write phases/phase-${phase}-<name>/scope.md first`);
  }
  const long = longDocument(dir);
  if (long !== null) refuse(`${basename5(dir)}/${long} is over 10 MB. Cut it down first`);
  return dir;
};
var docsOf = (root2, phase, quick) => {
  const existing = readText(reviewFile(root2, phase, "docs"));
  const review2 = { phase, kind: "docs" };
  const text = quick ? existing : passedReview(root2, review2);
  if (!quick && text !== null) firstSeen(root2, review2, { text });
  return { existing, hash: text ? sha256(text) : null };
};
var lockable = (root2, phase) => {
  const [issue] = lockIssues(root2, phase);
  if (issue !== void 0) refuse(issue);
  return lockedTests(root2, phase);
};
var proofFor = (root2, phase, sign) => {
  const word2 = (scopeField(scopeText(root2, phase), SCOPE_LINES.proof) ?? "none").toLowerCase();
  if (word2 === "none") return null;
  if (word2 !== "required") refuse('**Proof:** in scope.md must say "required" or "none"');
  try {
    return sign(root2);
  } catch (error) {
    throw error instanceof ProofRefusal ? new Refusal(error.message) : error;
  }
};
var isAllowed2 = (root2, name2) => {
  const provider = loadProviders(root2).providers[name2];
  return provider !== void 0 && allowState(root2, provider, name2) === "allowed";
};
var allowed = (root2, outside3) => {
  const refused5 = outside3.find((o) => o.required && !isAllowed2(root2, o.provider));
  if (refused5) {
    refuse(
      `required outside reviewer ${refused5.provider} is not allowed. The owner runs /phaseproof:allow ${refused5.provider} first`
    );
  }
};
var docsSeen = (root2, phase, reviewers) => {
  if (!reviewers.length) return;
  const judging = { phase, kind: "docs", fingerprint: scopeHash(root2, phase) };
  const [failure2] = judgeOutside(root2, judging, reviewers).failures;
  if (failure2 !== void 0) refuse(failure2);
};
var signable = ({ root: root2, phase, quick }, tools) => {
  const dir = phaseFolder2(root2, phase);
  hostsInPlace(root2, tools.hostProblems);
  const docs = docsOf(root2, phase, quick);
  if (existsSync12(join21(dir, "screens.md"))) passedReview(root2, { phase, kind: "design" });
  const locked = lockable(root2, phase);
  const proof2 = proofFor(root2, phase, tools.signProof);
  const roles2 = rolesInOrder(root2);
  allowed(root2, roles2.outside);
  const docsOutside = roles2.outside.filter((o) => o.role === "doc-reviewer");
  if (!quick) docsSeen(root2, phase, docsOutside);
  return { docs, locked, proof: proof2, roles: roles2, docsOutside };
};

// src/closing/io/union.ts
var UNION = "runs/reviews.jsonl merge=union";
var ROLES_AS_WRITTEN = "runs/roles-applied.jsonl -text";
var OUTSIDE_AS_WRITTEN = ["runs/outside-reviews.jsonl -text", "reviews/phase-*-*.*.md -text"];
var addUnionMerge = (root2) => {
  const attributes = ppPath(root2, ".gitattributes");
  ensureLine(attributes, UNION);
  ensureLine(attributes, ROLES_AS_WRITTEN);
  if (outsideInUse(root2)) {
    for (const line of OUTSIDE_AS_WRITTEN) ensureLine(attributes, line);
  }
  ensureLine(ppPath(root2, ".gitignore"), "cache/");
  ensureLine(ppPath(root2, ".gitignore"), "proof/");
};

// src/closing/io/approve.ts
var changedWithoutReview = (root2, { phase, quick }, { previous, docs }) => {
  const signed = field(previous, "scopeHash");
  if (quick || !signed || scopeMatches(root2, phase, signed)) return;
  if (field(previous, "docsReview") === docs) {
    refuse(`phase ${phase} scope changed since the last approval. Get a fresh docs review first.`);
  }
};
var rolesSigned = (root2, phase, { roles: roles2 }) => {
  if (!roles2.present) return {};
  const table2 = roles2.table.map(({ role: role2, model, effort }) => ({ role: role2, model, effort }));
  return { roles: table2, ...appliedState(root2) };
};
var standing = (root2, { phase, newBase, previous }) => {
  const scopeHashNow = scopeHash(root2, phase) ?? refuse(`the documents of phase ${phase} could not be read`);
  const head = gitHead(root2);
  const base2 = newBase ? head : field(previous, "base") ?? field(previous, "head") ?? head;
  return { scope: scopeHashNow, head, base: base2 };
};
var approvalRecord = (root2, { stamp, lines: lines3, ...at4 }, ready2) => {
  const { scope, head, base: base2 } = at4;
  const { phase, quick } = stamp;
  const hosts2 = installedHosts(root2);
  const { proof: proof2, roles: roles2, docs } = ready2;
  return {
    phase,
    approvedAt: (/* @__PURE__ */ new Date()).toISOString(),
    head,
    base: base2,
    size: quick ? "quick" : "full",
    scopeHash: scope,
    docsReview: docs.hash,
    configHash: configHash(root2),
    ...rolesSigned(root2, phase, ready2),
    ...roles2.outside.length ? { outside: roles2.outside } : {},
    locked: lockedDigests(root2, phase),
    ...proof2 ? { proof: { files: proof2.files, docker: proof2.docker } } : {},
    ...hosts2.length ? { hosts: hosts2 } : {},
    ...lines3.signed
  };
};
var unblock = (root2, phase) => {
  const isBlocked = existsSync13(blockFile(root2, phase));
  if (isBlocked) rmSync4(blockFile(root2, phase));
  return isBlocked;
};
var gitNote = (root2) => {
  if (gitHead(root2) !== null) return null;
  const inRepo = readGit(root2, ["rev-parse", "--is-inside-work-tree"]) === "true";
  const off = 'so the shell guard, the test comparison, the budget and the "code changed after review" check are off';
  return inRepo ? `The repository has no commits yet, ${off}. Commit once and approve again.` : `This project is not a git repository, ${off}. Run git init, commit once and approve again.`;
};
var opening2 = (root2, { phase, quick, previous, isLost }, { docs, locked }) => {
  const before = field(previous, "locked");
  return {
    noGit: gitNote(root2),
    isLost,
    quick,
    existingDocs: docs.existing,
    allowance: removalAllowance(root2, phase),
    locked,
    wasLocked: before && typeof before === "object" ? Object.keys(before) : []
  };
};
var rolesTold = (root2, { phase, quick }, { roles: roles2, docsOutside }) => {
  if (!roles2.present) return [];
  const signedNow = roles2.outside.filter(
    (o) => !quick || o.role !== "doc-reviewer"
  );
  return roleNotes({
    quick,
    table: roles2.table,
    used: quick ? null : appliedFor(root2, "doc-reviewer", phase),
    described: signedNow.map((o) => describeOutside(root2, o)),
    docsOutside
  });
};
var told = (root2, stamp, ready2) => [
  ...openingNotes(opening2(root2, stamp, ready2)),
  ...rolesTold(root2, stamp, ready2),
  ...planNotes({
    config: loadConfig(root2),
    runs: gateRuns(root2, stamp.phase),
    budget: scopeBudget(root2, stamp.phase)
  })
];
var approvePhase = ({ root: root2, current }, args, tools) => {
  const options = approveOptions(args, current);
  const { phase } = options;
  const isLost = existsSync13(approvalFile(root2, phase)) && !loadApproval(root2, phase);
  const previous = isLost ? null : readJson(approvalFile(root2, phase), null);
  const stamp = { ...options, previous, isLost };
  const ready2 = signable({ root: root2, ...options }, tools);
  changedWithoutReview(root2, options, { previous, docs: ready2.docs.hash });
  const at4 = standing(root2, stamp);
  const before = { stamp, ...at4, lines: signedLines(root2, { phase, base: at4.base }) };
  addUnionMerge(root2);
  writeJson(approvalFile(root2, phase), approvalRecord(root2, before, ready2));
  const cleared = unblock(root2, phase) ? " Block cleared." : "";
  const notes = [...told(root2, stamp, ready2), ...before.lines.notes].map((note2) => ` ${note2}`);
  tools.out(`phase ${phase} approved. Code is open for this phase.${cleared}${notes.join("")}`);
  if (ready2.proof) tools.out(proofNote(ready2.proof));
};

// src/closing/io/checks.ts
var checkResults = (root2, phase) => {
  const commands = [...loadConfig(root2).checks, ...gateRuns(root2, phase)];
  if (!commands.length) {
    refuse(
      'no checks configured. Add commands to "checks" in .phaseproof/config.json, or to **Gate runs:** in the phase scope'
    );
  }
  const results = runChecks(root2, commands);
  const base2 = baseOf(readJson(approvalFile(root2, phase), null));
  const fingerprint = base2 ? codeFingerprint(root2, base2) : null;
  writeJson(runFile(root2, phase), {
    phase,
    ranAt: (/* @__PURE__ */ new Date()).toISOString(),
    head: gitHead(root2),
    results,
    ...fingerprint ? { base: base2, fingerprint } : {}
  });
  return results;
};

// src/closing/io/gate.ts
import { existsSync as existsSync23 } from "node:fs";

// src/closing/dependent-words.ts
var NAMED_IN_A_WARNING = 50;
var warning = (says, paths2) => paths2.length ? [`${says}: ${listed(paths2.map(printable), NAMED_IN_A_WARNING)}`] : [];
var brokenNames = ({ dependents, rulings: rulings2 }) => {
  const { named: named5, found: found2, outside: outside3 } = dependents;
  return [...named5, ...found2, ...outside3].filter(({ id }) => rulings2.get(id) === "broken").map(({ path }) => printable(path));
};
var brokenUnasked = ({ dependents, rulings: rulings2 }) => {
  const { named: named5, found: found2, outside: outside3 } = dependents;
  const asked2 = new Set([...named5, ...found2, ...outside3].map(({ id }) => id));
  return [...rulings2].flatMap(([id, said]) => said === "broken" && !asked2.has(id) ? [id] : []);
};
var judgeDependents = (asked2) => {
  const { dependents, why, rulings: rulings2 } = asked2;
  const unruled = (entries2) => entries2.filter(({ id }) => !rulings2.has(id)).map(({ path }) => path);
  return {
    broken: brokenNames(asked2),
    warnings: [
      ...why === null ? [] : [
        `the changed files were not compared for dependents, because ${notCompared2(why)}. Only the files under **Used by:** were asked about`
      ],
      ...warning("the code review did not rule on these dependent files, so open each one", [
        ...unruled(dependents.named),
        ...unruled(dependents.found)
      ]),
      ...warning(
        "changed outside **Touches:** with no ruling from the code review",
        unruled(dependents.outside)
      ),
      ...warning(
        "the code review says broken for an entry that is not on the list now, so read its line under Dependents",
        brokenUnasked(asked2)
      )
    ]
  };
};
var brokenDependent = (names2) => `the code review says ${names2.join(", ")} is broken. Fix it, and if **Touches:** does not cover it, the owner adds it to scope.md and approves again; then get a new code review`;

// src/closing/gate-words.ts
var damagedApproval = (phase) => `.phaseproof/approvals/phase-${phase}.json cannot be read. The owner puts it back as it was, or approves again and has only later changes compared`;
var staleScope2 = (phase, { locked, sim: sim2 }) => {
  if (locked.length) {
    return `locked test ${listed(locked)} changed since phase ${phase} was approved. The owner restores it, or approves again`;
  }
  return sim2.length ? `${listed(sim2)} under sim/ changed since phase ${phase} was approved with proof required. The owner looks at the change and approves again` : `phase ${phase} scope changed since approval (scope.md, tasks.md, screens.md or the list of locked tests). Review it and approve again`;
};
var facts = (found2) => listed(found2.map((fact) => `${fact.source}:${fact.line}`));
var brokenFact = (broken2, judged3) => {
  const named5 = judged3?.broken.length ? facts(judged3.broken) : broken2.map((id) => `[${id}]`).join(", ");
  return `the code review says bound fact ${named5} is broken. Fix the code, or, if the scope meant to change that rule, update the fact; then get a new code review`;
};
var MAX_WARNINGS = 50;
var capped = (all) => all.length > MAX_WARNINGS ? [...all.slice(0, MAX_WARNINGS), `and ${all.length - MAX_WARNINGS} more`] : all;
var uncompared = (why) => `tests were not compared: ${why}`;
var testLines = (tests, phase) => {
  if (!tests) return [];
  if ("unverifiable" in tests) {
    const commit = tests.unverifiable.slice(0, 12);
    return [
      uncompared(
        `the approval's base commit ${commit} is gone (rebase or gc). /phaseproof:approve ${phase} --new-base records a new one`
      )
    ];
  }
  if ("unchecked" in tests) return [uncompared(tests.unchecked)];
  return capped([
    ...tests.removed.map(
      (file) => `possible deleted test: ${file} (restore it, stage a move with git add -A, or have the owner list it under **Removes tests:**)`
    ),
    ...tests.skipped.map(({ file, line }) => `possible skip or focus added in ${file}: ${line}`),
    ...tests.incomplete ? ["the skip check could not read every test diff"] : []
  ]);
};
var noBaseForTests = (isInGit2) => uncompared(
  isInGit2 ? "this phase was approved before the repository had any history" : "this project is not a git repository"
);
var testsFailed = (error) => uncompared(String(error instanceof Error ? error.message : void 0));
var SHOWN_FRESH = 10;
var freshLines = (fresh) => {
  const more = fresh.length - SHOWN_FRESH;
  const shown5 = fresh.slice(0, SHOWN_FRESH).map((file) => `untracked file that appeared after the code review: ${file}`);
  return more > 0 ? [...shown5, `and ${more} more untracked files that appeared after the code review`] : shown5;
};
var factLines = (judged3) => [
  ...judged3?.outdated.length ? [
    `the code review says bound fact ${facts(judged3.outdated)} is outdated. Update it in its file`
  ] : [],
  ...judged3?.unruled.length ? [
    `the code review did not rule on bound fact ${facts(judged3.unruled)}, which covers the changed code, so it is not marked checked`
  ] : []
];
var gateWarnings = (found2) => {
  const { phase, changed: changed3, drift, outside: outside3, over, judged: judged3, dependents = [], tests } = found2;
  return [
    ...changed3.length ? [
      `scenarios changed as listed under **Changes behaviour:** (${listed(changed3)}). Read the proof report before trusting this gate: .phaseproof/proof/phase-${phase}/index.html`
    ] : [],
    ...drift.warning ? [drift.warning] : [],
    ...outside3,
    ...freshLines(drift.fresh),
    ...over ? [
      `this phase changed ${over}. Split the rest into the next phase, or the owner raises the budget and approves again`
    ] : [],
    ...factLines(judged3),
    ...dependents,
    ...tests
  ];
};

// src/closing/io/dependents.ts
var NOTHING2 = { broken: [], warnings: [] };
var unread2 = (error) => {
  const { why, fix } = whatFailed(error);
  return `the files that depend on this change could not be worked out, because ${why}. ${fix}, then run the gate again`;
};
var dependentsJudged = ({ root: root2, approval }, { code, first: first2 }) => {
  const signed = parseApproval(approval);
  if (!signed || !hasScopeLines(signed)) return NOTHING2;
  const phased = phaseDependents(
    { root: root2, approval: signed },
    listSince(root2, findPhaseBase(root2, signed))
  );
  if (phased.state === "failed") refuse(unread2(phased.error));
  const isFetched = first2?.ok === true && first2.via === "fetched";
  return judgeDependents({
    dependents: phased.dependents,
    why: phased.state === "named" ? phased.why : null,
    rulings: dependentRulings(isFetched ? null : code)
  });
};

// src/proof/io/command.ts
import { join as join61 } from "node:path";

// src/sim/io/environment/diagnostics.ts
import { existsSync as existsSync14, statfsSync } from "node:fs";
import { join as join23 } from "node:path";

// src/sim/io/environment/manifest.ts
import { readFileSync as readFileSync8 } from "node:fs";
import { join as join22 } from "node:path";
var loadManifest = (root2) => {
  const read3 = attempt(() => readFileSync8(join22(root2, MANIFEST), "utf8"));
  if (!read3.ok) {
    throw new ManifestError(
      `${MANIFEST} was not found. Run phaseproof sim init to write a first one`,
      { cause: read3.error }
    );
  }
  const parsed2 = attempt(() => parseJson(read3.value));
  if (!parsed2.ok) {
    const why = parsed2.error instanceof Error ? parsed2.error.message : String(parsed2.error);
    throw new ManifestError(`${MANIFEST} is not valid JSON (${why})`, { cause: parsed2.error });
  }
  const manifest = parsed2.value;
  if (isManifest(manifest)) return manifest;
  throw new ManifestError(formatProblems(checkManifest(manifest)));
};

// src/sim/io/environment/project.ts
import { realpathSync as realpathSync4 } from "node:fs";
var projectName = (root2) => `pp-sim-${sha256(realpathSync4(root2)).slice(0, 8)}`;

// src/sim/io/environment/diagnostics.ts
var MIN_DISK = 5 * 1024 ** 3;
var ASK_TIMEOUT_MS = 2e4;
var archIssues = (docker, images) => {
  const info = docker.sync(["info", "--format", "{{.Architecture}}"]);
  const chip = chipName(info.stdout.trim());
  return [...new Set(images)].flatMap((image) => {
    const result = docker.sync(["image", "inspect", "--format", "{{.Architecture}}", image]);
    const built2 = result.stdout.trim();
    if (result.status !== 0 || !chip || built2 === chip) return [];
    return [
      `${image} is built for ${built2}, this machine runs ${chip}: it runs under emulation or may crash-loop`
    ];
  });
};
var composeVersion = (docker) => {
  const result = docker.sync(["compose", "version", "--short"], ASK_TIMEOUT_MS);
  return composeDiagnostic(result.status === 0, result.stdout.trim().replace(/^v/, ""));
};
var diskDiagnostics = (root2) => {
  const free = statfsSync(root2);
  if (free.bavail * free.bsize >= MIN_DISK) return [];
  return [warn2(`less than 5 GB of disk is free in ${root2}; images and volumes need room`)];
};
var simImages = ({ root: root2, docker }) => {
  const listed9 = attempt(() => {
    const compose = { root: root2, project: projectName(root2) };
    return docker.sync(composeArgs(compose, loadManifest(root2), ["config", "--images"]));
  });
  if (!listed9.ok) {
    const problem3 = warn2(`${MANIFEST} has problems; sim up will say which`);
    return { problems: [problem3], images: [PROBE_IMAGE] };
  }
  if (listed9.value.status !== 0) return { problems: [], images: [PROBE_IMAGE] };
  const images = listed9.value.stdout.split("\n").map((line) => line.trim());
  return { problems: [], images: [PROBE_IMAGE, ...images.filter(Boolean)] };
};
var look = (looking, found2) => {
  const { root: root2, docker } = looking;
  const server = docker.sync(["version", "--format", "{{.Server.Version}}"], ASK_TIMEOUT_MS);
  if (server.status !== 0) {
    found2.push(
      warn2(
        "Docker is installed but the daemon is not answering, so sim up cannot run. Start Docker Desktop or the docker service"
      )
    );
    return;
  }
  found2.push(ok2(`Docker daemon ${server.stdout.trim()}`));
  found2.push(composeVersion(docker));
  found2.push(...diskDiagnostics(root2));
  const { problems, images } = simImages(looking);
  found2.push(...problems);
  found2.push(...archIssues(docker, images).map(warn2));
};
var dockerDiagnostics = (looking) => {
  if (!existsSync14(join23(looking.root, MANIFEST))) return [];
  const found2 = [];
  try {
    look(looking, found2);
  } catch (error) {
    if (!(error instanceof DockerError)) throw error;
    found2.push(warn2(error.message));
  }
  return found2;
};

// src/sim/io/environment/docker.ts
import { spawnSync as spawnSync8 } from "node:child_process";

// src/sim/io/environment/program.ts
import { spawn as spawn2 } from "node:child_process";
var KILL_AFTER_MS = 2e3;
var SETTLE_AFTER_EXIT_MS = 1500;
var DEFAULT_TIMEOUT_MS = 6e5;
var killTree2 = (child, signal) => {
  attempt(() => {
    if (process.platform === "win32" || child.pid === void 0) child.kill(signal);
    else process.kill(-child.pid, signal);
  });
};
var output = () => {
  const parts = [];
  const sofar = { length: 0 };
  return {
    add: (chunk) => {
      const text = String(chunk);
      parts.push(text);
      setField(sofar, "length", sofar.length + text.length);
      return sofar.length;
    },
    text: () => parts.join("")
  };
};
var stopRunning = ({ child, killed }) => {
  killed.abort();
  killTree2(child, "SIGTERM");
  setTimeout(() => killTree2(child, "SIGKILL"), KILL_AFTER_MS).unref();
};
var cutFor = (running, reason2) => {
  setField(running.stopped, "cut", reason2);
  stopRunning(running);
};
var answer3 = (running, code) => {
  const { cut } = running.stopped;
  const stdout = running.stdout.text();
  const stderr = running.stderr.text();
  return { status: code ?? 1, stdout, stderr, ...cut ? { cut } : {} };
};
var listen = (running, options, over) => {
  const { child } = running;
  const maxBytes = options.maxBytes ?? Infinity;
  const timer = setTimeout(
    () => cutFor(running, "timeout"),
    options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  );
  const finish3 = (code) => {
    clearTimeout(timer);
    over(answer3(running, code));
  };
  child.stdout?.on("data", (chunk) => {
    if (running.stdout.add(chunk) > maxBytes) cutFor(running, "too-large");
  });
  child.stderr?.on("data", (chunk) => running.stderr.add(chunk));
  child.on("error", (error) => {
    if (child.pid !== void 0) return;
    clearTimeout(timer);
    const { stdout, stderr } = running;
    over({ status: 1, stdout: stdout.text(), stderr: stderr.text() + error.message });
  });
  child.on("close", finish3);
  child.on("exit", (code) => {
    if (running.killed.signal.aborted) {
      setTimeout(() => finish3(code), SETTLE_AFTER_EXIT_MS).unref();
    }
  });
};
var runProgram = (path, args, options) => new Promise((over) => {
  const child = spawn2(path, args, {
    cwd: options.cwd,
    env: options.env,
    windowsHide: true,
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"]
  });
  const running = {
    child,
    stdout: output(),
    stderr: output(),
    stopped: {},
    killed: new AbortController()
  };
  const abort = () => stopRunning(running);
  listen(running, options, (result) => {
    options.signal?.removeEventListener("abort", abort);
    over(result);
  });
  if (options.signal?.aborted) abort();
  else options.signal?.addEventListener("abort", abort, { once: true });
});

// src/sim/io/environment/docker.ts
var SYNC_TIMEOUT_MS = 6e4;
var MAX_SYNC_BYTES = 64 * 1024 * 1024;
var programOf2 = ({ root: root2, pinned, fake }) => {
  if (fake) return "docker";
  const path = pinned ?? resolveProgram(root2, "docker");
  if (!path) {
    throw new DockerError(
      "docker was not found on PATH. phaseproof drives the docker command and installs nothing: install Docker, then run this again"
    );
  }
  if (/\.(cmd|bat)$/i.test(path)) {
    throw new DockerError(
      `${path} is a .cmd or .bat file, which phaseproof does not run. Put docker.exe on PATH`
    );
  }
  return path;
};
var killGroup = (pid) => {
  attempt(() => process.kill(-pid, "SIGKILL"));
};
var spawnAndWait = ({ root: root2 }, call3) => {
  const options = {
    cwd: root2,
    encoding: "utf8",
    timeout: call3.timeoutMs,
    maxBuffer: MAX_SYNC_BYTES,
    windowsHide: true,
    detached: process.platform !== "win32"
  };
  return spawnSync8(call3.path, call3.args, options);
};
var textOf = (result) => ({
  status: result.status ?? 1,
  stdout: result.stdout ?? "",
  stderr: result.stderr ?? (result.error ? result.error.message : "")
});
var syncCall = (setup, args, timeoutMs) => {
  const result = spawnAndWait(setup, { path: programOf2(setup), args, timeoutMs });
  const isCut = Boolean(result.error || result.signal);
  if (result.pid && process.platform !== "win32" && isCut) killGroup(result.pid);
  return textOf(result);
};
var startCall = async (setup, args, options) => {
  if (setup.fake) return setup.fake.run(args, options);
  const signal = options.signal ?? setup.stopper.signal();
  return runProgram(programOf2(setup), args, { cwd: setup.root, ...options, signal });
};
var createDocker = (setup) => ({
  program: () => programOf2(setup),
  sync: (args, timeoutMs = SYNC_TIMEOUT_MS) => setup.fake ? setup.fake.sync(args) : syncCall(setup, args, timeoutMs),
  run: (args, options = {}) => setup.stopper.track(startCall(setup, args, options))
});

// src/sim/io/environment/overlay.ts
import { join as join24 } from "node:path";
var TIMEOUT_MS = 6e4;
var isServices = (value2) => isRecord(value2) && Object.values(value2).every(isRecord);
var servicesOf = (text) => {
  const model = parseJson(text);
  const services = isRecord(model) ? model["services"] ?? {} : void 0;
  if (isServices(services)) return services;
  throw new Error("docker compose printed a model with no readable services");
};
var mergedModel = ({ root: root2, docker }, files) => {
  const listed9 = files.flatMap((file) => ["-f", join24(root2, file)]);
  const asked2 = ["compose", "-p", projectName(root2), "--project-directory", root2, ...listed9];
  const result = docker.sync([...asked2, "config", "--format", "json"], TIMEOUT_MS);
  if (result.status !== 0) {
    const why = tail2(result.stderr, 1);
    throw new Error(`docker compose could not read ${files.join(", ")}: ${why}`);
  }
  return servicesOf(result.stdout);
};

// src/sim/io/environment/stopper.ts
var sleep2 = (ms) => new Promise((done) => setTimeout(done, ms));
var SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"];
var EXIT = { SIGINT: 130, SIGHUP: 129, SIGTERM: 143 };
var ORDER = ["keys", "abort", "faults", "stamp", "teardown", "worktree"];
var SETTLE_MS = 5e3;
var SWEEP_MS = 1500;
var wait = (ms) => new Promise((done) => setTimeout(done, ms));
var whenAborted = (signal) => new Promise((done) => signal.addEventListener("abort", () => done(), { once: true }));
var runEach = async (steps, signal) => {
  const results = [];
  for (const step7 of [...steps]) {
    try {
      results.push({ ok: true, value: await step7(signal) });
    } catch (error) {
      results.push({ ok: false, error });
    }
  }
  return results;
};
var leftBy = (results) => results.reduce((sum, result) => sum + (result.ok ? Number(result.value) || 0 : 1), 0);
var cleanUp = async (state, signal) => {
  const left = [];
  for (const phase of ORDER) {
    await runEach(state.steps[phase], signal);
    if (phase === "abort") {
      await Promise.race([Promise.allSettled([...state.inflight]), wait(SETTLE_MS)]);
    }
    if (phase === "teardown") {
      await wait(SWEEP_MS);
      left.push(leftBy(await runEach(state.steps.teardown, signal)));
    }
  }
  return left.reduce((sum, count3) => sum + count3, 0);
};
var tellWhatIsLeft = (left) => {
  const text = left ? `interrupted: ${left} container${left === 1 ? "" : "s"} of the simulation could not be removed. Run phaseproof sim down
` : "interrupted: what was started has been removed\n";
  attempt(() => process.stderr.write(text));
};
var createState = (exit) => ({
  steps: {
    keys: /* @__PURE__ */ new Set(),
    abort: /* @__PURE__ */ new Set(),
    faults: /* @__PURE__ */ new Set(),
    stamp: /* @__PURE__ */ new Set(),
    teardown: /* @__PURE__ */ new Set(),
    worktree: /* @__PURE__ */ new Set()
  },
  inflight: /* @__PURE__ */ new Set(),
  stop: new AbortController(),
  spent: new AbortController(),
  exit
});
var listening = (handler) => ({
  listen: () => {
    for (const signal of SIGNALS) {
      if (!process.listeners(signal).includes(handler)) process.on(signal, handler);
    }
  },
  unlisten: () => {
    for (const signal of SIGNALS) process.off(signal, handler);
  }
});
var signalHandling = (state) => {
  const handle = async (signal) => {
    if (state.stop.signal.aborted) return;
    state.stop.abort();
    const left = await cleanUp(state, signal);
    if (signal !== "SIGHUP") tellWhatIsLeft(left);
    state.exit(EXIT[signal] ?? 143);
    state.spent.abort();
    listeners.unlisten();
  };
  const listeners = listening(handle);
  return listeners;
};
var registering = (state, listeners) => (phase, step7) => {
  state.steps[phase].add(step7);
  listeners.listen();
  return () => {
    state.steps[phase].delete(step7);
    setImmediate(() => {
      const isIdle = ORDER.every((name2) => state.steps[name2].size === 0);
      if (!state.stop.signal.aborted && isIdle) listeners.unlisten();
    });
  };
};
var createStopper = (exit) => {
  const state = createState(exit);
  const isStopping = () => state.stop.signal.aborted && !state.spent.signal.aborted;
  const settle = async (value2) => {
    const settled = await value2;
    if (isStopping()) await whenAborted(state.spent.signal);
    return settled;
  };
  return {
    on: registering(state, signalHandling(state)),
    track: (promise) => {
      state.inflight.add(promise);
      const done = () => state.inflight.delete(promise);
      promise.then(done, done);
      return promise;
    },
    signal: () => state.stop.signal,
    isStopping,
    isSpent: () => state.spent.signal.aborted,
    settle,
    checkpoint: () => settle(new Promise((done) => setImmediate(done)))
  };
};

// src/sim/io/environment/inspect.ts
import { lstatSync as lstatSync9, realpathSync as realpathSync5 } from "node:fs";
import { isAbsolute as isAbsolute6, join as join25, relative as relative3, sep as sep3 } from "node:path";
var must = ({ docker }, args) => {
  const first2 = docker.sync(args);
  if (first2.status === 0) return first2;
  const again = docker.sync(args);
  if (again.status === 0) return again;
  throw new DockerError(
    `docker ${args.slice(0, 2).join(" ")} did not finish (exit ${again.status}): ` + tail2(again.stderr, 2)
  );
};
var listed5 = (text) => {
  const answer5 = parseJson(text || "[]");
  if (Array.isArray(answer5)) return answer5;
  throw new DockerError("docker did not answer with a list");
};
var lines = (text) => text.split("\n").filter(Boolean);
var containerIds = (machine2, project) => lines(must(machine2, ["ps", "-a", "-q", "--filter", projectFilter(project)]).stdout);
var inspect = (machine2, ids) => ids.length ? listed5(must(machine2, ["inspect", ...ids]).stdout) : [];
var networkOf = (machine2, project) => {
  const args = ["network", "inspect", sealedNetwork(project)];
  const result = machine2.docker.sync(args);
  if (result.status === 0) return listed5(result.stdout)[0];
  if (/no such network|network .* not found/i.test(result.stderr)) return null;
  return listed5(must(machine2, args).stdout)[0];
};
var hasLink = (base2, parts) => parts.some((_, index) => lstatSync9(join25(base2, ...parts.slice(0, index + 1))).isSymbolicLink());
var isCleanBind = (root2, source) => {
  const looked = attempt(() => {
    for (const base2 of [root2, realpathSync5(root2)]) {
      const inside2 = relative3(base2, String(source));
      const parts = inside2.split(sep3);
      if (inside2.startsWith("..") || isAbsolute6(inside2) || parts[0] !== "sim") continue;
      return !hasLink(base2, parts);
    }
    return false;
  });
  return looked.ok && typeof source === "string" && looked.value;
};
var volumesOf = (machine2, containers) => {
  const mounts = containers.flatMap((container) => listOf2(at(container, "Mounts")));
  const volumes = mounts.filter((mount) => at(mount, "Type") === "volume");
  const names2 = [...new Set(volumes.map((mount) => String(at(mount, "Name"))))];
  if (!names2.length) return {};
  const found2 = listed5(must(machine2, ["volume", "inspect", ...names2]).stdout);
  return Object.fromEntries(found2.map((volume) => [String(at(volume, "Name")), volume]));
};
var imageOf = (machine2, id) => {
  const read3 = attempt(() => listed5(machine2.docker.sync(["image", "inspect", id]).stdout)[0]);
  return read3.ok ? read3.value : void 0;
};
var imagesOf = (machine2, containers) => {
  const ids = containers.map((container) => at(container, "Image")).filter(Boolean);
  const unique = [...new Set(ids.map(String))];
  return Object.fromEntries(unique.map((id) => [id, imageOf(machine2, id)]));
};
var judgeNow = (machine2, project, door) => {
  const containers = inspect(machine2, containerIds(machine2, project));
  const volumes = volumesOf(machine2, containers);
  const images = imagesOf(machine2, containers);
  const seal = judgeSeal({
    containers,
    network: networkOf(machine2, project),
    project,
    door,
    images,
    volumes,
    isCleanBind: (source) => Boolean(machine2.root) && isCleanBind(machine2.root, source)
  });
  return { raw: containers, ...seal };
};

// src/sim/io/environment/probe.ts
var TIMEOUT_MS2 = 9e4;
var runProbe = async (docker, target) => {
  const { project, hostPort, doorPort } = target;
  const args = [
    ...["run", "--rm", "--name", probeName(project), "--network", sealedNetwork(project)],
    ...["--add-host", "host.docker.internal:host-gateway", "--entrypoint", "sh"],
    ...[PROBE_IMAGE, "-c", PROBE_SCRIPT, "sh", String(hostPort), String(doorPort)]
  ];
  const result = await docker.run(args, { timeoutMs: TIMEOUT_MS2 });
  const error = result.status === 0 ? null : tail2(result.stderr, 5);
  return { results: readProbe(result.stdout), error };
};

// src/sim/io/environment/records.ts
import { readdirSync as readdirSync6, rmSync as rmSync5 } from "node:fs";
import { join as join26 } from "node:path";
var recordFile2 = (root2) => ppPath(root2, "runs", `phase-${currentPhase(root2)}-sim.json`);
var composeFile = (root2) => ppPath(root2, "cache", `phase-${currentPhase(root2)}-sim.compose.json`);
var faultFile = (root2) => ppPath(root2, "runs", "sim-faults.json");
var removeComposeFiles = (root2) => {
  const folder = ppPath(root2, "cache");
  const names2 = readOrDefault(() => readdirSync6(folder), []);
  for (const name2 of names2.filter((one) => /^phase-.*-sim\.compose\.json$/.test(one))) {
    rmSync5(join26(folder, name2), { force: true });
  }
};
var activeFaults = (root2) => {
  const list = readJson(faultFile(root2), []);
  return Array.isArray(list) ? list : [];
};
var savedRecord = (root2, fallback) => readJson(recordFile2(root2), fallback);
var markInterrupted = (root2, run3) => {
  const saved2 = savedRecord(root2, null);
  if (!isRecord(saved2) || !run3 || saved2["run"] !== run3) return;
  writeJson(recordFile2(root2), { ...saved2, interrupted: (/* @__PURE__ */ new Date()).toISOString() });
};
var noteAfter = (machine2, project) => {
  const { root: root2 } = machine2;
  const services = inspect(machine2, containerIds(machine2, project)).map((container) => ({
    service: serviceOf(container),
    state: at(container, "State", "Status"),
    health: at(container, "State", "Health", "Status") ?? null
  }));
  const after = { at: (/* @__PURE__ */ new Date()).toISOString(), services, faults: activeFaults(root2).length };
  const saved2 = savedRecord(root2, {});
  writeJson(recordFile2(root2), { ...isRecord(saved2) ? saved2 : {}, after });
  return after;
};

// src/sim/io/environment/status.ts
import { existsSync as existsSync15 } from "node:fs";

// src/sim/environment/status.ts
var faultText = (fault3) => {
  if (fault3 === null) throw new TypeError("the record of active faults holds an empty entry");
  const target = at(fault3, "service") ?? `the ${at(fault3, "api")} mock`;
  const since = `since ${at(fault3, "since")}, scenario ${at(fault3, "scenario") || "none"}`;
  return `${at(fault3, "action")} ${target} (${since})`;
};
var isWhole2 = (service) => {
  const health = at(service, "health");
  if ((health ?? at(service, "state")) === "healthy") return true;
  return at(service, "state") === "exited" && health === null;
};
var wholeText = (after) => {
  const listed9 = at(after, "services");
  if (!Array.isArray(listed9)) throw new TypeError("the record names no services");
  const services = listed9;
  const bad3 = services.filter((service) => !isWhole2(service));
  const named5 = bad3.map(
    (service) => `${at(service, "service")} (${at(service, "health") ?? at(service, "state")})`
  );
  const health = bad3.length ? `NOT healthy: ${named5.join(", ")}` : "all healthy";
  const faults = at(after, "faults");
  return `at the end of the last run: ${services.length} services, ${health}; ` + (faults ? `${faults} faults still active` : "no active faults");
};
var sealText = (saved2) => {
  const reasons = listOf2(at(saved2, "reasons"));
  const why = reasons.length ? `: ${reasons.join("; ")}` : "";
  return `last run: ${at(saved2, "sealed") ? "sealed" : "not sealed"} at ${at(saved2, "at")}${why}`;
};
var lastRunText = (saved2) => {
  const interrupted = isRecord(saved2) ? saved2["interrupted"] : void 0;
  if (interrupted) {
    return `last run: interrupted at ${interrupted}, before it finished; what it left was removed`;
  }
  return saved2 ? sealText(saved2) : "no run is recorded";
};
var stateText = (container) => {
  const health = at(container, "State", "Health");
  if (health) return ` (${at(health, "Status")})`;
  if (at(container, "State", "Status") !== "exited") return "";
  return ` (exit ${at(container, "State", "ExitCode")})`;
};
var containerLine = (container) => `  ${serviceOf(container).padEnd(16)} ${at(container, "State", "Status")}${stateText(container)}`;

// src/sim/io/environment/load.ts
var loadOrRefuse = (root2) => {
  try {
    return loadManifest(root2);
  } catch (error) {
    if (error instanceof ManifestError) refuse2(error.message);
    throw error;
  }
};

// src/sim/io/environment/status.ts
var USAGE3 = "usage: phaseproof sim status [--calls <api>]";
var callsAsked = (args) => {
  const calls = args[0] === "--calls" ? args[1] : null;
  if (args.length && (args[0] !== "--calls" || !calls || args.length > 2)) refuse2(USAGE3);
  return calls ?? null;
};
var stoppedStatus = (status3, calls) => {
  const { machine: machine2, out, project, saved: saved2 } = status3;
  if (existsSync15(composeFile(machine2.root))) {
    out(
      "a compose model from an earlier run is still on disk (for an online run it holds the keys your environment gave the app); phaseproof sim down removes it"
    );
  }
  out(`no simulation is running (compose project ${project})`);
  out(lastRunText(saved2));
  const after = at(saved2, "after");
  if (after) out(wholeText(after));
  if (calls) refuse2(`the mock for ${calls} is not running`);
};
var networkText = (status3) => {
  const { machine: machine2, project, manifest, saved: saved2 } = status3;
  const seal = judgeNow(machine2, project, doorSpec(manifest.door));
  if (seal.sealed && at(saved2, "sealed")) {
    const probed = Object.values(fieldsOf(at(saved2, "probe"))).length;
    return `network: sealed (checked ${at(saved2, "at")}, probe ${probed ? "passed" : "not recorded"})`;
  }
  const why = seal.sealed ? ": no passing seal check is recorded for this run" : `: ${seal.reasons.map(reasonText).join("; ")}`;
  return `network: not sealed${why}`;
};
var mockBox = ({ manifest, live }, api) => {
  const mocks = manifest.mocks ?? {};
  const mock = mocks[api];
  const box = mock && live.find((container) => serviceOf(container) === mock.service);
  if (box) return box;
  return refuse2(
    `${api} is not a mocked API of this simulation (mocks: ${Object.keys(mocks).join(", ") || "none"}), or its container is not running`
  );
};
var journalOf = (status3, api) => {
  const box = mockBox(status3, api);
  const url = `http://localhost:${status3.manifest.mocks?.[api]?.port}/__admin/requests`;
  const result = status3.machine.docker.sync(["exec", String(at(box, "Id")), "curl", "-s", url]);
  try {
    return parseJournal(result.stdout);
  } catch (error) {
    const said = error ? tail2(result.stderr || result.stdout, 2) : "";
    return refuse2(`the ${api} mock did not return its request journal (${said})`);
  }
};
var runningStatus = (status3, calls) => {
  const { out, project, live, faults } = status3;
  out(`compose project ${project}`);
  for (const container of live) out(containerLine(container));
  out(networkText(status3));
  if (!faults.length) out("faults: none active");
  if (!calls) return;
  const seen = journalOf(status3, calls);
  out(`${calls}: ${seen.length} request${seen.length === 1 ? "" : "s"}`);
  for (const { method, url, status: code } of seen) out(`  ${method} ${url} -> ${code}`);
};
var simStatus = (machine2, args, out) => {
  const manifest = loadOrRefuse(machine2.root);
  const project = projectName(machine2.root);
  const calls = callsAsked(args);
  const live = inspect(machine2, containerIds(machine2, project));
  const saved2 = readJson(recordFile2(machine2.root), null);
  const faults = activeFaults(machine2.root);
  if (faults.length) {
    const listed9 = faults.map((fault3) => `  ${faultText(fault3)}`).join("\n");
    out(
      `ACTIVE FAULTS (a run was cut off before it could undo them; phaseproof sim down clears them):
${listed9}`
    );
  }
  const status3 = { machine: machine2, out, manifest, project, saved: saved2, live, faults };
  if (live.length) runningStatus(status3, calls);
  else stoppedStatus(status3, calls);
};

// src/sim/io/environment/teardown.ts
import { rmSync as rmSync6 } from "node:fs";
var removeAll = (machine2, project, { list, remove: remove4 }) => {
  const asked2 = [...list, "-q", "--filter", projectFilter(project)];
  const found2 = lines(must(machine2, asked2).stdout);
  if (found2.length) machine2.docker.sync([...remove4, ...found2]);
  return found2.length;
};
var teardown = (machine2, project) => {
  machine2.docker.sync(["rm", "-f", "-v", probeName(project)]);
  rmSync6(faultFile(machine2.root), { force: true });
  removeComposeFiles(machine2.root);
  const each = (kind) => removeAll(machine2, project, kind);
  const containers = each({ list: ["ps", "-a"], remove: ["rm", "-f", "-v"] });
  const networks = each({ list: ["network", "ls"], remove: ["network", "rm"] });
  const volumes = each({ list: ["volume", "ls"], remove: ["volume", "rm"] });
  return { containers, networks, volumes };
};
var plural2 = (count3, word2) => `${count3} ${word2}${count3 === 1 ? "" : "s"}`;
var simDown = (machine2, out) => {
  const project = projectName(machine2.root);
  try {
    const removed = teardown(machine2, project);
    const left = containerIds(machine2, project).length;
    if (left) {
      refuse2(
        `${plural2(left, "container")} of ${project} could not be removed. Look at docker ps -a --filter ${projectFilter(project)}`
      );
    }
    out(
      `sim down: removed ${plural2(removed.containers, "container")}, ${plural2(removed.networks, "network")} and ${plural2(removed.volumes, "volume")} of ${project}`
    );
  } catch (error) {
    if (error instanceof DockerError) refuse2(error.message);
    throw error;
  }
};

// src/sim/io/environment/up.ts
import { randomBytes } from "node:crypto";

// src/sim/io/environment/up-context.ts
var fail = (up2, message3) => {
  const { machine: machine2, project, journal } = up2;
  up2.abort.abort();
  const removed = teardown(machine2, project);
  const left = containerIds(machine2, project).length;
  const { reasons } = journal.record();
  journal.save({ reasons: reasons.length ? reasons : [message3] });
  const after = left ? `${left} containers could not be removed. Run phaseproof sim down.` : `Everything was removed (${removed.containers} containers, ${removed.networks} networks, ${removed.volumes} volumes).`;
  return refuse2(`${message3}
${after}`);
};

// src/sim/io/environment/up-create.ts
var CREATE_TIMEOUT_MS = 9e5;
var createContainers = async (up2, file) => {
  const { machine: machine2, project, abort } = up2;
  const { root: root2, docker, stopper } = machine2;
  up2.out(
    "creating the containers: images are pulled and built now, with the network on, and nothing runs yet"
  );
  const args = renderedArgs({ root: root2, project }, file, ["create", "--build"]);
  const options = { timeoutMs: CREATE_TIMEOUT_MS, signal: abort.signal };
  const created = await stopper.settle(docker.run(args, options));
  if (created.status === 0) return;
  fail(up2, `docker compose could not create the simulation:
${tail2(created.stderr, 15)}`);
};
var noteSeal = (up2, seal) => {
  const reasons = seal.reasons.map(reasonText);
  up2.journal.note({
    created: seal.sealed ? seal.containers.length : 0,
    containers: seal.containers,
    reasons
  });
  if (!seal.sealed && !up2.options.online) {
    const listed9 = reasons.map((reason2) => `  ${reason2}`).join("\n");
    fail(up2, `not sealed, and nothing was started:
${listed9}`);
  }
};
var sealBeforeStart = (up2) => {
  const seal = judgeNow(up2.machine, up2.project, up2.door);
  noteSeal(up2, seal);
  if (up2.options.online) {
    up2.journal.note({
      reasons: ["the network is on (--online), so this simulation is not sealed"]
    });
  } else {
    up2.out(
      `inspected ${seal.containers.length} containers before starting: every field checked against what phaseproof allows`
    );
  }
  const images = seal.raw.map((container) => at(container, "Config", "Image")).filter(Boolean);
  for (const text of archIssues(up2.machine.docker, images.map(String))) up2.out(`warning: ${text}`);
};

// src/sim/io/environment/up-finish.ts
var findDoor = (up2) => {
  const { machine: machine2, project, manifest, door } = up2;
  const live = inspect(machine2, containerIds(machine2, project));
  const box = live.find((container) => serviceOf(container) === DOOR);
  const hostOf2 = (port) => {
    const bindings = at(box, "NetworkSettings", "Ports", `${port}/tcp`);
    return at(listOf2(bindings)[0], "HostPort");
  };
  const hostPort = hostOf2(door.ports[0]);
  if (!hostPort) fail(up2, "the door has no published port, so the host has no way in");
  const ways = Object.entries(manifest.door).map(([service, port]) => [service, hostOf2(port)]);
  return { count: live.length, door: Object.fromEntries(ways), hostPort };
};
var proveSeal = async (up2, hostPort) => {
  const { machine: machine2, project, door, journal } = up2;
  const target = { project, hostPort, doorPort: door.ports[0] };
  const probe2 = await machine2.stopper.settle(runProbe(machine2.docker, target));
  journal.note({ probe: probe2.results });
  const leaks = probeProblems(probe2);
  if (leaks.length) fail(up2, `not sealed: ${leaks.join("; ")}.`);
  const again = judgeNow(machine2, project, door);
  const beforeStart = journal.record().created ?? 0;
  const afterHealthy = again.sealed ? again.containers.length : 0;
  journal.note({ inspections: { beforeStart, afterHealthy } });
  if (!again.sealed) {
    const listed9 = again.reasons.map((reason2) => `  ${reasonText(reason2)}`).join("\n");
    fail(
      up2,
      "not sealed after the services were healthy (something changed while they started):\n" + listed9
    );
  }
  journal.note({ sealed: true, reasons: [] });
};
var announce = (up2, running, startedAt) => {
  const { manifest, options, out } = up2;
  const seconds2 = Math.round((Date.now() - startedAt) / 1e3);
  const services = Object.keys(manifest.services).length;
  out(`sim up: ${running.count} containers running, ${services} services healthy in ${seconds2} s`);
  out(
    options.online ? `network: ON. ${WARNING}` : "network: sealed (every container inspected before it started; probe: https, dns, host, door all blocked)"
  );
  for (const service of Object.keys(manifest.door)) {
    out(`door: ${service} http://127.0.0.1:${running.door[service]}`);
  }
};

// src/sim/io/environment/up-model.ts
import { mkdirSync as mkdirSync5, rmSync as rmSync7, writeFileSync as writeFileSync3 } from "node:fs";
import { dirname as dirname7 } from "node:path";
var pullProbeImage = async (up2) => {
  const { docker, stopper } = up2.machine;
  if (docker.sync(["image", "inspect", PROBE_IMAGE]).status === 0) return;
  up2.out(`pulling ${PROBE_IMAGE} (the network is on until the containers are created)`);
  const pulled = await stopper.settle(docker.run(["pull", PROBE_IMAGE]));
  if (pulled.status !== 0) fail(up2, `could not pull ${PROBE_IMAGE}: ${tail2(pulled.stderr, 3)}`);
};
var modelOf = (text) => {
  const model = parseJson(text);
  if (isRecord(model)) return model;
  throw new TypeError("docker compose printed no model");
};
var withoutPorts = (model) => {
  if (!isRecord(model["services"])) return model;
  const services = Object.entries(model["services"]).map(([name2, service]) => {
    if (name2 === DOOR || !isRecord(service)) return [name2, service];
    const kept2 = Object.entries(service).filter(([key]) => key !== "ports");
    return [name2, Object.fromEntries(kept2)];
  });
  return { ...model, services: Object.fromEntries(services) };
};
var renderModel = async (up2) => {
  const { machine: machine2, manifest, project, abort, options } = up2;
  const { root: root2, docker, stopper } = machine2;
  const args = composeArgs({ root: root2, project }, manifest, ["config", "--format", "json"]);
  const result = await stopper.settle(docker.run(args, { signal: abort.signal }));
  if (result.status !== 0) {
    fail(up2, `docker compose could not read the compose files:
${tail2(result.stderr, 10)}`);
  }
  const model = modelOf(result.stdout);
  if (at(fieldsOf(model["services"]), DOOR, "build")) {
    fail(
      up2,
      "the door has a build section in the compose files, so it would be an image built here and not the pinned one. Remove it from the overlay or the project compose file"
    );
  }
  return withoutPorts(options.rewrite ? options.rewrite(model) : model);
};
var writeModel = (root2, model) => {
  const file = composeFile(root2);
  ensureLine(ppPath(root2, ".gitignore"), "cache/");
  mkdirSync5(dirname7(file), { recursive: true });
  rmSync7(file, { force: true });
  writeFileSync3(file, `${JSON.stringify(model)}
`, { mode: 384 });
  return file;
};

// src/sim/io/environment/up-record.ts
var openJournal = (root2, project, run3) => {
  const first2 = {
    run: run3,
    phase: currentPhase(root2),
    project,
    at: (/* @__PURE__ */ new Date()).toISOString(),
    sealed: false,
    network: sealedNetwork(project),
    containers: [],
    reasons: [],
    probe: null
  };
  const facts4 = [];
  const record3 = () => facts4.reduce((all, more) => ({ ...all, ...more }), first2);
  return {
    note: (more) => void facts4.push(more),
    record: record3,
    save: (changes2 = {}) => writeJson(recordFile2(root2), { ...record3(), ...changes2 })
  };
};

// src/sim/environment/readiness.ts
var READY = { kind: "ready" };
var stopped = ({ service, box }, why) => ({
  kind: "fatal",
  service,
  why,
  id: at(box, "Id")
});
var waits = ({ service, box }, state) => ({
  kind: "waiting",
  service,
  state,
  id: at(box, "Id")
});
var jobVerdict = (one) => {
  const state = at(one.box, "State", "Status");
  const code = at(one.box, "State", "ExitCode");
  if (state !== "exited") return waits(one, state);
  return code === 0 ? READY : stopped(one, `exited with code ${code}`);
};
var serverVerdict = (one) => {
  const state = at(one.box, "State", "Status");
  if (state === "exited" || state === "dead") {
    return stopped(one, `stopped with exit code ${at(one.box, "State", "ExitCode")}`);
  }
  if (!at(one.box, "State", "Health")) {
    if (state !== "running") return waits(one, state);
    return stopped(
      one,
      "has no health check in its compose definition, but sim.json says it has one"
    );
  }
  const health = at(one.box, "State", "Health", "Status");
  return health === "healthy" ? READY : waits(one, health);
};
var verdictOf2 = (one) => {
  if (!one.box) return stopped(one, "was not created by docker compose");
  return one.health === "exit0" ? jobVerdict(one) : serverVerdict(one);
};
var readiness = (manifest, containers) => {
  const boxes = new Map(containers.map((box) => [serviceOf(box), box]));
  const listed9 = Object.entries(manifest.services).map(([service, v]) => [service, v.health]);
  const verdicts = [...listed9, [DOOR, "healthcheck"]].map(
    ([service = "", health]) => verdictOf2({ service, health, box: boxes.get(service) })
  );
  return {
    fatal: verdicts.find((verdict) => verdict.kind === "fatal") ?? null,
    waiting: verdicts.find((verdict) => verdict.kind === "waiting") ?? null
  };
};

// src/sim/io/environment/up-start.ts
var POLL_MS = 1e3;
var startContainers = (up2, file) => {
  const { machine: machine2, project, abort, seconds: seconds2 } = up2;
  const args = renderedArgs({ root: machine2.root, project }, file, ["start"]);
  const answers = [];
  const options = { timeoutMs: seconds2 * 1e3, signal: abort.signal };
  void machine2.docker.run(args, options).then((result) => answers.push(result));
  return { answers, deadline: Date.now() + seconds2 * 1e3 };
};
var startProblem = ({ answers }, waiting2) => {
  const [started] = answers;
  if (!started?.status) return null;
  const why = `could not be started: ${tail2(started.stderr, 5)}`;
  return { service: waiting2?.service ?? "the simulation", why, id: waiting2?.id };
};
var problemIn = (up2, waited, { fatal, waiting: waiting2 }) => {
  const found2 = fatal ?? startProblem(waited, waiting2);
  if (found2) return found2;
  if (!waiting2 || Date.now() <= waited.deadline) return null;
  const why = `was still ${waiting2.state} after ${up2.seconds} seconds`;
  return { service: waiting2.service, why, id: waiting2.id };
};
var giveUp = (up2, { service, why, id }) => {
  const logs = id ? up2.machine.docker.sync(["logs", "--tail", "20", String(id)]) : { stdout: "", stderr: "" };
  const last = tail2(`${logs.stdout}
${logs.stderr}`, 20);
  return fail(up2, `service ${service} ${why}.
last 20 log lines of ${service}:
${last}`);
};
var startAndWait = async (up2, file) => {
  const { machine: machine2, project, manifest } = up2;
  const waited = startContainers(up2, file);
  const printed2 = [];
  for (; ; ) {
    const state = readiness(manifest, inspect(machine2, containerIds(machine2, project)));
    const problem3 = problemIn(up2, waited, state);
    if (problem3) giveUp(up2, problem3);
    if (!state.waiting) return;
    const line = `waiting on ${state.waiting.service} (${state.waiting.state})`;
    if (line !== printed2.at(-1)) {
      printed2.push(line);
      up2.out(line);
    }
    await machine2.stopper.settle(sleep2(POLL_MS));
  }
};

// src/sim/io/environment/up.ts
var DAEMON_TIMEOUT_MS = 3e4;
var DEFAULT_SECONDS2 = 120;
var requireDaemon = ({ docker }) => {
  try {
    const daemon = docker.sync(["version", "--format", "{{.Server.Version}}"], DAEMON_TIMEOUT_MS);
    if (daemon.status !== 0) {
      refuse2(
        "Docker is installed but the daemon is not answering. Start Docker Desktop or the docker service, then run this again"
      );
    }
  } catch (error) {
    if (error instanceof DockerError) refuse2(error.message);
    throw error;
  }
};
var prepare2 = (machine2, out, options) => {
  const manifest = loadOrRefuse(machine2.root);
  const project = projectName(machine2.root);
  requireDaemon(machine2);
  if (containerIds(machine2, project).length) {
    refuse2(
      `a simulation of this project already exists (compose project ${project}). Run phaseproof sim down first`
    );
  }
  removeComposeFiles(machine2.root);
  const run3 = options.run ?? `up-${randomBytes(4).toString("hex")}`;
  const journal = openJournal(machine2.root, project, run3);
  journal.save();
  return {
    machine: machine2,
    out,
    options,
    manifest,
    project,
    door: doorSpec(manifest.door),
    seconds: Math.round(manifest.timeoutSeconds ?? DEFAULT_SECONDS2),
    abort: new AbortController(),
    journal
  };
};
var registerCleanup = ({ machine: machine2, project, abort, journal }) => {
  const { root: root2, stopper } = machine2;
  const { run: run3 } = journal.record();
  const undo2 = [
    stopper.on("keys", () => removeComposeFiles(root2)),
    stopper.on("abort", () => abort.abort()),
    stopper.on("stamp", () => markInterrupted(root2, run3)),
    stopper.on("teardown", () => {
      teardown(machine2, project);
      return containerIds(machine2, project).length;
    })
  ];
  return () => {
    for (const takeBack of undo2) takeBack();
  };
};
var bringUp = async (up2, startedAt) => {
  await pullProbeImage(up2);
  const rendered = await renderModel(up2);
  const file = writeModel(up2.machine.root, rendered);
  await createContainers(up2, file);
  sealBeforeStart(up2);
  await startAndWait(up2, file);
  const running = findDoor(up2);
  if (!up2.options.online) await proveSeal(up2, running.hostPort);
  up2.journal.save();
  announce(up2, running, startedAt);
  const { project, manifest } = up2;
  const { door } = running;
  return { project, file, rendered, manifest, door, probe: up2.journal.record().probe };
};
var simUp = async (machine2, out, options = {}) => {
  const up2 = prepare2(machine2, out, options);
  const startedAt = Date.now();
  const stop2 = registerCleanup(up2);
  try {
    return await bringUp(up2, startedAt);
  } catch (error) {
    await machine2.stopper.checkpoint();
    if (error instanceof DockerError) fail(up2, error.message);
    if (!(error instanceof SimRefusal)) teardown(machine2, up2.project);
    throw error;
  } finally {
    await machine2.stopper.checkpoint();
    stop2();
    await machine2.stopper.checkpoint();
  }
};

// src/sim/io/environment/init.ts
import { existsSync as existsSync16, mkdirSync as mkdirSync7, readFileSync as readFileSync9, writeFileSync as writeFileSync5 } from "node:fs";
import { basename as basename6, dirname as dirname8, join as join28 } from "node:path";

// src/sim/environment/init-mocks.ts
var MOCK_PORT = 8080;
var serviceOf2 = (api) => `mock-${api}`;
var addressOf2 = (api) => `http://${serviceOf2(api)}:${MOCK_PORT}`;
var mockEntry = ({ api, spec, service, envKey }) => ({
  service: serviceOf2(api),
  port: MOCK_PORT,
  spec,
  ...service ? { env: { [service]: envKey } } : {}
});
var mockService = (api) => ({
  image: MOCK_IMAGE,
  volumes: [`./sim/mocks/${api}:/home/wiremock:ro`],
  healthcheck: {
    test: ["CMD", "curl", "-sf", `http://localhost:${MOCK_PORT}/__admin/health`],
    interval: "3s",
    timeout: "3s",
    retries: 20
  },
  networks: ["sealed"]
});
var told2 = (entry2, { api, envKey }) => {
  const environment = propertyOf(entry2, "environment");
  return {
    ...entry2,
    environment: {
      ...isRecord(environment) ? environment : {},
      [String(envKey)]: addressOf2(api)
    },
    depends_on: { [serviceOf2(api)]: { condition: "service_healthy" } }
  };
};
var withMock = (overlay, mock) => {
  const added2 = { ...overlay, [serviceOf2(mock.api)]: mockService(mock.api) };
  const { service } = mock;
  if (!service || !Object.hasOwn(added2, service)) return added2;
  return { ...added2, [service]: { ...told2(added2[service] ?? {}, mock) } };
};
var handNote = (overlay, { api, service }, file) => {
  if (!service || Object.hasOwn(overlay, service)) return [];
  return [
    `${service} is not a service of ${file ?? "the simulation"}: point it at ${addressOf2(api)} by hand`
  ];
};

// src/sim/environment/init-files.ts
var HEAD = "# Written by phaseproof sim init. Every service sits on the sealed (internal) network; the door is the one way in.\n# phaseproof removes the published ports of every other service when it reads this file together with the compose file of the project.\n";
var nameOf2 = (folder) => folder.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sim";
var doorService = (door) => {
  const spec = doorSpec(door);
  return {
    image: spec.image,
    entrypoint: spec.entrypoint,
    environment: { DOOR_CONF: spec.conf },
    ports: spec.ports.map((port) => `127.0.0.1::${port}`),
    healthcheck: spec.health,
    networks: ["sealed", "front"]
  };
};
var manifestOf = ({ folder, file, services, door, mocks }) => {
  const entries2 = Object.fromEntries(mocks.map((mock) => [mock.api, mockEntry(mock)]));
  return {
    version: 1,
    name: nameOf2(folder),
    ...file ? { compose: [file] } : {},
    overlay: OVERLAY,
    services,
    door,
    ...mocks.length ? { mocks: entries2 } : {}
  };
};
var overlayText = ({ overlay, door }) => {
  const services = { ...overlay, door: doorService(door) };
  const networks = { sealed: { internal: true }, front: {} };
  return `${HEAD}${yamlOf({ services, networks })}`;
};
var manifestText = prettyManifest;
var unmockedNotes = (entries2, mocks) => entries2.filter((entry2) => propertyOf(entry2, "kind") === "outside API").map((entry2) => propertyOf(entry2, "name")).filter((name2) => !mocks.some((mock) => mock.api === name2)).map(
  (name2) => `${name2} is an outside API with no mock yet: phaseproof sim init --mock ${name2}=<openapi file>@<service>.<ENV_KEY> on a fresh sim/, or add a stub folder by hand`
);

// src/sim/environment/infra.json
var infra_default = {
  mongodb: { image: "mongo:7.0.25", health: ["CMD", "mongosh", "--quiet", "--eval", "db.adminCommand('ping').ok"] },
  redis: { image: "redis:7.4.12-alpine", health: ["CMD", "redis-cli", "ping"] },
  postgres: { image: "postgres:17.12-alpine", env: { POSTGRES_PASSWORD: "sim" }, health: ["CMD-SHELL", "pg_isready -U postgres"] },
  rabbitmq: { image: "rabbitmq:4.3.8-alpine", health: ["CMD", "rabbitmq-diagnostics", "-q", "ping"] },
  kafka: { image: "redpandadata/redpanda:v24.3.18", command: ["redpanda", "start", "--mode=dev-container", "--smp=1", "--memory=512M", "--reserve-memory=0M", "--overprovisioned", "--kafka-addr=internal://0.0.0.0:9092", "--advertise-kafka-addr=internal://kafka:9092"], health: ["CMD-SHELL", "rpk cluster health | grep -q 'Healthy:.*true'"] }
};

// src/sim/environment/init-services.ts
var healthOf = (service) => {
  if (propertyOf(service, "healthcheck")) return "healthcheck";
  return propertyOf(service, "restart") === "no" ? "exit0" : void 0;
};
var publishedOf = (service) => {
  const ports = propertyOf(service, "ports") ?? [];
  if (!Array.isArray(ports)) throw new TypeError("a service of the compose file has no port list");
  return ports.find((port) => propertyOf(port, "published"));
};
var neededBy = (model) => new Set(
  model.flatMap(([, service]) => {
    if (service === null) throw new TypeError("the compose file holds an empty service");
    return Object.keys(propertyOf(service, "depends_on") ?? {});
  })
);
var fromCompose = (model, file) => {
  const listed9 = Object.entries(model);
  const needed2 = neededBy(listed9);
  return {
    services: listed9.map(([name2, service]) => {
      const health = healthOf(service);
      return [name2, health ? { health } : {}];
    }),
    overlay: listed9.map(([name2]) => [name2, { networks: ["sealed"] }]),
    // A service another one needs is not a way in.
    door: listed9.flatMap(([name2, service]) => {
      const published = publishedOf(service);
      if (!published || needed2.has(name2)) return [];
      return [[name2, Number(propertyOf(published, "target"))]];
    }),
    notes: listed9.filter(([, service]) => !healthOf(service)).map(
      ([name2]) => `${name2} has no health check in ${file}: add one there, or set services.${name2}.health in sim.json`
    )
  };
};
var KEPT = /* @__PURE__ */ new Set(["database", "cache", "queue"]);
var imageOf2 = (name2) => Object.hasOwn(infra_default, String(name2)) ? propertyOf(infra_default, String(name2)) : void 0;
var infraService = (image) => {
  const command3 = propertyOf(image, "command");
  const environment = propertyOf(image, "env");
  const healthcheck = {
    test: propertyOf(image, "health"),
    interval: "3s",
    timeout: "5s",
    retries: 20
  };
  return {
    image: propertyOf(image, "image"),
    ...command3 ? { command: command3 } : {},
    ...isRecord(environment) ? { environment } : {},
    healthcheck,
    networks: ["sealed"]
  };
};
var fromStack = (entries2) => {
  const wanted = entries2.filter((entry2) => KEPT.has(propertyOf(entry2, "kind")));
  const names2 = wanted.map((entry2) => String(propertyOf(entry2, "name")));
  const known = names2.flatMap((name2) => {
    const image = imageOf2(name2);
    return image ? [[name2, image]] : [];
  });
  return {
    services: known.map(([name2]) => [name2, { health: "healthcheck" }]),
    overlay: known.map(([name2, image]) => [name2, infraService(image)]),
    door: [],
    notes: names2.filter((name2) => !imageOf2(name2)).map(
      (name2) => `no image is known for ${name2}: add its service to ${OVERLAY} and sim.json by hand`
    )
  };
};

// src/sim/io/scenarios/stubs.ts
import { mkdirSync as mkdirSync6, writeFileSync as writeFileSync4 } from "node:fs";
import { join as join27 } from "node:path";
var writeStubs = (dir, stubs, names2 = []) => {
  const target = join27(dir, "mappings");
  mkdirSync6(target, { recursive: true });
  for (const stub of stubs) {
    const text = JSON.stringify(redact(stub.mapping, names2));
    writeFileSync4(join27(target, stub.file), `${text}
`);
  }
  return stubs.length;
};

// src/sim/io/environment/init.ts
var COMPOSE_FILES = ["docker-compose.yml", "docker-compose.yaml", "compose.yml", "compose.yaml"];
var readStack = (root2) => {
  const stack2 = readJson(ppPath(root2, "stack.json"), null);
  const entries2 = propertyOf(stack2, "entries");
  if (!Array.isArray(entries2)) {
    return refuseInit(
      ".phaseproof/stack.json was not found. Run phaseproof stack first, so init knows what the project talks to"
    );
  }
  return { entries: entries2, candidates: propertyOf(stack2, "candidates") ?? [] };
};
var secretNames = ({ candidates }) => {
  if (!Array.isArray(candidates)) throw new TypeError("the stack scan lists no candidates");
  return candidates.map((candidate) => {
    const key = propertyOf(candidate, "key");
    if (typeof key !== "string") throw new TypeError("the stack scan lists a key with no name");
    return key;
  });
};
var composeModel = ({ root: root2, docker }, file) => {
  const args = ["compose", "--project-directory", root2, "-f", join28(root2, file)];
  const result = docker.sync([...args, "config", "--format", "json"]);
  if (result.status !== 0) {
    refuseInit(
      `docker could not read ${file}: ${result.stderr.trim().split("\n").slice(-3).join(" ")}. Fix that file, or start Docker if it is not running`
    );
  }
  const services = propertyOf(parseJson(result.stdout), "services") ?? {};
  return isRecord(services) ? services : {};
};
var stubsOf = (root2, { api, spec }) => {
  const file = join28(root2, spec);
  if (!existsSync16(file) || spec.split(/[\\/]/).includes("..")) {
    refuseInit(`the spec ${spec} for ${api} is not a file inside the project`);
  }
  try {
    return stubsFromSpec(parseSpec(readFileSync9(file, "utf8")));
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new InitRefusal(`cannot read ${spec}: ${why}`, { cause: error });
  }
};
var addMock = (setup, stack2, file) => (sofar, mock) => {
  const stubs = stubsOf(setup.root, mock);
  if (!stubs.length) {
    refuseInit(`${mock.spec} lists no operations, so there is nothing to mock for ${mock.api}`);
  }
  const overlay = withMock(asServices(sofar.overlay), mock);
  const notes = [...sofar.notes, ...handNote(overlay, mock, file)];
  writeStubs(join28(setup.root, "sim", "mocks", mock.api), stubs, secretNames(stack2));
  const services = { ...sofar.services, [`mock-${mock.api}`]: { health: "healthcheck" } };
  return { services, overlay, notes };
};
var asServices = (overlay) => Object.fromEntries(
  Object.entries(overlay).map(([name2, service]) => [name2, isRecord(service) ? service : {}])
);
var draw = (setup, stack2, mocks) => {
  const { root: root2 } = setup;
  const file = COMPOSE_FILES.find((name2) => existsSync16(join28(root2, name2)));
  const drafted = file ? fromCompose(composeModel(setup, file), file) : fromStack(stack2.entries);
  const first2 = {
    services: Object.fromEntries(drafted.services),
    overlay: Object.fromEntries(drafted.overlay),
    notes: drafted.notes
  };
  const mocked2 = mocks.reduce(addMock(setup, stack2, file), first2);
  const door = Object.fromEntries(drafted.door);
  const noDoor = "no service publishes a port, so door is empty: name the service and port the host should reach in sim.json";
  const notes = [
    ...mocked2.notes,
    ...unmockedNotes(stack2.entries, mocks),
    ...Object.keys(door).length ? [] : [noDoor]
  ];
  return { ...mocked2, folder: basename6(root2), file, door, mocks, notes };
};
var write = ({ root: root2 }, drawn, out) => {
  const manifest = manifestOf(drawn);
  mkdirSync7(dirname8(join28(root2, OVERLAY)), { recursive: true });
  writeFileSync5(join28(root2, OVERLAY), overlayText(drawn));
  writeFileSync5(join28(root2, MANIFEST), manifestText(manifest));
  const apis = drawn.mocks.map((mock) => mock.api).join(", sim/mocks/");
  const stubs = drawn.mocks.length ? ` and stubs under sim/mocks/${apis}` : "";
  out(`wrote ${MANIFEST}, ${OVERLAY}${stubs}`);
  for (const note2 of drawn.notes) out(`  note: ${note2}`);
  const problems = checkManifest(manifest);
  if (problems.length) out(`${formatProblems(problems)}
sim up refuses until these are fixed.`);
  else out("next: read sim/, then run phaseproof sim up");
};
var initSim = (setup, args, out) => {
  const closed2 = closedState(setup.root);
  if (closed2) return closed2;
  if (existsSync16(join28(setup.root, "sim"))) {
    refuseInit(
      "sim/ already exists, so nothing was written. Init never overwrites it; remove the folder first if you want a fresh start"
    );
  }
  const stack2 = readStack(setup.root);
  write(setup, draw(setup, stack2, parseMocks(args)), out);
  return null;
};

// src/sim/io/environment/online.ts
import { createInterface } from "node:readline/promises";
var askYes = async () => {
  const question = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^yes$/i.test((await question.question("Type yes to start: ")).trim());
  } finally {
    question.close();
  }
};
var onlineSetup = async (root2, out, io = {}) => {
  if (!(io.terminal ?? (() => false))()) {
    throw new SimRefusal("--online needs a terminal: the owner types it");
  }
  const manifest = loadOrRefuse(root2);
  const addresses = addressesFrom(manifest, io.env ?? process.env);
  out("sim --online: the mocks are off and the network is on. The app is configured to call:");
  for (const [api, address] of Object.entries(addresses)) out(`  ${api}  ${address}`);
  out(`${WARNING}. Nothing limits them to the addresses above.`);
  out(
    "The run is recorded as not sealed and is never proof. Requests carry the keys your environment gives the app."
  );
  if (!await (io.confirm ?? askYes)()) throw new SimRefusal("not confirmed, nothing was started");
  return { addresses, rewrite: (model) => onlineModel(model, addresses, manifest) };
};

// src/sim/io/scenarios/load.ts
import { lstatSync as lstatSync10, readdirSync as readdirSync7, readFileSync as readFileSync10 } from "node:fs";
import { join as join29 } from "node:path";
var namesIn = (root2) => {
  const read3 = attempt(() => readdirSync7(join29(root2, SCENARIOS)));
  const names2 = read3.ok ? read3.value : [];
  return names2.filter((name2) => name2.endsWith(".json")).sort();
};
var parsed = (path, file) => {
  const text = readFileSync10(path, "utf8");
  try {
    return parseJson(text);
  } catch (error) {
    const why = error instanceof RangeError ? "is nested too deeply" : "is not valid JSON";
    throw new ScenarioError(`${file}: file: ${why}`, { cause: error });
  }
};
var load = (root2, file, listed9) => {
  const rel = `${SCENARIOS}/${file}`;
  const name2 = file.slice(0, -".json".length);
  const path = join29(root2, rel);
  const stats = lstatSync10(path);
  if (!stats.isFile() || stats.size > LIMITS.bytes) {
    throw new ScenarioError(
      `${rel}: file: must be a plain file of at most ${LIMITS.bytes / 1024} KB`
    );
  }
  if (!NAME3.test(name2)) {
    throw new ScenarioError(`${rel}: file: the name must be lower-case letters, digits and "-"`);
  }
  const scenario = parsed(path, rel);
  const problems = checkScenario(scenario, listed9);
  if (problems.length || !isRecord(scenario)) {
    throw new ScenarioError(formatScenarioProblems(rel, problems));
  }
  return { name: name2, file: rel, scenario };
};
var outcomeOf2 = (root2, file, listed9) => {
  try {
    return { kind: "loaded", found: load(root2, file, listed9) };
  } catch (error) {
    if (error instanceof ScenarioError) return { kind: "refused", line: error.message };
    const why = error instanceof RangeError ? "is nested too deeply" : "cannot be read";
    return { kind: "refused", line: `${SCENARIOS}/${file}: file: ${why}` };
  }
};
var loadScenarios = (root2, manifest) => {
  const listed9 = {
    door: manifest.door ?? {},
    mocks: manifest.mocks ?? {},
    services: manifest.services ?? {},
    browser: manifest.browser
  };
  const names2 = namesIn(root2);
  if (names2.length > LIMITS.files) {
    throw new ScenarioError(`${SCENARIOS}: files: more than ${LIMITS.files} scenarios`);
  }
  const outcomes = names2.map((file) => outcomeOf2(root2, file, listed9));
  const lines3 = outcomes.flatMap((outcome2) => outcome2.kind === "refused" ? [outcome2.line] : []);
  if (lines3.length) throw new ScenarioError(lines3.join("\n"));
  return outcomes.flatMap((outcome2) => outcome2.kind === "loaded" ? [outcome2.found] : []);
};

// src/sim/io/browser/collect.ts
import { lstatSync as lstatSync12, mkdirSync as mkdirSync8, readFileSync as readFileSync11 } from "node:fs";
import { join as join31 } from "node:path";

// src/sim/io/browser/files.ts
import { createHash as createHash2 } from "node:crypto";
import {
  closeSync as closeSync3,
  constants as constants4,
  lstatSync as lstatSync11,
  openSync as openSync3,
  readdirSync as readdirSync8,
  readSync as readSync2,
  rmSync as rmSync8,
  writeSync as writeSync2
} from "node:fs";
import { join as join30 } from "node:path";
var CHUNK = 1024 * 1024;
function* chunks(file) {
  const buffer = Buffer.alloc(CHUNK);
  for (; ; ) {
    const read3 = readSync2(file, buffer, 0, buffer.length, null);
    if (read3 <= 0) return;
    yield buffer.subarray(0, read3);
  }
}
var feed = (hash2, file) => {
  for (const chunk of chunks(file)) hash2.update(chunk);
};
var hashFile = (path) => {
  const hash2 = createHash2("sha256");
  const file = openSync3(path, "r");
  try {
    feed(hash2, file);
  } finally {
    closeSync3(file);
  }
  return hash2.digest("hex");
};
var writeTo = (to, source) => {
  const hash2 = createHash2("sha256");
  const target = openSync3(to, "wx");
  try {
    const sizes = Array.from(chunks(source), (chunk) => {
      hash2.update(chunk);
      writeSync2(target, chunk, 0, chunk.length);
      return chunk.length;
    });
    const size = sizes.reduce((total, each) => total + each, 0);
    return { size, sha256: hash2.digest("hex") };
  } finally {
    closeSync3(target);
  }
};
var copyHashed = (from, to) => {
  const source = openSync3(from, constants4.O_RDONLY | (constants4.O_NOFOLLOW ?? 0));
  try {
    rmSync8(to, { force: true });
    return writeTo(to, source);
  } finally {
    closeSync3(source);
  }
};
var statOf = (path) => {
  const read3 = attempt(() => lstatSync11(path));
  return read3.ok ? read3.value : null;
};
var entryAt = (root2, path, depth) => {
  const stats = statOf(join30(root2, path));
  if (!stats || stats.isSymbolicLink()) return { kind: "skipped" };
  if (stats.isDirectory() && depth < EVIDENCE_LIMITS.depth) {
    return { kind: "folder", folder: [path, depth + 1] };
  }
  if (!stats.isFile()) return { kind: "skipped" };
  return { kind: "file", file: { path, size: stats.size } };
};
var byPath = (a, b) => {
  if (a.path === b.path) return 0;
  return a.path < b.path ? -1 : 1;
};
var namesIn2 = (folder) => {
  const read3 = attempt(() => readdirSync8(folder).sort());
  return read3.ok ? read3.value : [];
};
var walk3 = (root2) => {
  const found2 = [];
  const todo = [["", 0]];
  while (todo.length) {
    const [folder, depth] = todo.pop() ?? ["", 0];
    for (const name2 of namesIn2(join30(root2, folder))) {
      if (found2.length >= EVIDENCE_LIMITS.entries) {
        throw new EvidenceError(`the browser left more than ${EVIDENCE_LIMITS.entries} files`);
      }
      const entry2 = entryAt(root2, folder ? `${folder}/${name2}` : name2, depth);
      if (entry2.kind === "folder") todo.push(entry2.folder);
      if (entry2.kind === "file") found2.push(entry2.file);
    }
  }
  return [...found2].sort(byPath);
};

// src/sim/io/browser/collect.ts
var indexText = (raw) => {
  const path = join31(raw, "shots", "index.json");
  try {
    const stats = lstatSync12(path);
    if (!stats.isFile() || stats.size > EVIDENCE_LIMITS.index) {
      throw new EvidenceError(`shots/index.json is larger than ${EVIDENCE_LIMITS.index / 1024} KB`);
    }
    return readFileSync11(path, "utf8");
  } catch (error) {
    if (error instanceof EvidenceError) throw error;
    return null;
  }
};
var readShots = (raw) => {
  const text = indexText(raw);
  if (text === null) return [];
  try {
    return checkShots(parseJson(text));
  } catch (error) {
    if (error instanceof EvidenceError) throw error;
    throw new EvidenceError("shots/index.json is not valid JSON", { cause: error });
  }
};
var checkSize2 = ({ sizes }, { kind, name: name2, from }) => {
  const size = sizes.get(from);
  if (size === void 0) {
    throw new EvidenceError(
      `${from} is missing, or is a link and not a file, so the ${kind} "${name2}" cannot be kept`
    );
  }
  if (size > EVIDENCE_LIMITS.file) {
    throw new EvidenceError(
      `${from} is larger than ${EVIDENCE_LIMITS.file / 1024 ** 3} GB, so the ${kind} "${name2}" cannot be kept`
    );
  }
};
var copied = (copy, wanted, file) => {
  try {
    return copyHashed(join31(copy.raw, wanted.from), join31(copy.evidence, file));
  } catch (error) {
    throw new EvidenceError(
      `${wanted.from} could not be read as a plain file, so the ${wanted.kind} "${wanted.name}" cannot be kept`,
      { cause: error }
    );
  }
};
var keep = (copy, wanted) => {
  checkSize2(copy, wanted);
  const { kind, name: name2, extra } = wanted;
  const file = keptName(wanted, copy.where);
  mkdirSync8(copy.evidence, { recursive: true });
  const { size, sha256: sha2562 } = copied(copy, wanted, file);
  const large = kind === "video" && size > LARGE_VIDEO ? { large: true } : {};
  const { scenario, step: step7 } = copy.where;
  return { kind, name: name2, scenario, step: step7, file, size, sha256: sha2562, ...large, ...extra };
};
var collect = (raw, evidence2, where3) => {
  const sizes = new Map(walk3(raw).map((found2) => [found2.path, found2.size]));
  const copy = { raw, evidence: evidence2, where: where3, sizes };
  const entries2 = wantedFiles(readShots(raw), [...sizes.keys()], where3).map(
    (wanted) => keep(copy, wanted)
  );
  const first2 = new Map([...entries2].reverse().map((entry2) => [entry2.file, entry2]));
  const twice = entries2.find((entry2) => first2.get(entry2.file) !== entry2);
  if (twice) {
    throw new EvidenceError(
      `two files would be named ${twice.file}: the tests need different names`
    );
  }
  return entries2;
};

// src/sim/io/browser/keep.ts
import { existsSync as existsSync17, lstatSync as lstatSync13, readdirSync as readdirSync9, rmSync as rmSync9 } from "node:fs";
import { join as join32 } from "node:path";

// src/sim/browser/retention.ts
var RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
var isRun = (entry2) => isRecord(entry2) && typeof entry2["run"] === "string" && RUN_ID.test(entry2["run"]);
var listedRuns = (saved2) => {
  const list = saved2 ?? [];
  if (!Array.isArray(list)) throw new TypeError("the list of runs with evidence is not a list");
  return list.filter(isRun);
};
var retain = (runs, { phase, run: run3, protect }) => {
  const all = runs.some((each) => each.run === run3) ? runs : [...runs, { phase, run: run3 }];
  const mine = all.filter((each) => each["phase"] === phase);
  const old = mine.slice(0, Math.max(0, mine.length - KEEP_RUNS)).map((each) => each.run).filter((each) => !protect.includes(each));
  return { list: all.filter((each) => !old.includes(each.run)), old };
};

// src/sim/io/browser/keep.ts
var orderFile = (root2) => ppPath(root2, "runs", "sim-evidence.json");
var remove = (path) => rmSync9(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
var removeCutOff = (root2, { run: run3, cacheDir: cacheDir2, protect = [] }) => {
  const read3 = attempt(() => lstatSync13(cacheDir2).isSymbolicLink() ? [] : readdirSync9(cacheDir2));
  for (const name2 of read3.ok ? read3.value : []) {
    const isKnown = name2 === run3 || protect.includes(name2);
    if (!isKnown && !existsSync17(ppPath(root2, "runs", "sim", `${name2}.json`))) {
      remove(join32(cacheDir2, name2));
    }
  }
};
var keepNewest = (root2, cache) => {
  removeCutOff(root2, cache);
  const { run: run3, cacheDir: cacheDir2, protect = [] } = cache;
  const runs = listedRuns(readJson(orderFile(root2), []));
  const { list, old } = retain(runs, { phase: String(cache.phase), run: run3, protect });
  for (const each of old) remove(join32(cacheDir2, each, "evidence"));
  writeJson(orderFile(root2), list);
  return old;
};

// src/sim/io/scenarios/faults.ts
import { randomUUID as randomUUID2 } from "node:crypto";

// src/sim/scenarios/fault-mapping.ts
var escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
var responseOf = ({ action, status: status3, ms, json }) => {
  if (action === "error") return { status: status3 };
  if (action === "drop") return { fault: "CONNECTION_RESET_BY_PEER" };
  if (action !== "slow") return void 0;
  return {
    status: status3 ?? 200,
    fixedDelayMilliseconds: ms,
    ...json ? { headers: { "Content-Type": "application/json" }, jsonBody: json } : {}
  };
};
var faultMapping = (id, step7) => {
  if (typeof step7.path !== "string") throw new TypeError("a mock fault names no path");
  const method = step7.method ? { method: step7.method } : {};
  return {
    id,
    priority: 1,
    request: { urlPathPattern: `${escaped(step7.path)}(/.*)?`, ...method },
    response: responseOf(step7)
  };
};

// src/sim/io/scenarios/fault-docker.ts
var containerOf = ({ machine: machine2, project }, service) => {
  const filters = [projectFilter(project), `label=com.docker.compose.service=${service}`];
  const args = ["ps", "-a", "-q", ...filters.flatMap((filter) => ["--filter", filter])];
  const ids = lines(machine2.docker.sync(args).stdout);
  return ids.length === 1 ? ids[0] ?? null : null;
};
var askMock = (simulated, { api, method, path, body }) => {
  const mock = simulated.manifest.mocks?.[api];
  const id = mock && containerOf(simulated, mock.service);
  if (!mock || !id) throw new FaultError("mock", `the ${api} mock is not running`);
  const data = body ? ["-H", "Content-Type: application/json", "-d", JSON.stringify(body)] : [];
  const result = simulated.machine.docker.sync([
    ...["exec", id, "curl", "-s", "-o", "/dev/null", "-w", "%{http_code}", "-X", method],
    ...data,
    `http://localhost:${mock.port}/__admin/${path}`
  ]);
  if (result.status === 0) return result.stdout.trim();
  return `curl exit ${result.status}: ${tail2(result.stderr, 1)}`;
};
var networksOf = (simulated, id) => at(inspect(simulated.machine, [id])[0], "NetworkSettings", "Networks");
var aliasesOf = (simulated, id) => {
  const net = sealedNetwork(simulated.project);
  const mine = at(networksOf(simulated, id), net, "Aliases") ?? [];
  const names2 = listOf2(mine).map(String);
  return [...new Set(names2.filter((alias) => alias !== id.slice(0, 12)))];
};
var reconnect = (simulated, to) => {
  const { machine: machine2, manifest, project } = simulated;
  const { service, id, aliases } = to;
  const net = sealedNetwork(project);
  const flags = aliases.flatMap((alias) => ["--alias", alias]);
  const result = machine2.docker.sync(["network", "connect", ...flags, net, id]);
  if (result.status !== 0) {
    const said = tail2(result.stderr, 2);
    return `docker could not connect ${service} to the sealed network: ${said}`;
  }
  const networks = fieldsOf(networksOf(simulated, id));
  const reason2 = reconnectReason({ service, project, networks }, at(networks, net, "Aliases"));
  if (reason2) return reason2;
  const seal = judgeNow(machine2, project, doorSpec(manifest.door));
  if (seal.sealed) return null;
  const why = seal.reasons.map(reasonText).join("; ");
  return `the simulation is not sealed after ${service} was reconnected: ${why}`;
};

// src/sim/io/scenarios/fault-ledger.ts
import { randomUUID } from "node:crypto";
var now = () => (/* @__PURE__ */ new Date()).toISOString();
var opened = ({ id, scenario, action, service, api, since }) => ({
  id,
  scenario,
  action,
  target: service ?? api,
  startedAt: since,
  endedAt: null,
  endedBy: null
});
var createLedger = (root2) => {
  const active = [];
  const log = [];
  const save2 = () => writeJson(faultFile(root2), active);
  const remove4 = (fault3) => {
    active.splice(active.indexOf(fault3), 1);
  };
  return {
    log,
    active: () => active,
    begin: (fault3, scenario) => {
      const entry2 = { ...fault3, id: randomUUID(), since: now(), scenario };
      active.push(entry2);
      log.push(opened(entry2));
      save2();
      return entry2;
    },
    end: (fault3, by) => {
      remove4(fault3);
      save2();
      const at4 = log.findIndex((entry2) => entry2.id === fault3.id);
      const logged = log[at4];
      if (logged) log.splice(at4, 1, { ...logged, endedAt: now(), endedBy: by });
    },
    drop: (fault3) => {
      remove4(fault3);
      log.splice(
        log.findIndex((entry2) => entry2.id === fault3.id),
        1
      );
      save2();
    }
  };
};

// src/sim/io/scenarios/faults.ts
var undoMapping = (run3, { api = "", mapping }) => {
  const code = askMock(run3, { api, method: "DELETE", path: `mappings/${mapping}` });
  if (code === "200" || code === "404") return null;
  return `the ${api} mock did not remove the fault (answered ${code})`;
};
var undoOne = (run3, fault3) => {
  if (fault3.mapping) return undoMapping(run3, fault3);
  const service = String(fault3.service);
  const id = containerOf(run3, service);
  if (!id) return null;
  if (fault3.action === "disconnect") {
    return reconnect(run3, { service, id, aliases: fault3.aliases ?? [] });
  }
  const undo2 = UNDO[fault3.action] ?? "";
  const result = run3.machine.docker.sync(dockerArgs(undo2, id));
  if (result.status === 0) return null;
  return `docker could not ${undo2} ${service}: ${tail2(result.stderr, 2)}`;
};
var undone = (run3, fault3, by) => {
  const bad3 = undoOne(run3, fault3);
  if (bad3) throw new FaultError("undo", bad3);
  run3.ledger.end(fault3, by);
};
var aimAt = (run3, step7) => {
  const service = String(step7.service).trim();
  if (!Object.hasOwn(run3.manifest.services, service)) {
    const named5 = service.slice(0, 60);
    throw new FaultError("service", `${named5} is not a service of this simulation`);
  }
  const id = containerOf(run3, service);
  if (!id) throw new FaultError("service", `${service} has no container`);
  return { service, id };
};
var startOnService = (run3, action, { service, id }) => {
  const cut = action === "disconnect";
  const aliases = cut ? { aliases: aliasesOf(run3, id) } : {};
  const fault3 = run3.ledger.begin({ action, service, ...aliases }, run3.playing());
  const args = cut ? ["network", "disconnect", sealedNetwork(run3.project), id] : dockerArgs(action, id);
  const result = run3.machine.docker.sync(args);
  if (result.status === 0) return;
  run3.ledger.drop(fault3);
  const said = tail2(result.stderr, 2);
  throw new FaultError("docker", `docker could not ${action} ${service}: ${said}`);
};
var onService = (run3, step7) => {
  const aimed = aimAt(run3, step7);
  const { action } = step7;
  const { service } = aimed;
  const was = run3.ledger.active().find((fault3) => fault3.service === service);
  const start4 = startedBy(action);
  if (start4) {
    if (was?.action !== start4) {
      throw new FaultError(
        "order",
        `${action} undoes a ${start4} of the same service made earlier in this run, and there is none`
      );
    }
    undone(run3, was, "step");
    return { action, service };
  }
  if (was) throw new FaultError("order", `${service} already has a ${was.action} fault active`);
  startOnService(run3, action, aimed);
  return { action, service };
};
var onMock = (run3, step7) => {
  const { action, api = "", path } = step7;
  if (action === "restore") {
    const mine = run3.ledger.active().filter((fault4) => fault4.api === step7.api);
    for (const fault4 of [...mine].reverse()) undone(run3, fault4, "step");
    return { action, api: step7.api };
  }
  const id = randomUUID2();
  const mapping = faultMapping(id, step7);
  const fault3 = run3.ledger.begin({ action, api, mapping: id }, run3.playing());
  const code = askMock(run3, { api, method: "POST", path: "mappings", body: mapping });
  if (code !== "201") {
    run3.ledger.drop(fault3);
    throw new FaultError("mock", `the ${api} mock did not accept the fault (answered ${code})`);
  }
  return { action, api, path };
};
var createFaults = ({ machine: machine2, manifest, online }) => {
  const now2 = { scenario: "" };
  const playing = () => now2.scenario;
  const run3 = {
    machine: machine2,
    manifest,
    project: projectName(machine2.root),
    ledger: createLedger(machine2.root),
    playing
  };
  return {
    play: (scenario) => setField(now2, "scenario", scenario),
    playing,
    log: run3.ledger.log,
    active: () => run3.ledger.active().map((fault3) => ({ ...fault3 })),
    apply: (step7) => {
      if (online) {
        throw new FaultError(
          "online",
          "a fault does not run with the network on: the containers are not sealed and the mocks are not in use"
        );
      }
      return step7.service !== void 0 ? onService(run3, step7) : onMock(run3, step7);
    },
    undoAll: (by) => [...run3.ledger.active()].reverse().flatMap((fault3) => {
      const bad3 = undoOne(run3, fault3);
      if (bad3) return [bad3];
      run3.ledger.end(fault3, by);
      return [];
    })
  };
};

// src/sim/io/browser/command.ts
import { lstatSync as lstatSync14, readdirSync as readdirSync10, readFileSync as readFileSync12 } from "node:fs";
import { join as join34 } from "node:path";

// src/sim/io/browser/image.ts
import { copyFileSync, mkdirSync as mkdirSync9, mkdtempSync as mkdtempSync2, rmSync as rmSync10, statfsSync as statfsSync2, writeFileSync as writeFileSync6 } from "node:fs";
import { join as join33 } from "node:path";
var PULL_TIMEOUT_MS = 36e5;
var BUILD_TIMEOUT_MS = 12e5;
var GIGABYTE = 1024 ** 3;
var INSTALL = "RUN npm ci --ignore-scripts --no-audit --no-fund && mkdir -p /out/refs /out/shots && chmod -R 777 /out";
var imagePresent = ({ docker }, ref2) => docker.sync(["image", "inspect", "--format", "{{.Id}}", ref2]).status === 0;
var freeGigabytes = (path) => readOrDefault(() => {
  const stats = statfsSync2(path);
  return Math.floor(stats.bavail * stats.bsize / GIGABYTE);
}, null);
var pullBrowser = async (machine2, version, out) => {
  const { root: root2, docker, stopper } = machine2;
  const ref2 = imageRef(version);
  if (imagePresent(machine2, ref2)) {
    out(`the browser image is already here: ${ref2}`);
    return;
  }
  const free = freeGigabytes(root2);
  const room = free === null ? "" : `, and ${free} GB are free here`;
  out(`pulling ${ref2}: ${pinnedOf(version).size}${room}`);
  const undo2 = stopper.on("abort", () => {
  });
  try {
    const pulled = await stopper.settle(docker.run(["pull", ref2], { timeoutMs: PULL_TIMEOUT_MS }));
    if (pulled.status !== 0) {
      throw new BrowserFail("pull", `could not pull ${ref2}: ${tail2(pulled.stderr, 3)}`);
    }
  } finally {
    undo2();
  }
  out(`pulled ${ref2}`);
};
var makeContext = (root2, base2) => {
  mkdirSync9(ppPath(root2, "cache"), { recursive: true });
  const context = mkdtempSync2(join33(ppPath(root2, "cache"), "browser-build-"));
  try {
    for (const file of ["package.json", "package-lock.json"]) {
      copyFileSync(join33(root2, BROWSER_DIR, file), join33(context, file));
    }
    writeFileSync6(
      join33(context, "Dockerfile"),
      `FROM ${base2}
WORKDIR /work
COPY package.json package-lock.json ./
${INSTALL}
`
    );
  } catch (error) {
    removeContext(context);
    throw error;
  }
  return context;
};
var removeContext = (context) => rmSync10(context, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
var buildIn = async ({ docker }, context, name2) => {
  const built2 = await docker.run(["build", "--pull=false", "-t", name2, context], {
    timeoutMs: BUILD_TIMEOUT_MS
  });
  if (built2.status !== 0) {
    const said = tail2(`${built2.stdout}
${built2.stderr}`, 12);
    throw new BrowserFail(
      "build",
      `the browser image could not be built from ${BROWSER_DIR}/package-lock.json:
${said}`
    );
  }
};
var buildImage = async (machine2, version, project) => {
  const base2 = imageRef(version);
  if (!imagePresent(machine2, base2)) throw new BrowserFail("image", notHere(version));
  const context = makeContext(machine2.root, base2);
  const name2 = `${project}-browser:${version}`;
  try {
    await buildIn(machine2, context, name2);
  } finally {
    removeContext(context);
  }
  const shown5 = machine2.docker.sync(["image", "inspect", "--format", "{{.Id}}", name2]);
  if (shown5.status !== 0 || !shown5.stdout.trim()) {
    throw new BrowserFail("build", "the browser image was built but docker cannot show its id");
  }
  return { ref: base2, name: name2, id: shown5.stdout.trim() };
};

// src/sim/io/browser/command.ts
var REALTIME = /"kind"\s*:\s*"realtime"/;
var MIN_FREE_GB = 8;
var MAX_SCENARIOS = 50;
var MAX_SCENARIO_BYTES = 128 * 1024;
var declared = (root2) => {
  try {
    return browserSpec(loadManifest(root2));
  } catch (error) {
    if (error instanceof ManifestError) throw new SimRefusal(error.message);
    throw error;
  }
};
var specToPull = (root2) => {
  const spec = declared(root2);
  if (!spec || spec.mode !== "container") {
    throw new SimRefusal(
      'sim/sim.json has no "browser" section in container mode, so there is no browser image to pull'
    );
  }
  if (!isPinned2(spec.version)) throw new SimRefusal(unknownVersion(spec.version));
  return spec;
};
var pull = async (machine2, version, out) => {
  try {
    await pullBrowser(machine2, version, out);
  } catch (error) {
    if (error instanceof BrowserFail) throw new SimRefusal(error.message);
    throw error;
  }
};
var simPullBrowser = async (machine2, args, out) => {
  if (args.length > 1 || args[0] !== void 0 && args[0] !== "--check") {
    throw new SimRefusal("usage: phaseproof sim pull-browser [--check]");
  }
  const { version } = specToPull(machine2.root);
  const ref2 = imageRef(version);
  const here = imagePresent(machine2, ref2);
  const state = here ? "present on this machine" : "not present on this machine";
  out(`browser image: ${ref2}
size: ${pinnedOf(version).size}
state: ${state}`);
  if (args[0] === "--check" || here) return;
  await pull(machine2, version, out);
};
var usesRealtime = (path) => readOrDefault(
  () => lstatSync14(path).size <= MAX_SCENARIO_BYTES && REALTIME.test(readFileSync12(path, "utf8")),
  false
);
var nodeWarning = (names2, node) => {
  const [first2] = names2;
  if (first2 === void 0 || Number(node.split(".")[0]) >= 22) return [];
  const users = names2.length > 1 ? ` and ${names2.length - 1} more use` : " uses";
  return [
    {
      level: "warn",
      text: `${first2}${users} the realtime step, and this step needs Node 22 (this is Node ${node}), because Node 20 has no built-in WebSocket. phaseproof can still check the scenario files on Node 20`
    }
  ];
};
var missingImage = (machine2, version) => {
  const free = freeGigabytes(machine2.root);
  const isShort3 = free !== null && free < MIN_FREE_GB;
  const short3 = isShort3 ? `: less than ${MIN_FREE_GB} GB, so make room before phaseproof sim pull-browser` : "";
  const room = free === null ? "" : `, and ${free} GB are free here${short3}`;
  return {
    level: isShort3 ? "warn" : "ok",
    text: `browser image ${imageRef(version)} is not on this machine: ${pinnedOf(version).size}${room}`
  };
};
var imageState = (machine2) => {
  const loaded = attempt(() => browserSpec(loadManifest(machine2.root)));
  const spec = loaded.ok ? loaded.value : null;
  if (!spec || spec.mode !== "container" || !isPinned2(spec.version)) return [];
  try {
    if (!imagePresent(machine2, imageRef(spec.version))) {
      return [missingImage(machine2, spec.version)];
    }
    const text = `browser image ${pinnedOf(spec.version).tag} is on this machine`;
    return [{ level: "ok", text }];
  } catch (error) {
    if (!(error instanceof DockerError)) throw error;
    return [];
  }
};
var browserDiagnostics = (machine2, { node }) => {
  const folder = join34(machine2.root, "sim", "scenarios");
  const listed9 = attempt(() => readdirSync10(folder));
  if (!listed9.ok) return [];
  const using = listed9.value.filter((name2) => name2.endsWith(".json")).slice(0, MAX_SCENARIOS).filter((name2) => usesRealtime(join34(folder, name2)));
  return [...nodeWarning(using, node), ...imageState(machine2)];
};

// src/sim/io/browser/references.ts
import { copyFileSync as copyFileSync2, mkdirSync as mkdirSync10 } from "node:fs";
import { join as join35 } from "node:path";
var evidenceOf = (record3) => {
  const list = propertyOf(record3, "evidence") ?? [];
  if (!isIterable(list)) throw new TypeError("the record of the earlier run lists no evidence");
  return [...list];
};
var isWanted = (entry2, { scenario, step: step7 }) => {
  if (entry2 === null || entry2 === void 0) {
    throw new TypeError("the record of the earlier run holds an empty entry");
  }
  return propertyOf(entry2, "kind") === "screenshot" && propertyOf(entry2, "scenario") === scenario && propertyOf(entry2, "step") === step7;
};
var copyOne = (entry2, { dir, into }, scenario) => {
  const file = propertyOf(entry2, "file");
  if (typeof file !== "string") throw new TypeError("a screenshot in the record names no file");
  const from = join35(dir, "evidence", file);
  const name2 = String(propertyOf(entry2, "name"));
  const hashed = attempt(() => hashFile(from));
  if (!hashed.ok || hashed.value !== propertyOf(entry2, "sha256")) {
    throw new BrowserFail(
      "references",
      `the reference screenshot ${name2} of ${scenario} is missing or no longer matches the hash in its record, so it was changed after that run. Run it again`
    );
  }
  copyFileSync2(from, join35(into, `${name2}.png`));
};
var refuseOtherMode = (record3, mode) => {
  const made = propertyOf(propertyOf(record3, "browser"), "mode");
  if (made === mode) return;
  throw new BrowserFail(
    "references",
    `the reference screenshots were made in ${String(made ?? "another")} mode and this run is ${mode}: they are never compared with each other`
  );
};
var referencesFor = (references, wanted, into) => {
  if (!references) return 0;
  const { record: record3, dir } = references;
  refuseOtherMode(record3, wanted.mode);
  mkdirSync10(into, { recursive: true });
  const entries2 = evidenceOf(record3);
  for (const entry2 of entries2) {
    if (isWanted(entry2, wanted)) copyOne(entry2, { dir, into }, wanted.scenario);
  }
  return entries2.filter((entry2) => isWanted(entry2, wanted)).length;
};

// src/sim/io/browser/step.ts
import { copyFileSync as copyFileSync3, existsSync as existsSync18, mkdirSync as mkdirSync11, readdirSync as readdirSync11, rmSync as rmSync11 } from "node:fs";
import { join as join37 } from "node:path";

// src/sim/io/browser/container.ts
import { join as join36 } from "node:path";
var MAX_LOG = 4 * 1024 * 1024;
var ranOf = ({ status: status3, cut, stdout, stderr }) => ({
  status: status3,
  cut,
  log: `${stdout}
${stderr}`
});
var must2 = ({ machine: machine2 }, args) => {
  const result = machine2.docker.sync(args);
  if (result.status !== 0) {
    throw new BrowserFail(
      "docker",
      `docker ${String(args[0])} did not finish (exit ${result.status}): ` + tail2(result.stderr, 2)
    );
  }
};
var named = ({ container, reason: reason2 }) => container ? `${container}: ${reason2}` : reason2;
var sealOrFail = (boxed, { project, name: name2 }, when3) => {
  const { machine: machine2, listed: listed9 } = boxed;
  const seal = judgeNow(machine2, project, doorSpec(listed9));
  const mine = seal.raw.find((container) => at(container, "Name") === `/${name2}`);
  const mount = mine ? mountProblem(mine) : `the browser container ${name2} is not among the containers of the project`;
  const why = [...seal.reasons.map(named), ...mount ? [mount] : []];
  if (!why.length) return;
  machine2.docker.sync(["rm", "-f", "-v", name2]);
  const lines3 = why.map((line) => `  ${line}`).join("\n");
  throw new BrowserFail("seal", `not sealed ${when3} the browser:
${lines3}`);
};
var createArgs = (boxed, { project, name: name2 }) => {
  const { machine: machine2, env, image } = boxed;
  const tests = `type=bind,source=${join36(machine2.root, BROWSER_DIR)},target=/work/tests,readonly`;
  return [
    "create",
    "--name",
    name2,
    "--label",
    `com.docker.compose.project=${project}`,
    "--network",
    sealedNetwork(project),
    "--init",
    "--shm-size",
    "512m",
    "--mount",
    tests,
    ...Object.entries(env).flatMap(([key, value2]) => ["-e", `${key}=${value2}`]),
    image.id,
    "npx",
    "playwright",
    "test",
    "-c",
    "/work/tests/playwright.config.mjs"
  ];
};
var startSealed = async (boxed, box) => {
  const { machine: machine2, raw, seconds: seconds2, refsIn } = boxed;
  const { docker, stopper } = machine2;
  must2(boxed, createArgs(boxed, box));
  sealOrFail(boxed, box, "before starting");
  if (refsIn) {
    const separator = process.platform === "win32" ? "\\" : "/";
    must2(boxed, ["cp", `${refsIn}${separator}.`, `${box.name}:/out/refs`]);
  }
  const result = await stopper.settle(
    docker.run(["start", "-a", box.name], { timeoutMs: seconds2 * 1e3, maxBytes: MAX_LOG })
  );
  if (result.cut) docker.sync(["kill", box.name]);
  sealOrFail(boxed, box, "after");
  must2(boxed, ["cp", `${box.name}:/out/.`, raw]);
  return ranOf(result);
};
var inContainer = async (boxed) => {
  const { machine: machine2, run: run3 } = boxed;
  const project = projectName(machine2.root);
  const box = { project, name: `${project}-browser-${run3}` };
  if (machine2.root.includes(",")) {
    throw new BrowserFail(
      "path",
      "the project folder has a comma in its path, which a docker mount cannot hold. Move the project"
    );
  }
  try {
    return await startSealed(boxed, box);
  } finally {
    machine2.docker.sync(["rm", "-f", "-v", box.name]);
  }
};
var onHost = async (launch, command3) => {
  const { machine: machine2, raw, env, seconds: seconds2 } = launch;
  const [program2, ...rest2] = command3 ?? [];
  if (program2 === void 0) throw new TypeError("host mode has no command");
  const { stopper } = machine2;
  const running = runProgram(program2, rest2, {
    cwd: join36(machine2.root, BROWSER_DIR),
    env: { ...process.env, ...env, PP_OUT: raw },
    timeoutMs: seconds2 * 1e3,
    maxBytes: MAX_LOG,
    signal: stopper.signal()
  });
  return ranOf(await stopper.settle(stopper.track(running)));
};

// src/sim/io/browser/step.ts
var remove2 = (folder) => rmSync11(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
var prepare3 = (context) => {
  const { dir, spec, references } = context;
  const { scenario, label } = context.at;
  const raw = join37(dir, "browser-raw", `${scenario}.${label}`);
  const refsIn = join37(dir, "browser-refs", `${scenario}.${label}`);
  rmSync11(raw, { recursive: true, force: true });
  mkdirSync11(raw, { recursive: true });
  const wanted = { mode: spec.mode, scenario, step: label };
  const copied2 = referencesFor(references, wanted, refsIn);
  if (spec.mode === "host" && copied2) {
    mkdirSync11(join37(raw, "refs"), { recursive: true });
    for (const file of readdirSync11(refsIn)) {
      copyFileSync3(join37(refsIn, file), join37(raw, "refs", file));
    }
  }
  return { raw, refsIn, copied: copied2 };
};
var appAddress = ({ door, spec }) => {
  if (spec.mode !== "host") return `http://${spec.app.service}:${spec.app.port}`;
  const port = door[spec.app.service];
  if (!port) {
    throw new BrowserFail(
      "door",
      `host mode opens the app through the door, and ${spec.app.service} is not listed under door in sim.json`
    );
  }
  return `http://127.0.0.1:${port}`;
};
var envOf = (context, step7) => {
  const { spec, references } = context;
  return {
    PP_APP_URL: appAddress(context),
    PP_TEST: step7.test,
    PP_OUT: "/out",
    PP_MODE: references ? "compare" : "write",
    PP_VIEWPORT: JSON.stringify(spec.viewports[step7.viewport ?? spec.first])
  };
};
var start2 = async (context, launch, refsIn) => {
  const { spec, image, nextRun } = context;
  try {
    if (spec.mode === "host") return await onHost(launch, spec.command);
    if (!image) throw new TypeError("container mode has no image");
    return await inContainer({ ...launch, image, refsIn, run: nextRun() });
  } catch (error) {
    if (error instanceof DockerError) throw new BrowserFail("docker", error.message);
    throw error;
  }
};
var gather = (context, { raw, refsIn }) => {
  const { scenario, label } = context.at;
  try {
    return collect(raw, join37(context.dir, "evidence"), { scenario, step: label });
  } catch (error) {
    if (error instanceof EvidenceError) throw new BrowserFail("evidence", error.message);
    throw error;
  } finally {
    remove2(raw);
    remove2(refsIn);
  }
};
var failIfBroken = (context, ran2, seconds2) => {
  if (ran2.cut === "too-large") {
    throw new BrowserFail(
      "too-large",
      `the browser printed more than ${MAX_LOG / 1024 / 1024} MB of output and was stopped`
    );
  }
  if (ran2.cut) {
    throw new BrowserFail(
      "timeout",
      `the browser did not finish within ${seconds2} seconds and was stopped`
    );
  }
  if (ran2.status !== 0) {
    const said = lastChars(context.hide, tail2(ran2.log, 15), 1500);
    throw new BrowserFail("test", `the browser test failed (exit ${ran2.status}):
${said}`);
  }
};
var shownBy = (found2) => ({
  screenshots: found2.filter((entry2) => entry2.kind === "screenshot").map((entry2) => ({ name: propertyOf(entry2, "name"), verdict: propertyOf(entry2, "verdict") })),
  videos: found2.filter((entry2) => entry2.kind === "video").length
});
var runBrowser = async (context, step7) => {
  const { machine: machine2, spec, listed: listed9, keep: keep3 } = context;
  if (!existsSync18(join37(machine2.root, BROWSER_DIR, step7.test))) {
    throw new BrowserFail("test", `${BROWSER_DIR}/${step7.test} was not found`);
  }
  const seconds2 = step7.timeout ?? spec.seconds;
  const folders2 = prepare3(context);
  const env = envOf(context, step7);
  const launch = { machine: machine2, listed: listed9, raw: folders2.raw, env, seconds: seconds2 };
  const ran2 = await start2(context, launch, folders2.copied ? folders2.refsIn : null);
  const found2 = gather(context, folders2);
  keep3(found2);
  failIfBroken(context, ran2, seconds2);
  return shownBy(found2);
};

// src/sim/io/browser/test-files.ts
import { existsSync as existsSync19, lstatSync as lstatSync15, readFileSync as readFileSync13 } from "node:fs";
import { join as join38 } from "node:path";
var MAX_JSON = 1024 * 1024;
var readText2 = (path, what) => {
  const read3 = attempt(() => {
    if (lstatSync15(path).size > MAX_JSON) {
      throw new BrowserFail("files", `${what} is larger than 1 MB`);
    }
    return readFileSync13(path, "utf8");
  });
  if (read3.ok) return read3.value;
  if (read3.error instanceof BrowserFail) throw read3.error;
  throw new BrowserFail("files", `${what} was not found`);
};
var readSmallJson = (root2, file) => {
  const what = `${BROWSER_DIR}/${file}`;
  const text = readText2(join38(root2, BROWSER_DIR, file), what);
  const parsed2 = attempt(() => parseJson(text));
  if (!parsed2.ok) throw new BrowserFail("files", `${what} is not valid JSON`);
  return parsed2.value;
};
var askedBy2 = (manifest) => propertyOf(propertyOf(manifest, "devDependencies"), "@playwright/test") ?? propertyOf(propertyOf(manifest, "dependencies"), "@playwright/test");
var lockedBy = (lock) => propertyOf(propertyOf(propertyOf(lock, "packages"), "node_modules/@playwright/test"), "version");
var checkFiles = (root2, version) => {
  if (!isPinned2(version)) throw new BrowserFail("version", unknownVersion(version));
  if (existsSync19(join38(root2, BROWSER_DIR, "node_modules"))) {
    throw new BrowserFail(
      "files",
      `${BROWSER_DIR}/node_modules exists. The browser image installs its own packages from the lockfile, and a folder from this machine would hide them: remove it`
    );
  }
  const asked2 = askedBy2(readSmallJson(root2, "package.json"));
  if (asked2 !== version) {
    throw new BrowserFail(
      "version",
      `${BROWSER_DIR}/package.json asks for @playwright/test ${String(asked2 ?? "nothing")}, but sim.json pins Playwright ${version} (image ${pinnedOf(version).tag}). Use exactly ${version} in both`
    );
  }
  const locked = lockedBy(readSmallJson(root2, "package-lock.json"));
  if (locked !== version) {
    throw new BrowserFail(
      "version",
      `${BROWSER_DIR}/package-lock.json locks @playwright/test ${String(locked ?? "nothing")}, not ${version}. Run npm install --package-lock-only in ${BROWSER_DIR}`
    );
  }
};

// src/sim/scenarios/messages.ts
var jsonLines = (text) => text.split("\n").flatMap((line) => {
  if (!line.trim()) return [];
  const parsed2 = attempt(() => parseJson(line));
  return parsed2.ok ? [parsed2.value] : [];
});
var rows = (text) => text.split("\n").flatMap((line) => {
  const match = /^(\d+) (\d+)(?: (.*))?$/.exec(line.trim());
  return match ? [{ p: Number(match[1]), o: Number(match[2]), v: match[3] }] : [];
});
var endOf = ({ topic, hide }, line) => {
  const match = /^(\d+)\s.*\s(\d+)\s*$/.exec(line);
  if (match) return [[String(match[1]), Number(match[2])]];
  if (!/^\d/.test(line)) return [];
  throw new StepFail(
    "offsets",
    `could not read where ${topic} ends: a partition row was not in the expected form (${cutTo(hide, line, 80)})`
  );
};
var endsIn = (described) => {
  const lines3 = described.output.split("\n").map((line) => line.trim());
  const ends = Object.fromEntries(lines3.flatMap((line) => endOf(described, line)));
  if (!Object.keys(ends).length && lines3.filter(Boolean).length > 1) {
    throw new StepFail(
      "offsets",
      `could not read where ${described.topic} ends: its description was not in the expected form`
    );
  }
  return ends;
};

// src/sim/io/scenarios/context.ts
var MISSING = /executable file not found|no such file or directory: unknown/i;
var refuseBroken = (ran2, { service, argv }, { seconds: seconds2, max }) => {
  if (ran2.cut) {
    const why = ran2.cut === "timeout" ? `the command did not finish in ${String(seconds2)} seconds` : `the command printed more than ${max / 1024} KB`;
    throw new StepFail(ran2.cut, why);
  }
  if (ran2.status === 127 || ran2.status === 126 || MISSING.test(ran2.stderr)) {
    throw new StepFail(
      "no-tool",
      `${String(argv[0])} is not in the ${String(service)} image, or cannot run there`
    );
  }
};
var exec = async (context, command3, { seconds: seconds2 = 60, max = MAX_BODY } = {}) => {
  const { root: root2, docker } = context.machine;
  const compose = { root: root2, project: projectName(root2) };
  const args = ["exec", "-T", String(command3.service), ...command3.argv.map(String)];
  const ran2 = await docker.run(renderedArgs(compose, context.file, args), {
    timeoutMs: Number(seconds2) * 1e3,
    maxBytes: max
  });
  refuseBroken(ran2, command3, { seconds: seconds2, max });
  return { exit: ran2.status, output: ran2.stdout, error: ran2.stderr };
};

// src/sim/io/scenarios/receive.ts
var UNKNOWN = "UNKNOWN_TOPIC_OR_PARTITION";
var POLL_MS2 = 1e3;
var keyOf4 = (step7) => `${String(step7["service"])}/${String(step7["topic"])}`;
var marks = async (context, step7) => {
  const topic = String(step7["topic"]);
  const argv = ["rpk", "topic", "describe", step7["topic"], "-p"];
  const ran2 = await exec(context, { service: step7["service"], argv }, { seconds: 30 });
  if (ran2.exit !== 0) {
    if (ran2.error.includes(UNKNOWN) || ran2.output.includes(UNKNOWN)) return {};
    const said = lastLine(context.hide, ran2.error);
    throw new StepFail("offsets", `could not read where ${topic} ends: ${said}`);
  }
  return endsIn({ topic, output: ran2.output, hide: context.hide });
};
var consume = async (context, step7, { partition, start: start4 }) => {
  const offset = `${start4}:end`;
  const format = "%p %o %v\\n";
  const argv = [
    ...["rpk", "topic", "consume", step7["topic"], "-p", partition],
    ...["--offset", offset, "--format", format]
  ];
  const seconds2 = Math.max(5, Number(step7["within"]));
  const ran2 = await exec(context, { service: step7["service"], argv }, { seconds: seconds2 });
  if (ran2.exit !== 0) return [];
  return rows(ran2.output).filter((row2) => row2.p === Number(partition) && row2.o >= start4).flatMap((row2) => jsonLines(row2.v ?? ""));
};
var newMessages = async (context, step7, now2) => {
  const from = context.ends?.[keyOf4(step7)] ?? {};
  const values = [];
  for (const [partition, end] of Object.entries(now2)) {
    const start4 = from[partition] ?? 0;
    if (end <= start4) continue;
    values.push(...await consume(context, step7, { partition, start: start4 }));
  }
  return values;
};
var matches = (value2, step7, captures2) => attempt(() => subset(value2, step7["match"], { captures: captures2, what: "message field" })).ok;
var marksOrLater = async (context, step7, deadline) => {
  try {
    return await marks(context, step7);
  } catch (error) {
    const isEarly = error instanceof StepFail && error.why === "offsets" && Date.now() < deadline;
    if (!isEarly) throw error;
    return null;
  }
};
var receive = async (context, step7, captures2) => {
  const deadline = Date.now() + Number(step7["within"]) * 1e3;
  for (; ; ) {
    const now2 = await marksOrLater(context, step7, deadline);
    if (now2) {
      const values = await newMessages(context, step7, now2);
      const found2 = values.filter((value2) => matches(value2, step7, captures2));
      if (found2.length) return { topic: step7["topic"], count: found2.length, value: found2[0] };
      if (Date.now() >= deadline) {
        throw new StepFail(
          "no-message",
          `no message on ${String(step7["topic"])} matched within ${String(step7["within"])} seconds (${values.length} new messages seen)`
        );
      }
    }
    await context.machine.stopper.settle(sleep2(POLL_MS2));
  }
};

// src/sim/io/scenarios/step-record.ts
import { mkdirSync as mkdirSync12, writeFileSync as writeFileSync7 } from "node:fs";
import { join as join39 } from "node:path";

// src/sim/io/scenarios/commands.ts
var checkRun = (context, ran2, { want, captures: captures2 }) => {
  const exit = propertyOf(want, "exit") ?? 0;
  if (ran2.exit !== exit) {
    const said = ran2.error ? `: ${lastLine(context.hide, ran2.error)}` : "";
    throw new StepFail("exit", `expected exit code ${String(exit)}, got ${ran2.exit}${said}`);
  }
  const output2 = propertyOf(want, "output");
  if (!output2) return;
  if (ran2.output.includes(String(fill(propertyOf(output2, "contains"), captures2)))) return;
  throw new StepFail("output", "the output does not hold the expected text");
};
var argumentsOf = (value2) => {
  if (value2 === null || value2 === void 0) {
    throw new TypeError("the step has no list of arguments");
  }
  return itemsOf(value2);
};
var run2 = async (context, step7, captures2) => {
  const argv = argumentsOf(fill(step7["argv"], captures2));
  const command3 = { service: step7["service"], argv };
  const ran2 = await exec(context, command3, { seconds: step7["timeout"] });
  checkRun(context, ran2, { want: step7["expect"], captures: captures2 });
  return { exit: ran2.exit, output: ran2.output.slice(0, MAX_BODY) };
};
var PRODUCE = 'printf "%s\\n" "$1" | rpk topic produce --allow-auto-topic-creation "$2"';
var send2 = async (context, step7, captures2) => {
  const message3 = fill(step7["message"], captures2);
  const text = typeof message3 === "string" ? message3 : JSON.stringify(message3);
  const argv = ["sh", "-c", PRODUCE, "sh", text, step7["topic"]];
  const command3 = { service: step7["service"], argv };
  const ran2 = await exec(context, command3, { seconds: step7["timeout"] });
  if (ran2.exit !== 0) {
    const said = lastLine(context.hide, ran2.error);
    throw new StepFail("exit", `could not put the message on ${String(step7["topic"])}: ${said}`);
  }
  return { topic: step7["topic"], sent: true };
};
var requestsIn = (output2, api) => {
  const read3 = attempt(() => journalList(output2));
  if (!read3.ok) {
    throw new StepFail("journal", `the ${String(api)} mock did not return its request journal`);
  }
  if (!Array.isArray(read3.value)) throw new TypeError("the journal lists no requests");
  return read3.value;
};
var isHit = (entry2, { step: step7, path }) => {
  if (entry2 === null || entry2 === void 0) {
    throw new TypeError("the journal holds an empty request");
  }
  const request2 = propertyOf(entry2, "request");
  const response = propertyOf(entry2, "response");
  const status3 = step7["status"];
  const answered2 = status3 === void 0 || propertyOf(response, "status") === status3 && !propertyOf(response, "fault");
  return propertyOf(request2, "method") === step7["method"] && String(propertyOf(request2, "url") ?? "").split("?")[0] === path && answered2;
};
var hasBody = (entry2, want, captures2) => attempt(() => {
  const body = propertyOf(propertyOf(entry2, "request"), "body") ?? "null";
  subset(parseJson(String(body)), want, { captures: captures2, what: "body field" });
}).ok;
var called = async (context, step7, captures2) => {
  const mock = context.manifest.mocks?.[String(step7["api"])];
  if (!mock) throw new TypeError(`sim.json lists no mock for ${String(step7["api"])}`);
  const argv = ["curl", "-s", `http://localhost:${mock.port}/__admin/requests`];
  const ran2 = await exec(context, { service: mock.service, argv }, { max: 4 * MAX_BODY });
  const list = requestsIn(ran2.output, step7["api"]);
  const path = fill(step7["path"], captures2);
  const hits = list.filter((entry2) => isHit(entry2, { step: step7, path })).filter((entry2) => hasBody(entry2, step7["body"], captures2));
  if (hits.length !== step7["count"]) {
    const answered2 = step7["status"] === void 0 ? "" : ` answered ${String(step7["status"])}`;
    throw new StepFail(
      "count",
      `expected ${String(step7["count"])} ${String(step7["method"])} ${String(path)}${answered2} to ${String(step7["api"])}, saw ${hits.length}`
    );
  }
  return { api: step7["api"], count: hits.length };
};
var fault = async (context, step7, captures2) => {
  const filled3 = fill(step7, captures2);
  try {
    return context.faults.apply(Object.assign({}, filled3));
  } catch (error) {
    if (error instanceof FaultError) throw new StepFail(error.why, error.message);
    throw error;
  }
};

// src/sim/io/scenarios/request.ts
var ABORT_WAIT_MS = 300;
var DEFAULT_SECONDS3 = 30;
var isPlain = (path) => path.startsWith("/") && !path.startsWith("//") && ![...path].some((c) => c <= " " || c === "#" || c === "\\");
var doorTarget = (context, step7, captures2) => {
  const service = step7["door"] ?? Object.keys(context.door)[0];
  const port = context.door[String(service)];
  const path = fill(step7["path"], captures2);
  if (typeof path !== "string" || !isPlain(path)) {
    throw new StepFail("path", "the path after filling in the captures is not a plain path");
  }
  if (!port) throw new StepFail("door", "the simulation has no door port for this request");
  return { port, path };
};
var givenHeaders = (step7, captures2) => {
  const filled3 = fill(step7["headers"] ?? {}, captures2);
  if (filled3 === null || filled3 === void 0) throw new TypeError("the step has no headers");
  return Object.fromEntries(
    Object.entries(filled3).map(([name2, value2]) => [name2.toLowerCase(), value2])
  );
};
var headersOf = (step7, captures2, hasBody2) => {
  const given = givenHeaders(step7, captures2);
  const headers = {
    ...given,
    ...hasBody2 ? { "content-type": given["content-type"] ?? "application/json" } : {},
    // A docker call between two steps blocks this process, so a kept connection the app has
    // closed since would be used again and fail the step.
    connection: given["connection"] ?? "close"
  };
  return Object.fromEntries(Object.entries(headers).map(([name2, value2]) => [name2, String(value2)]));
};
var sentFor = (context, step7, captures2) => {
  const { port, path } = doorTarget(context, step7, captures2);
  const body = step7["body"] === void 0 ? void 0 : JSON.stringify(fill(step7["body"], captures2));
  return {
    url: `http://127.0.0.1:${port}${path}`,
    method: step7["method"] === void 0 ? void 0 : String(step7["method"]),
    headers: headersOf(step7, captures2, body !== void 0),
    body,
    seconds: Number(step7["timeout"] ?? DEFAULT_SECONDS3)
  };
};
var bodyOf = async (response) => {
  const held2 = { chunks: [], size: 0 };
  for await (const chunk of response.body ?? []) {
    setField(held2, "size", held2.size + chunk.length);
    if (held2.size > MAX_BODY) {
      throw new StepFail("too-large", `the answer is larger than ${MAX_BODY / 1024} KB`);
    }
    held2.chunks.push(chunk);
  }
  return Buffer.concat(held2.chunks).toString("utf8");
};
var fetched2 = async ({ url, method, headers, body }, signal) => {
  const response = await fetch(url, {
    ...method === void 0 ? {} : { method },
    headers,
    ...body === void 0 ? {} : { body },
    redirect: "manual",
    signal
  });
  return { response, raw: await bodyOf(response) };
};
var givenUp = (signal) => new Promise(
  (_, reject) => signal.addEventListener(
    "abort",
    () => setTimeout(() => reject(new Error("aborted")), ABORT_WAIT_MS),
    { once: true }
  )
);
var failureOf2 = (error, hasTimedOut2) => {
  if (error instanceof StepFail) return error;
  const cause = propertyOf(propertyOf(error, "cause"), "code");
  const why = cause ?? propertyOf(error, "name") ?? "error";
  return new StepFail(
    hasTimedOut2 ? "timeout" : "unreachable",
    `the request did not complete (${String(why)})`
  );
};
var call = async (context, sent) => {
  const { stopper } = context.machine;
  const control = new AbortController();
  const late = new AbortController();
  const timer = setTimeout(() => {
    late.abort();
    control.abort();
  }, sent.seconds * 1e3);
  const stop2 = () => control.abort();
  stopper.signal().addEventListener("abort", stop2, { once: true });
  try {
    const work = stopper.track(fetched2(sent, control.signal));
    work.catch(() => {
    });
    return await Promise.race([work, givenUp(control.signal)]);
  } catch (error) {
    throw failureOf2(error, late.signal.aborted);
  } finally {
    clearTimeout(timer);
    stopper.signal().removeEventListener("abort", stop2);
  }
};
var seenOf2 = (context, step7, { response, raw }) => {
  const parsed2 = attempt(() => parseJson(raw));
  const asked2 = propertyOf(step7["expect"], "headers") ?? {};
  const names2 = ["content-type", ...Object.keys(asked2)];
  return {
    status: response.status,
    headers: Object.fromEntries(names2.map((name2) => [name2, response.headers.get(name2)])),
    ...parsed2.ok ? { json: parsed2.value } : { text: cutTo(context.hide, raw, 2e3) }
  };
};
var checkStatus = (want, status3) => {
  const statuses = [propertyOf(want, "status") ?? []].flat();
  if (statuses.length && !statuses.includes(status3)) {
    throw new StepFail("status", `expected status ${statuses.join(" or ")}, got ${status3}`);
  }
};
var checkAnswer = (want, seen, captures2) => {
  checkStatus(want, seen.status);
  const fields3 = Object.entries(propertyOf(want, "json") ?? {});
  const paths2 = Object.fromEntries(fields3.map(([path, value2]) => [`json.${path}`, value2]));
  subset(seen, paths2, { captures: captures2, what: "field" });
  for (const [name2, part2] of Object.entries(propertyOf(want, "headers") ?? {})) {
    if (String(seen.headers[name2] ?? "").includes(String(fill(part2, captures2)))) continue;
    throw new StepFail("header", `header ${name2} does not hold the expected text`);
  }
};
var request = async (context, step7, captures2) => {
  const answer5 = await call(context, sentFor(context, step7, captures2));
  const seen = seenOf2(context, step7, answer5);
  checkAnswer(step7["expect"], seen, captures2);
  return seen;
};

// src/sim/io/scenarios/realtime.ts
var MAX_FRAMES = 500;
var countedLine = () => {
  const frames = [];
  return { add: () => frames.push("message"), count: () => frames.length };
};
var matching = ({ step: step7, captures: captures2 }, data) => {
  const read3 = attempt(() => {
    const value2 = parseJson(data);
    subset(value2, step7["match"], { captures: captures2, what: "message field" });
    return { value: value2 };
  });
  return read3.ok ? read3.value : null;
};
var onFrame = (listening2, line, ending2) => (event) => {
  const data = event.data;
  if (typeof data !== "string" || data.length > MAX_BODY) return;
  if (line.add() > MAX_FRAMES) {
    ending2.fail("too-many", `more than ${MAX_FRAMES} messages arrived and none matched`);
    return;
  }
  const found2 = matching(listening2, data);
  if (found2) ending2.heard({ count: line.count(), value: found2.value });
};
var wire = (listening2, { socket, line, ending: ending2 }) => {
  const unopened = () => ending2.fail("unreachable", "the WebSocket did not open");
  const closed2 = () => ending2.fail("closed", `the connection closed before a message matched (${line.count()} seen)`);
  socket.addEventListener("error", unopened);
  socket.addEventListener("close", closed2);
  socket.addEventListener("open", () => {
    socket.removeEventListener("error", unopened);
    socket.addEventListener("error", closed2);
    socket.send(listening2.text);
  });
  socket.addEventListener("message", onFrame(listening2, line, ending2));
};
var listen2 = (listening2) => new Promise((resolve7, reject) => {
  const { step: step7 } = listening2;
  const signal = listening2.context.machine.stopper.signal();
  const line = countedLine();
  const opened2 = attempt(() => new WebSocket(listening2.url));
  const over = new AbortController();
  const end = (settle) => {
    if (over.signal.aborted) return;
    over.abort();
    clearTimeout(timer);
    signal.removeEventListener("abort", aborted);
    if (opened2.ok) attempt(() => opened2.value.close());
    settle();
  };
  const ending2 = {
    fail: (why, message3) => end(() => reject(new StepFail(why, message3))),
    heard: (heard) => end(() => resolve7(heard))
  };
  const timer = setTimeout(
    () => {
      const within3 = `within ${String(step7["within"])} seconds (${line.count()} seen)`;
      ending2.fail("no-message", `no message matched ${within3}`);
    },
    Number(step7["within"]) * 1e3
  );
  const aborted = () => ending2.fail("aborted", "the run was interrupted");
  signal.addEventListener("abort", aborted, { once: true });
  if (opened2.ok) wire(listening2, { socket: opened2.value, line, ending: ending2 });
  else ending2.fail("unreachable", "the WebSocket address was refused");
});
var realtime = async (context, step7, captures2) => {
  if (typeof globalThis.WebSocket !== "function") {
    throw new StepFail("node22", `${NODE_22}. This is Node ${process.versions.node}`);
  }
  const { port, path } = doorTarget(context, step7, captures2);
  const sent = fill(step7["send"], captures2);
  const text = typeof sent === "string" ? sent : JSON.stringify(sent);
  return listen2({ context, step: step7, captures: captures2, url: `ws://127.0.0.1:${port}${path}`, text });
};

// src/sim/io/scenarios/perform.ts
var TIMER_SLACK_MS = 50;
var browser = async (context, step7) => {
  try {
    return await context.browser(step7, context.at);
  } catch (error) {
    if (error instanceof BrowserFail) throw new StepFail(error.why, error.message);
    throw error;
  }
};
var KINDS4 = new Map(
  Object.entries({ request, run: run2, send: send2, receive, called, fault, realtime, browser })
);
var perform = (context, step7, captures2) => {
  const kind = KINDS4.get(String(step7["kind"]));
  if (!kind) throw new TypeError(`${String(step7["kind"])} is not a kind of step`);
  return kind(context, step7, captures2);
};
var tried = async (context, step7, { captures: captures2, deadline }) => {
  const poll = Object.assign({}, step7["poll"]);
  const timeout = Math.max(1, Math.ceil((deadline - Date.now()) / 1e3));
  try {
    const seen = await perform(context, { ...poll, timeout }, captures2);
    if (Date.now() <= deadline) return { seen };
    const late = `the condition held, but after the ${String(step7["within"])} seconds`;
    throw new StepFail("timeout", `${late} the scenario allows`);
  } catch (error) {
    if (!(error instanceof StepFail)) throw error;
    return { failed: error };
  }
};
var wait2 = async (context, step7, captures2) => {
  const { stopper } = context.machine;
  const deadline = Date.now() + Number(step7["within"]) * 1e3;
  for (; ; ) {
    const attempted2 = await tried(context, step7, { captures: captures2, deadline });
    if ("seen" in attempted2) return attempted2.seen;
    await stopper.settle(void 0);
    if (Date.now() >= deadline - TIMER_SLACK_MS) {
      throw new StepFail(
        "timeout",
        `the condition did not hold within ${String(step7["within"])} seconds (last: ${attempted2.failed.message})`
      );
    }
    await stopper.settle(sleep2(Number(step7["every"] ?? 1) * 1e3));
  }
};

// src/sim/io/scenarios/step-record.ts
var store = ({ context, name: name2 }, label, record3) => {
  const text = `${JSON.stringify(record3)}
`;
  mkdirSync12(join39(context.dir, name2), { recursive: true });
  writeFileSync7(join39(context.dir, name2, `${label}.json`), text);
  return sha256(text);
};
var say = ({ context, out }, line) => {
  if (!context.machine.stopper.isStopping()) out(line);
};
var outcomeOf3 = async (scene, step7, { label, captures: captures2 }) => {
  const context = { ...scene.context, at: { scenario: scene.name, label } };
  const act = step7["kind"] === "wait" ? wait2 : perform;
  try {
    return { seen: await act(context, step7, captures2), failed: null };
  } catch (error) {
    if (!(error instanceof StepFail)) throw error;
    return { seen: null, failed: error };
  }
};
var written = (scene, step7, outcome2) => {
  const { label, seen, failed: failed3, kept: kept2 } = outcome2;
  const clean = (value2) => scrub(value2, scene.context.secrets);
  return store(scene, label, {
    kind: step7["kind"],
    says: step7["says"],
    ok: !failed3,
    ...failed3 ? { why: failed3.why, detail: clean(failed3.message) } : {},
    seen: seen ? clean(seen) : null,
    capture: kept2 ? clean(kept2) : null
  });
};
var told3 = (scene, step7, { label, failed: failed3 }) => {
  const clean = failed3 ? scrub(failed3.message, scene.context.secrets) : "";
  const detail = failed3 ? `
         ${String(clean)}` : "";
  const place = label.replace("-", " ");
  say(scene, `  ${failed3 ? "FAIL" : "ok  "} ${place}. ${String(step7["says"])}${detail}`);
};
var capturedBy = (step7, seen, captures2) => {
  const capture = step7["capture"];
  if (!seen || !capture) return { kept: null, captures: captures2 };
  const kept2 = pick(seen, propertyOf(capture, "pick"));
  const added2 = { [String(propertyOf(capture, "name"))]: kept2 };
  return { kept: kept2, captures: Object.assign(/* @__PURE__ */ Object.create(null), captures2, added2) };
};
var go = async (scene, step7, place) => {
  const { stopper } = scene.context.machine;
  await stopper.settle(void 0);
  const started = /* @__PURE__ */ new Date();
  const t0 = Date.now();
  const outcome2 = await outcomeOf3(scene, step7, place);
  await stopper.settle(void 0);
  const { kept: kept2, captures: captures2 } = capturedBy(step7, outcome2.seen, place.captures);
  const { label, n } = place;
  const record3 = { ...outcome2, label, kept: kept2 };
  const hash2 = written(scene, step7, record3);
  const { failed: failed3 } = outcome2;
  const result = {
    n,
    label,
    kind: step7["kind"],
    says: step7["says"],
    ok: !failed3,
    ms: Date.now() - t0,
    at: started.toISOString(),
    hash: hash2,
    ...step7["capture"] ? { capture: propertyOf(step7["capture"], "name") } : {},
    ...failed3 ? { why: failed3.why } : {}
  };
  told3(scene, step7, record3);
  return { result, captures: captures2 };
};

// src/sim/io/scenarios/play.ts
var NOTE = "Note where each topic ends.";
var UNDO2 = "Undo every fault the scenario left active.";
var goAll = async (scene, steps, { sofar, phase }) => {
  const played2 = [];
  const captured = () => played2.at(-1)?.captures ?? sofar.captures;
  for (const [i, step7] of steps.entries()) {
    const label = `${phase.prefix}-${i + 1}`;
    const place = { label, n: phase.offset + i + 1, captures: captured() };
    const done = await go(scene, step7, place);
    played2.push(done);
    if (phase.isStrict && !done.result.ok) break;
  }
  const results = [...sofar.results, ...played2.map((done) => done.result)];
  return { results, captures: captured() };
};
var endFaults = (scene, n) => {
  const { faults } = scene.context;
  const active = faults.active().length;
  if (!active) return null;
  const left = faults.undoAll("cleanup");
  const label = `faults-${n}`;
  const isUndone = !left.length;
  const hash2 = store(scene, label, {
    kind: "fault",
    says: UNDO2,
    ok: isUndone,
    ...isUndone ? {} : { why: "undo", detail: left.join("; ") }
  });
  const many = active === 1 ? " was" : "s were";
  const were = active === 1 ? "was" : "were";
  say(
    scene,
    isUndone ? `  ok   faults. ${active} fault${many} still active after the steps and ${were} undone` : `  FAIL faults. ${left.join("; ")}`
  );
  return {
    n,
    label,
    kind: "fault",
    says: UNDO2,
    ok: isUndone,
    ms: 0,
    at: (/* @__PURE__ */ new Date()).toISOString(),
    hash: hash2,
    ...isUndone ? {} : { why: "undo" }
  };
};
var noteEnds = async (scene, steps) => {
  const context = { ...scene.context, at: { scenario: scene.name, label: "start" } };
  const asked2 = steps.filter((step7) => step7["kind"] === "receive");
  const topics = new Map(asked2.toReversed().map((step7) => [keyOf4(step7), step7]));
  const ends = [];
  for (const key of new Set(asked2.map(keyOf4))) {
    ends.push([key, await marks(context, { ...topics.get(key) })]);
  }
  return Object.fromEntries(ends);
};
var notStarted = (scene, failed3) => {
  const record3 = { kind: "receive", says: NOTE, ok: false };
  const detail = { why: failed3.why, detail: failed3.message, seen: null, capture: null };
  const hash2 = store(scene, "start", { ...record3, ...detail });
  say(scene, `  FAIL start. ${failed3.message}`);
  const at4 = (/* @__PURE__ */ new Date()).toISOString();
  const result = { n: 0, label: "start", ...record3, ms: 0, at: at4, hash: hash2, why: failed3.why };
  return { name: scene.name, ok: false, steps: [result] };
};
var played = async (scene, scenario) => {
  const captures2 = /* @__PURE__ */ Object.create(null);
  const main2 = await goAll(scene, scenario.steps, {
    sofar: { results: [], captures: captures2 },
    phase: { prefix: "step", offset: 0, isStrict: true }
  });
  const ended2 = endFaults(scene, main2.results.length + 1);
  const results = ended2 ? [...main2.results, ended2] : main2.results;
  const all = await goAll(scene, scenario.cleanup ?? [], {
    sofar: { results, captures: main2.captures },
    phase: { prefix: "cleanup", offset: scenario.steps.length, isStrict: false }
  });
  return all.results;
};
var withoutOrigin = (entry2) => Object.fromEntries(Object.entries(entry2).filter(([key]) => key !== "id" && key !== "scenario"));
var faultsOf = ({ context, name: name2 }) => context.faults.log.filter((entry2) => entry2.scenario === name2).map(withoutOrigin);
var playedThenUndone = async (scene, scenario) => {
  const { faults } = scene.context;
  faults.play(scene.name);
  try {
    return await played(scene, scenario);
  } finally {
    faults.undoAll("error");
  }
};
var playedFrom = async (scene, scenario) => {
  const steps = await playedThenUndone(scene, scenario);
  const made = faultsOf(scene);
  const ok4 = steps.every((result) => result.ok);
  return { name: scene.name, ok: ok4, steps, ...made.length ? { faults: made } : {} };
};
var runScenario = async (context, { name: name2, scenario }, out) => {
  const scene = { context, name: name2, out };
  const steps = [...scenario.steps, ...scenario.cleanup ?? []];
  try {
    const ends = await noteEnds(scene, steps);
    return await playedFrom({ ...scene, context: { ...context, ends } }, scenario);
  } catch (error) {
    if (!(error instanceof StepFail)) throw error;
    return notStarted(scene, error);
  }
};

// src/sim/io/compare/drift.ts
import { readdirSync as readdirSync12, readFileSync as readFileSync14 } from "node:fs";
import { join as join40 } from "node:path";

// src/sim/io/scenarios/run-env.ts
var runsDir = (root2) => ppPath(root2, "runs", "sim");
var cacheDir = (root2) => ppPath(root2, "cache", "sim");

// src/sim/io/compare/drift.ts
var scenariosOf = (record3, online) => {
  const scenarios = propertyOf(record3, "scenarios");
  if (!record3 || !propertyOf(record3, "run") || !Array.isArray(scenarios)) return null;
  if (Boolean(propertyOf(record3, "online")) !== online) return null;
  return scenarios.some((scenario) => hasCalls(scenario)) ? scenarios : null;
};
var hasCalls = (scenario) => {
  if (scenario === null || scenario === void 0) {
    throw new TypeError("a run record holds an empty scenario");
  }
  return propertyOf(scenario, "calls");
};
var recordsIn = (root2, online) => {
  const names2 = readOrDefault(() => readdirSync12(runsDir(root2)), []);
  return names2.filter((name2) => name2.endsWith(".json") && !name2.startsWith("compare-")).flatMap((name2) => {
    const record3 = readJson(join40(runsDir(root2), name2), null);
    const scenarios = scenariosOf(record3, online);
    return scenarios ? [{ record: record3, scenarios }] : [];
  });
};
var lastRun = (root2, online) => {
  const taken = recordsIn(root2, online).filter(
    ({ record: record3 }) => online || at(record3, "seal", "end", "sealed") === true
  );
  const when3 = ({ record: record3 }) => String(propertyOf(record3, "at"));
  return taken.toSorted((a, b) => when3(a).localeCompare(when3(b))).at(-1) ?? null;
};
var keptFor = (root2, { record: record3 }, asked2) => {
  const { scenario, api, calls } = asked2;
  const run3 = propertyOf(record3, "run");
  if (typeof run3 !== "string") throw new TypeError("the run of a record is not a name");
  const file = join40(cacheDir(root2), run3, scenario, `calls-${api}.json`);
  const read3 = attempt(() => readFileSync14(file, "utf8"));
  const what = `what the ${api} mock answered in ${scenario}`;
  if (!read3.ok) {
    throw new SimRefusal(
      `${what} is missing from .phaseproof/cache/sim/ for run ${run3}. Run it again`
    );
  }
  if (sha256(read3.value) !== propertyOf(calls, "hash")) {
    throw new SimRefusal(
      `${what} does not match the hash in the record of run ${run3}, so it was changed after the run. Run it again`
    );
  }
  return parseJson(read3.value);
};
var apiLines = (both, { name: name2, calls }, [api, mine]) => {
  const theirs = propertyOf(calls, api);
  if (mine === null) throw new TypeError("a run record holds an empty list of calls");
  const error = propertyOf(mine, "error");
  if (error || !theirs || propertyOf(theirs, "error")) {
    const why = error ?? propertyOf(theirs, "error") ?? "the sealed run has no record of this mock";
    return [{ same: false, text: `${name2}  ${api}: not compared: ${String(why)}` }];
  }
  const { root: root2, sealed, online, manifest } = both;
  const compared3 = {
    scenario: name2,
    api,
    sealed: keptFor(root2, sealed, { scenario: name2, api, calls: theirs }),
    online: keptFor(root2, online, { scenario: name2, api, calls: mine })
  };
  return driftLines(compared3, manifest.noise ?? []);
};
var scenarioLines = (both, scenario) => {
  const name2 = String(propertyOf(scenario, "name"));
  const twin = both.sealed.scenarios.find(
    (other2) => propertyOf(other2, "name") === propertyOf(scenario, "name")
  );
  const calls = propertyOf(twin, "calls");
  if (!calls) return { lines: [], missing: [name2] };
  const made = Object.entries(fieldsOf(propertyOf(scenario, "calls")));
  return { lines: made.flatMap((each) => apiLines(both, { name: name2, calls }, each)), missing: [] };
};
var shortOf = (record3, ...path) => String(at(record3, ...path)).slice(0, path.length > 1 ? 8 : 12);
var otherCode = (sealed, online) => {
  const isSame4 = propertyOf(sealed, "commit") === propertyOf(online, "commit") && at(sealed, "sim", "after") === at(online, "sim", "after");
  if (isSame4) return null;
  return `note: the two runs are not of the same code: the sealed run was at commit ${shortOf(sealed, "commit")} with sim/ ${shortOf(sealed, "sim", "after")}, the online run at commit ${shortOf(online, "commit")} with sim/ ${shortOf(online, "sim", "after")}. A difference may come from that and not from the API`;
};
var bothRuns = (root2) => {
  const manifest = loadOrRefuse(root2);
  const sealed = lastRun(root2, false);
  const online = lastRun(root2, true);
  if (!sealed) {
    throw new SimRefusal(
      "no sealed run with a mocked API is recorded. Run phaseproof sim run first"
    );
  }
  if (!online) {
    throw new SimRefusal(
      "no online run is recorded. The owner types phaseproof sim run --online [scenario...] in a terminal, with the same scenarios, then this again"
    );
  }
  return { root: root2, manifest, sealed, online };
};
var report3 = (both, { lines: lines3, missing: missing3 }, out) => {
  const [sealed, online] = [both.sealed.record, both.online.record];
  const runs = [propertyOf(sealed, "run"), propertyOf(online, "run")].map(String);
  out(`drift: sealed run ${runs[0]} against online run ${runs[1]}`);
  const note2 = otherCode(sealed, online);
  if (note2) out(note2);
  for (const line of lines3) out(`  ${line.text}`);
  if (missing3.length) {
    out(`not compared (the last sealed run did not run them): ${missing3.join(", ")}`);
  }
  const bad3 = lines3.filter((line) => !line.same).length;
  out(
    `${lines3.length} call${lines3.length === 1 ? "" : "s"} compared, ${bad3} differ. Nothing was changed: if the real API is right, update the mock in sim/ and the owner approves again.`
  );
};
var simDrift = (root2, args, out) => {
  if (args.length) throw new SimRefusal("usage: phaseproof sim drift");
  const both = bothRuns(root2);
  const made = both.online.scenarios.filter((scenario) => hasCalls(scenario)).map((scenario) => scenarioLines(both, scenario));
  const lines3 = made.flatMap((each) => each.lines);
  const missing3 = made.flatMap((each) => each.missing);
  report3(both, { lines: lines3, missing: missing3 }, out);
};

// src/sim/io/compare/keep-calls.ts
import { mkdirSync as mkdirSync13, writeFileSync as writeFileSync8 } from "node:fs";
import { join as join41 } from "node:path";
var answerOf = (keeping, mock) => {
  const { machine: machine2, file } = keeping;
  const compose = { root: machine2.root, project: projectName(machine2.root) };
  const url = `http://localhost:${mock.port}/__admin/requests`;
  const args = ["exec", "-T", mock.service, "curl", "-s", url];
  return machine2.docker.sync(renderedArgs(compose, file, args)).stdout;
};
var requestsOf = (answer5) => {
  const read3 = attempt(() => ({ list: journalList(answer5) }));
  return read3.ok ? read3.value : null;
};
var inOrder = (list) => {
  if (!Array.isArray(list)) throw new TypeError("the journal lists no requests");
  return list.map(keptCall).sort((a, b) => Number(a["at"]) - Number(b["at"])).map((call3) => Object.fromEntries(Object.entries(call3).filter(([key]) => key !== "at")));
};
var keepOne = (keeping, mock, { scenario, api }) => {
  const journal = requestsOf(answerOf(keeping, mock));
  if (!journal) return { error: "the mock did not return its request journal" };
  const calls = inOrder(journal.list);
  const text = `${JSON.stringify(scrub(calls, keeping.secrets))}
`;
  mkdirSync13(join41(keeping.dir, scenario), { recursive: true });
  writeFileSync8(join41(keeping.dir, scenario, `calls-${api}.json`), text);
  return { hash: sha256(text), n: calls.length };
};
var keepCalls = (keeping, scenario) => Object.fromEntries(
  Object.entries(keeping.manifest.mocks ?? {}).map(([api, mock]) => [
    api,
    keepOne(keeping, mock, { scenario, api })
  ])
);

// src/sim/io/environment/identity.ts
var ASK_TIMEOUT_MS2 = 2e4;
var ask2 = (docker, args) => {
  const asked2 = attempt(() => docker.sync(args, ASK_TIMEOUT_MS2));
  if (!asked2.ok || asked2.value.status !== 0) return null;
  return asked2.value.stdout.trim() || null;
};
var programOf3 = (docker) => {
  try {
    return docker.program();
  } catch (error) {
    if (!(error instanceof DockerError)) throw error;
    return null;
  }
};
var dockerIdentity = (docker) => {
  const path = programOf3(docker);
  if (!path) return { path: null, endpoint: null, daemonId: null };
  return {
    path,
    endpoint: process.env["DOCKER_HOST"] || ask2(docker, ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"]),
    daemonId: ask2(docker, ["info", "--format", "{{.ID}}"])
  };
};

// src/sim/io/environment/sign.ts
import { existsSync as existsSync20 } from "node:fs";
import { join as join42 } from "node:path";
var PLAIN = /^(?:hardlink:)?[0-9a-f]{64}$/;
var refuse4 = (message3) => {
  throw new ProofRefusal(message3);
};
var readySimulation = (root2) => {
  try {
    const manifest = loadManifest(root2);
    const scenarios = loadScenarios(root2, manifest);
    const noise = checkNoiseAgainst(manifest, scenarios);
    if (noise.length) throw new ScenarioError(noise.join("\n"));
    return { manifest, scenarios };
  } catch (error) {
    if (!(error instanceof ManifestError) && !(error instanceof ScenarioError)) throw error;
    return refuse4(`proof is required, but the simulation is not ready to sign:
${error.message}`);
  }
};
var plainFiles = (root2) => {
  const files = simDigests(root2);
  const odd = Object.entries(files).find(
    ([, digest]) => !PLAIN.test(digest) || digest.startsWith("hardlink:")
  );
  if (odd) {
    refuse4(
      `proof is required, and sim/ may hold plain files only. ${odd[0]} is a link, a hard link, too large or unreadable`
    );
  }
  return files;
};
var signedPlaces = (manifest) => {
  const overlay = overlayFile(manifest);
  if (!overlay.startsWith(`${SIM_DIR}/`)) {
    refuse4(
      `proof is required, but the overlay ${overlay} is outside sim/, so it would not be signed. Move it into sim/`
    );
  }
  const inside2 = (manifest.compose ?? []).find((file) => file.startsWith(`${SIM_DIR}/`));
  if (inside2) {
    refuse4(
      `proof is required, but ${inside2} is listed as one of the project's own compose files and sits under sim/. The project's services belong outside sim/`
    );
  }
  return overlay;
};
var modelsOf = (machine2, manifest, overlay) => {
  const files = manifest.compose ?? [];
  try {
    return {
      base: mergedModel(machine2, files),
      merged: mergedModel(machine2, [...files, overlay])
    };
  } catch (error) {
    const why = error instanceof Error ? error.message : void 0;
    return refuse4(`proof is required, but ${String(why)}`);
  }
};
var summaryOf2 = (machine2, manifest, overlay) => {
  const { base: base2, merged: merged3 } = modelsOf(machine2, manifest, overlay);
  const problems = overlayProblems(base2, merged3);
  const [first2] = problems;
  if (first2) {
    const more = problems.length > 1 ? ` (and ${problems.length - 1} more)` : "";
    refuse4(
      `the overlay is refused: service ${first2.service}, key ${first2.key}: ${first2.message}${more}`
    );
  }
  return overlaySummary(base2, merged3);
};
var signProof = (machine2) => {
  const { root: root2 } = machine2;
  const { manifest, scenarios } = readySimulation(root2);
  if (!scenarios.length) {
    refuse4("proof is required, but sim/scenarios/ has no scenario to sign");
  }
  const files = plainFiles(root2);
  const overlay = signedPlaces(manifest);
  const docker = dockerIdentity(machine2.docker);
  const isThere2 = existsSync20(join42(root2, overlay));
  if (isThere2 && !docker.daemonId) {
    refuse4(
      "proof is required: approve reads the merged compose configuration to check the overlay, and Docker is not answering. Start Docker, then approve again"
    );
  }
  const lines3 = isThere2 ? summaryOf2(machine2, manifest, overlay) : [];
  return { files, docker: docker.daemonId ? docker : null, lines: lines3 };
};

// src/sim/io/scenarios/run-worktree.ts
import { spawnSync as spawnSync9 } from "node:child_process";
import { mkdtempSync as mkdtempSync3, realpathSync as realpathSync6, rmSync as rmSync12 } from "node:fs";
import { tmpdir as tmpdir2 } from "node:os";
import { join as join43 } from "node:path";
var GIT_TIMEOUT_MS3 = 12e4;
var addWorktree = (root2, base2) => {
  if (typeof base2 !== "string") throw new TypeError("the approval's base commit is not text");
  const dir = realpathSync6(mkdtempSync3(join43(tmpdir2(), "phaseproof-base-")));
  const tree = join43(dir, "tree");
  const git6 = (...args) => spawnSync9("git", ["-c", `core.hooksPath=${join43(dir, "no-hooks")}`, ...args], {
    cwd: root2,
    encoding: "utf8",
    timeout: GIT_TIMEOUT_MS3
  });
  const remove4 = () => {
    git6("worktree", "remove", "--force", tree);
    rmSync12(dir, { recursive: true, force: true });
    git6("worktree", "prune");
  };
  const added2 = git6("worktree", "add", "--detach", tree, base2);
  if (added2.status !== 0) {
    remove4();
    const said = (added2.stderr || "").trim().split("\n").pop();
    refuse2(
      `git could not check out the approval's base commit ${base2.slice(0, 12)} into a temporary worktree: ${said}`
    );
  }
  return { tree, remove: remove4 };
};

// src/sim/io/scenarios/run-load.ts
var isReady = (found2) => Array.isArray(found2.scenario["steps"]);
var ready = (found2) => {
  if (!isReady(found2)) throw new TypeError(`${found2.file} lists no steps`);
  return found2;
};
var everything2 = (root2) => {
  try {
    const manifest = loadManifest(root2);
    const scenarios = loadScenarios(root2, manifest);
    const noise = checkNoiseAgainst(manifest, scenarios);
    if (noise.length) throw new ScenarioError(noise.join("\n"));
    return { manifest, scenarios };
  } catch (error) {
    if (!(error instanceof ManifestError) && !(error instanceof ScenarioError)) throw error;
    return refuse2(error.message);
  }
};
var loadRun = (root2, names2 = []) => {
  const { manifest, scenarios } = everything2(root2);
  if (!scenarios.length) {
    refuse2(
      "sim/scenarios/ has no scenario. Write one, or copy a template from templates/scenarios/"
    );
  }
  const unknown = names2.filter((name2) => !scenarios.some((found2) => found2.name === name2));
  if (unknown.length) {
    refuse2(
      `no such scenario in sim/scenarios/: ${unknown.slice(0, 3).join(", ")}. Scenarios: ` + scenarios.map(({ name: name2 }) => name2).join(", ")
    );
  }
  const chosen3 = names2.length ? scenarios.filter(({ name: name2 }) => names2.includes(name2)) : scenarios;
  return { manifest, scenarios: chosen3.map(ready) };
};

// src/sim/io/scenarios/run-warm.ts
var WARM_MS = 200;
var WARM_TRIES = 20;
var ASK_TIMEOUT_MS3 = 1e4;
var askArgs = (compose, mock) => [
  ...compose,
  "exec",
  "-T",
  mock.service,
  "curl",
  "-s",
  "-o",
  "/dev/null",
  "-w",
  "%{time_total}",
  "--max-time",
  "5",
  `http://localhost:${mock.port}/`
];
var isQuick = async (machine2, ask3, tries) => {
  await machine2.stopper.checkpoint();
  const asked2 = machine2.docker.sync(ask3, ASK_TIMEOUT_MS3);
  const seconds2 = Number(asked2.stdout);
  if (asked2.status === 0 && seconds2 > 0 && seconds2 * 1e3 < WARM_MS) return true;
  return tries > 1 && isQuick(machine2, ask3, tries - 1);
};
var warmMocks = async ({ machine: machine2, manifest, compose }, out) => {
  for (const [api, mock] of Object.entries(manifest.mocks ?? {})) {
    if (await isQuick(machine2, askArgs(compose, mock), WARM_TRIES)) continue;
    out(
      `mock ${api}: still slow after ${WARM_TRIES} warm-up requests. The run goes on, and the first scenario may fail because of it`
    );
  }
};

// src/sim/io/scenarios/run-cleanup.ts
var registerCleanup2 = (plan, held2) => {
  const { machine: machine2, project, runId } = plan;
  const { root: root2, stopper } = machine2;
  const undo2 = [
    stopper.on("keys", () => removeComposeFiles(root2)),
    stopper.on("faults", () => held2.faults?.undoAll("interrupt")),
    stopper.on("stamp", () => markInterrupted(root2, runId)),
    stopper.on("teardown", () => {
      teardown(machine2, project);
      return containerIds(machine2, project).length;
    }),
    stopper.on("worktree", () => held2.worktree?.remove())
  ];
  return () => {
    for (const takeBack of undo2) takeBack();
  };
};

// src/sim/io/scenarios/run-context.ts
import { mkdirSync as mkdirSync14 } from "node:fs";
import { join as join44 } from "node:path";
var MIN_SECRET = 6;
var secretsIn = (rendered) => {
  const services = rendered["services"];
  if (!isRecord(services)) throw new TypeError("the rendered compose file lists no services");
  const values = Object.values(services).flatMap((service) => {
    if (service === null) throw new TypeError("the rendered compose file has an empty service");
    return Object.entries(Object(propertyOf(service, "environment") ?? {})).flatMap(
      ([key, value2]) => SECRET_KEY.test(key) && typeof value2 === "string" && value2.length >= MIN_SECRET ? [value2] : []
    );
  });
  return [...new Set(values)];
};
var portsOf2 = (door) => Object.fromEntries(
  Object.entries(door).flatMap(
    ([service, port]) => typeof port === "string" || typeof port === "number" ? [[service, port]] : []
  )
);
var isFaultStep = (step7) => typeof step7["action"] === "string";
var isBrowserStep = (step7) => typeof step7["test"] === "string" && (step7["viewport"] === void 0 || typeof step7["viewport"] === "string") && (step7["timeout"] === void 0 || typeof step7["timeout"] === "number");
var browserStep = ({ plan, browser: browser2, base: base2, evidence: evidence2 }) => {
  const runs = [];
  return async (step7, at4) => {
    if (!browser2 || !isBrowserStep(step7)) {
      throw new TypeError("this run has no browser for the step");
    }
    const { spec, image } = browser2;
    return runBrowser(
      {
        machine: plan.machine,
        listed: plan.manifest.door,
        door: base2.door,
        dir: base2.dir,
        spec,
        image,
        references: plan.options.references ?? null,
        hide: base2.hide,
        at: at4,
        nextRun: () => runs.push(at4.label) - 1,
        keep: (entries2) => void evidence2.push(...entries2)
      },
      step7
    );
  };
};
var faultsFor = (faults) => ({
  ...faults,
  apply: (step7) => {
    if (!isFaultStep(step7)) throw new TypeError("the fault step names no action");
    return faults.apply(step7);
  }
});
var playable = (plan, { up: up2 }, browser2) => {
  const { machine: machine2, manifest, options, env, scenarios, runId } = plan;
  const faults = createFaults({ machine: machine2, manifest, online: Boolean(options.online) });
  const sources = { manifest, scenarios: scenarios.map(({ scenario }) => scenario) };
  const secrets = secretsIn(up2.rendered);
  const dir = join44(cacheDir(machine2.root), runId);
  const hide = makeRedactor(env.secretsOf(machine2.root, sources)).text;
  mkdirSync14(dir, { recursive: true });
  const evidence2 = [];
  const base2 = {
    machine: machine2,
    manifest,
    file: up2.file,
    door: portsOf2(up2.door),
    secrets,
    dir,
    hide,
    faults: faultsFor(faults)
  };
  const context = { ...base2, browser: browserStep({ plan, browser: browser2, base: base2, evidence: evidence2 }) };
  return { context, faults, evidence: evidence2 };
};

// src/sim/io/scenarios/run-finish.ts
import { join as join45 } from "node:path";

// src/sim/scenarios/run-record.ts
var whyNotProof = (doubts) => {
  const { before, after, isOnline } = doubts;
  const found2 = [
    [
      before.code === null || after.code === null,
      "git could not list the code, so this run is not tied to it"
    ],
    [before.code !== after.code, "code changed during the run"],
    [
      doubts.browserMode === "host",
      "browser not sealed: a browser step ran on the host, which can reach anything this machine can"
    ],
    [isOnline, "this run had the network on: it is not sealed, so it is never proof"],
    [!isOnline && !doubts.isSealed, "the simulation was not sealed when the run ended"],
    [doubts.isSimChanged, "sim/ changed during the run"],
    [doubts.isUnsigned, "this phase requires proof and sim/ is not signed yet"],
    [!doubts.isApproved, "this phase is not approved yet"]
  ];
  return found2.filter(([applies]) => applies).map(([, why]) => why);
};

// src/sim/io/scenarios/run-finish.ts
var versionsOf = (plan, tree) => {
  const { root: root2 } = plan.machine;
  const base2 = tree ? plan.base : plan.base ?? gitHead(root2);
  const code = fingerprintOf(tree ?? root2, plan.phase ?? "00", { kind: "code", base: base2 });
  return { code, sim: simHash(simDigests(root2)) };
};
var sealOf = (plan, { up: up2 }, end) => {
  if (plan.options.online) {
    return {
      start: { sealed: false, probe: null },
      end: { sealed: false, reasons: ["the network was on for this run"] }
    };
  }
  return {
    start: { sealed: true, probe: up2.probe },
    end: { sealed: end.sealed, reasons: end.reasons.map(({ reason: reason2 }) => reason2) }
  };
};
var imagesOf2 = ({ built: built2 }, end) => Object.fromEntries(
  Object.entries(built2).map(([service, how]) => {
    const box = end.raw.find((container) => serviceOf(container) === service);
    return [service, { ...how, id: at(box, "Image") ?? null }];
  })
);
var usedBy = (end) => Object.fromEntries(
  end.raw.map((container) => [
    serviceOf(container),
    { image: at(container, "Config", "Image") ?? null, id: at(container, "Image") ?? null }
  ])
);
var browserNote = ({ spec, image }) => {
  if (spec.mode === "host") return { mode: "host", sealed: false, note: "browser not sealed" };
  if (!image) throw new TypeError("container mode has no image");
  return {
    mode: "container",
    sealed: true,
    playwright: spec.version,
    image: image.ref,
    imageId: image.id
  };
};
var doubtsOf = (plan, ran2, { end, after, isSigned: isSigned2 }) => {
  const { phase, approval, isRequired, options, machine: machine2 } = plan;
  const { before, browser: browser2 } = ran2;
  const isOnline = Boolean(options.online);
  return whyNotProof({
    before,
    after,
    browserMode: browser2?.spec.mode ?? null,
    isOnline,
    isSealed: end.sealed,
    isSimChanged: before.sim !== after.sim || isSigned2 && changedSim(machine2.root, String(phase)).length > 0,
    isUnsigned: isRequired && !isSigned2 && !isOnline,
    isApproved: Boolean(approval)
  });
};
var recordOf2 = (plan, ran2, judged3) => {
  const { options, machine: machine2, project, phase, runId, tag } = plan;
  const { before, browser: browser2, started, playing, scenarios } = ran2;
  const { end, after, isSigned: isSigned2 } = judged3;
  const { online, ref: ref2 } = options;
  const why = doubtsOf(plan, ran2, judged3);
  return {
    at: (/* @__PURE__ */ new Date()).toISOString(),
    phase,
    run: runId,
    ref: ref2,
    role: tag,
    ...online ? { online: { addresses: online.addresses } } : {},
    commit: gitHead(machine2.root),
    base: ref2 === "base" ? plan.base : null,
    project,
    note: ref2 === "base" ? "ran the old code with the current compose files and the current sim/" : void 0,
    fingerprint: { before: before.code, after: after.code },
    seal: sealOf(plan, started, end),
    sim: { before: before.sim, after: after.sim, signed: isSigned2 },
    images: imagesOf2(started, end),
    used: usedBy(end),
    scenarios,
    ...browser2 ? { browser: browserNote(browser2) } : {},
    ...playing.evidence.length ? { evidence: playing.evidence } : {},
    counts: why.length === 0,
    why
  };
};
var finishRun = (plan, ran2) => {
  const { machine: machine2, project, manifest, options, runId, phase } = plan;
  const { root: root2 } = machine2;
  noteAfter(machine2, project);
  const end = judgeNow(machine2, project, doorSpec(manifest.door));
  const after = versionsOf(plan, ran2.tree);
  const isSigned2 = Boolean(plan.isRequired && propertyOf(plan.approval, "proof")) && !options.online;
  const record3 = recordOf2(plan, ran2, { end, after, isSigned: isSigned2 });
  writeJson(join45(runsDir(root2), `${runId}.json`), record3);
  if (ran2.playing.evidence.length) {
    const earlier = propertyOf(options.references?.record, "run");
    keepNewest(root2, {
      phase: phase ?? "none",
      run: runId,
      cacheDir: cacheDir(root2),
      protect: typeof earlier === "string" ? [earlier] : []
    });
  }
  return { record: record3, dir: ran2.playing.context.dir };
};

// src/sim/io/scenarios/run-plan.ts
import { randomBytes as randomBytes2 } from "node:crypto";

// src/sim/io/scenarios/run-signature.ts
var otherDocker = (signed, now2) => `this phase was approved against another Docker (${String(propertyOf(signed, "endpoint"))}, daemon ${String(propertyOf(signed, "daemonId")).slice(0, 12)}); this one is ${now2.endpoint ?? "not answering"}, daemon ${String(now2.daemonId ?? "unknown").slice(0, 12)}. The owner approves again`;
var unanswered = () => ({
  path: null,
  endpoint: process.env["DOCKER_HOST"] || null,
  daemonId: null
});
var signedDocker = (env, phase, approval) => {
  const signed = propertyOf(propertyOf(approval, "proof"), "docker");
  const path = propertyOf(signed, "path");
  if (!path) {
    return refuse2(
      "this phase requires proof, but its approval recorded no docker program (Docker was not found when the owner approved). The owner approves again with Docker running"
    );
  }
  if (typeof path !== "string") return refuse2(otherDocker(signed, unanswered()));
  const docker = env.docker(path);
  const now2 = dockerIdentity(docker);
  const isSame4 = now2.endpoint === propertyOf(signed, "endpoint") && now2.daemonId === propertyOf(signed, "daemonId");
  if (!isSame4) refuse2(otherDocker(signed, now2));
  const moved2 = changedSim(env.root, phase);
  if (moved2.length) {
    refuse2(
      `sim/ differs from what the owner signed: ${moved2.slice(0, 5).join(", ")}. The owner approves again`
    );
  }
  return docker;
};

// src/sim/io/scenarios/run-plan.ts
var approvedOf = (root2) => {
  const phase = currentPhase(root2);
  const approval = phase ? readJson(approvalFile(root2, phase), null) : null;
  const base2 = propertyOf(approval, "base") ?? propertyOf(approval, "head") ?? null;
  return {
    phase,
    approval,
    base: base2,
    isRequired: Boolean(phase) && proofRequired(root2, String(phase))
  };
};
var isSigned = ({ isRequired, approval }) => isRequired && Boolean(propertyOf(approval, "proof"));
var stuckText = (stuck) => stuck.map((fault3) => {
  const target = propertyOf(fault3, "service") ?? propertyOf(fault3, "api");
  return `${String(propertyOf(fault3, "action"))} ${String(target)}`;
}).join(", ");
var refuseBusy = (machine2, project) => {
  const stuck = activeFaults(machine2.root);
  if (stuck.length) {
    refuse2(
      `a fault is still active from an earlier run (${stuckText(stuck)}). Run phaseproof sim down to clear it, then run this again`
    );
  }
  if (containerIds(machine2, project).length) {
    refuse2(
      `a simulation of this project already exists (compose project ${project}). Run phaseproof sim down first`
    );
  }
};
var tagOf = ({ online, ref: ref2 }) => {
  if (online) return "online";
  return ref2 === "base" ? "before" : "after";
};
var planRun = (env, options, out) => {
  const { root: root2, stopper } = env;
  const toRun = loadRun(root2, options.names);
  const approved = approvedOf(root2);
  const { phase, approval, base: base2 } = approved;
  if (options.ref === "base" && !base2) {
    refuse2("this phase has no approval yet, so it has no base commit: only --ref head can run");
  }
  if (!approval) {
    out(
      "this phase is not approved yet, so this runs the code as it is (--ref head) and cannot count as proof"
    );
  }
  const project = projectName(root2);
  const docker = isSigned(approved) && !options.online ? signedDocker(env, String(phase), approval) : env.docker(null);
  const machine2 = { root: root2, stopper, docker };
  refuseBusy(machine2, project);
  const tag = tagOf(options);
  const runId = `phase-${phase ?? "none"}-${tag}-${randomBytes2(4).toString("hex")}`;
  return { ...toRun, ...approved, env, options, machine: machine2, project, tag, runId };
};

// src/sim/io/scenarios/run-scenarios.ts
import { mkdirSync as mkdirSync15, writeFileSync as writeFileSync9 } from "node:fs";
import { join as join46 } from "node:path";
var clearJournals = (plan, { compose, name: name2, out }) => {
  for (const [api, mock] of Object.entries(plan.manifest.mocks ?? {})) {
    const cleared = plan.machine.docker.sync([
      ...compose,
      "exec",
      "-T",
      mock.service,
      "curl",
      "-s",
      "-f",
      "-X",
      "DELETE",
      `http://localhost:${mock.port}/__admin/requests`
    ]);
    if (cleared.status === 0) continue;
    out(`mock ${api}: its list of calls could not be cleared, so ${name2} may count earlier ones`);
  }
};
var playOne = async (plan, { context, out }, { name: name2, file, scenario }) => {
  const played2 = await plan.machine.stopper.settle(runScenario(context, { name: name2, scenario }, out));
  const calls = keepCalls(context, name2);
  const text = `${JSON.stringify(scenario)}
`;
  mkdirSync15(join46(context.dir, name2), { recursive: true });
  writeFileSync9(join46(context.dir, name2, "scenario.json"), text);
  const kept2 = Object.keys(calls).length ? { calls } : {};
  return { file, def: sha256(text), ...played2, ...kept2 };
};
var playAll = async (plan, playing, out) => {
  const { machine: machine2, manifest, project, scenarios, options } = plan;
  const compose = renderedArgs({ root: machine2.root, project }, playing.context.file, []);
  if (!options.online) {
    await machine2.stopper.settle(warmMocks({ machine: machine2, manifest, compose }, out));
  }
  const results = [];
  for (const loaded of scenarios) {
    out(`scenario ${loaded.name}: ${String(loaded.scenario["title"])}`);
    clearJournals(plan, { compose, name: loaded.name, out });
    results.push(await playOne(plan, { ...playing, out }, loaded));
  }
  return results;
};

// src/sim/io/scenarios/run-model.ts
import { isAbsolute as isAbsolute7, join as join47, relative as relative4, resolve as resolve5 } from "node:path";
import { realpathSync as realpathSync7 } from "node:fs";
var within = (root2, path) => {
  for (const base2 of /* @__PURE__ */ new Set([resolve5(root2), realpathSync7(root2)])) {
    const rel = relative4(base2, resolve5(path));
    if (!rel.startsWith("..") && !isAbsolute7(rel)) return rel;
  }
  return null;
};
var fromSupplied = (plan, { name: name2, service }, id) => {
  if (!propertyOf(service, "build")) {
    refuse2(`${name2} is not built from the repo, so there is no before image to supply for it`);
  }
  const kept2 = Object.fromEntries(Object.entries(service).filter(([key]) => key !== "build"));
  const ref2 = plan.options.images[name2];
  return {
    service: { ...kept2, image: id, pull_policy: "never" },
    built: { how: "image supplied, not built here", ...ref2 === void 0 ? {} : { ref: ref2 } }
  };
};
var movedExtras = (root2, tree, extras2) => {
  const entries2 = Object.entries(Object(extras2)).map(([name2, from]) => {
    const rel = typeof from === "string" && isAbsolute7(from) ? within(root2, from) : null;
    return [name2, rel === null ? from : join47(tree, rel)];
  });
  return Object.fromEntries(entries2);
};
var movedBuild = (plan, { name: name2, build: build2, tree }) => {
  const context = propertyOf(build2, "context");
  if (typeof context !== "string") throw new TypeError(`the build of ${name2} has no context`);
  const rel = within(plan.machine.root, context);
  if (rel === null) {
    refuse2(
      `the build context of ${name2} is outside the project, so it cannot be checked out at the base commit`
    );
  }
  const extras2 = propertyOf(build2, "additional_contexts");
  return {
    ...build2,
    context: join47(tree, String(rel)),
    ...extras2 ? { additional_contexts: movedExtras(plan.machine.root, tree, extras2) } : {}
  };
};
var builtHere = (plan, { name: name2, service }, tree) => {
  const build2 = Object(propertyOf(service, "build"));
  const image = `${plan.project}-${plan.tag}-${name2}`.toLowerCase();
  const how = tree ? `built here from the base commit ${String(plan.base).slice(0, 12)}` : "built here from the code as it is";
  const moved2 = tree ? { build: movedBuild(plan, { name: name2, build: build2, tree }) } : {};
  return { service: { ...service, ...moved2, image }, built: { how } };
};
var changed2 = (plan, sources, [name2, service]) => {
  if (service === null || service === void 0) {
    throw new TypeError(`the rendered compose file has no settings for ${name2}`);
  }
  const fields3 = Object(service);
  const id = sources.supplied[name2];
  if (id) return fromSupplied(plan, { name: name2, service: fields3 }, id);
  if (propertyOf(fields3, "build")) return builtHere(plan, { name: name2, service: fields3 }, sources.tree);
  return { service, built: null };
};
var rewriteModel = (plan, sources, model) => {
  const services = model["services"];
  const all = Object.entries(Object(services ?? {})).map(
    (entry2) => [entry2[0], changed2(plan, sources, entry2)]
  );
  for (const name2 of Object.keys(sources.supplied)) {
    if (!propertyOf(services, name2)) {
      refuse2(
        `${name2} is not a service of this simulation, so there is no before image to supply for it`
      );
    }
  }
  const built2 = Object.fromEntries(
    all.flatMap(([name2, { built: built3 }]) => built3 ? [[name2, built3]] : [])
  );
  const next2 = Object.fromEntries(all.map(([name2, { service }]) => [name2, service]));
  return { model: services ? { ...model, services: next2 } : model, built: built2 };
};

// src/sim/io/scenarios/run-up.ts
var imageIds = (machine2, supplied) => Object.fromEntries(
  Object.entries(supplied).map(([service, image]) => {
    const asked2 = machine2.docker.sync(["image", "inspect", "--format", "{{.Id}}", image]);
    if (asked2.status !== 0 || !asked2.stdout.trim()) {
      refuse2(
        `the image ${image} for ${service} is not present locally. phaseproof does not pull it: pull or build it first`
      );
    }
    return [service, asked2.stdout.trim()];
  })
);
var built = async (plan, spec, out) => {
  const { machine: machine2, project } = plan;
  try {
    checkFiles(machine2.root, spec.version);
    out(
      `building the browser image from ${imageRef(spec.version).split("@")[0]} and sim/browser/package-lock.json (the network is on until the simulation is sealed)`
    );
    return await machine2.stopper.settle(buildImage(machine2, spec.version, project));
  } catch (error) {
    if (error instanceof BrowserFail) return refuse2(error.message);
    throw error;
  }
};
var browserFor = async (plan, out) => {
  const spec = browserSpec(plan.manifest);
  if (!spec || !usesBrowser(plan.scenarios)) return null;
  return { spec, image: spec.mode === "container" ? await built(plan, spec, out) : null };
};
var announce2 = ({ tag, base: base2, options }, out) => {
  if (options.online) {
    out("building and starting the simulation with the network on");
    return;
  }
  const from = options.ref === "base" ? ` from the base commit ${String(base2).slice(0, 12)}` : "";
  out(
    `building and starting the ${tag} simulation${from} (images are built with the network on, then it is sealed)`
  );
};
var startUp = async (plan, sources, out) => {
  const { machine: machine2, runId, options } = plan;
  const { online } = options;
  const held2 = { built: {} };
  const rewrite = (model) => {
    const mine = rewriteModel(plan, sources, model);
    setField(held2, "built", mine.built);
    return online ? online.rewrite(mine.model) : mine.model;
  };
  announce2(plan, out);
  const up2 = await machine2.stopper.settle(
    simUp(machine2, () => {
    }, { run: runId, rewrite, online: Boolean(online) })
  );
  return { up: up2, built: held2.built };
};

// src/sim/io/scenarios/run-once.ts
var checkout = ({ machine: machine2, options, base: base2 }, held2) => {
  if (options.ref !== "base") return null;
  if (options.worktree) return options.worktree.tree;
  const worktree = addWorktree(machine2.root, base2);
  setField(held2, "worktree", worktree);
  return worktree.tree;
};
var playRun = async (plan, held2, out) => {
  const supplied = imageIds(plan.machine, plan.options.images);
  const tree = checkout(plan, held2);
  const before = versionsOf(plan, tree);
  const browser2 = await browserFor(plan, out);
  const started = await startUp(plan, { supplied, tree }, out);
  const playing = playable(plan, started, browser2);
  setField(held2, "faults", playing.faults);
  const scenarios = await playAll(plan, playing, out);
  return finishRun(plan, { before, tree, browser: browser2, started, playing, scenarios });
};
var runOnce = async (env, options, out) => {
  const plan = planRun(env, options, out);
  const { machine: machine2, project } = plan;
  const held2 = { worktree: null, faults: null };
  const stopGuard = registerCleanup2(plan, held2);
  try {
    return await playRun(plan, held2, out);
  } finally {
    await machine2.stopper.checkpoint();
    try {
      teardown(machine2, project);
    } finally {
      held2.worktree?.remove();
    }
    await machine2.stopper.checkpoint();
    stopGuard();
    await machine2.stopper.checkpoint();
  }
};
var simRun = async (env, { args, out, io = {} }) => {
  const { online: isOnline, ...parsed2 } = parseRunArgs(args);
  const online = isOnline ? await onlineSetup(env.root, out, io) : null;
  const { record: record3 } = await runOnce(env, { ...parsed2, online }, out);
  if (summary(record3, out)) return;
  refuse2(
    record3.scenarios.some((scenario) => !scenario.ok) ? "a scenario failed" : "this run cannot count as proof"
  );
};

// src/sim/io/compare/captures.ts
import { readFileSync as readFileSync15 } from "node:fs";
import { join as join48 } from "node:path";

// src/sim/compare/verdict.ts
import { isDeepStrictEqual as isDeepStrictEqual4 } from "node:util";
var ROLES2 = ["before", "before (second run)", "after"];
var failedIn2 = (name2, runs) => {
  const found2 = runs.map((run3, i) => ({
    scenario: run3.record.scenarios.find((ran2) => ran2.name === name2),
    role: ROLES2[i]
  }));
  const bad3 = found2.find(({ scenario }) => !scenario?.ok);
  if (!bad3) return null;
  const step7 = bad3.scenario?.steps.find((ran2) => !ran2.ok);
  const why = bad3.scenario ? `step ${String(step7?.["n"])} failed (${String(step7?.["why"])})` : "the scenario did not run";
  return { name: name2, status: "failed", note: `${bad3.role} run: ${why}`, changed: [], noisy: [] };
};
var fieldsOf2 = (value2) => Object.keys(Object(value2 ?? {}));
var fieldOf = (value2, field2) => {
  if (value2 === null || value2 === void 0) return void 0;
  const fields3 = Object(value2);
  return fields3[field2];
};
var fieldsSeen = ([c1, c2, c3]) => Object.keys(c3).flatMap((capture) => {
  const names2 = new Set([c1, c2, c3].flatMap((captures2) => fieldsOf2(captures2[capture])));
  return [...names2].map((field2) => ({
    capture,
    field: field2,
    values: [
      fieldOf(c1[capture], field2),
      fieldOf(c2[capture], field2),
      fieldOf(c3[capture], field2)
    ]
  }));
});
var sorted = ({ name: name2, captures: captures2 }, rules) => {
  const out = { changed: [], noisy: [], same: [] };
  for (const { capture, field: field2, values } of fieldsSeen(captures2)) {
    const rule = rules.find(
      (one) => one.scenario === name2 && one.capture === capture && one.field === field2
    );
    if (rule?.rule === "ignore") continue;
    const [x, y, z] = values.map((value2) => normalise(value2, rule));
    if (!isDeepStrictEqual4(x, y)) out.noisy.push({ capture, field: field2, was: x, then: y });
    else if (!isDeepStrictEqual4(x, z)) out.changed.push({ capture, field: field2, before: x, after: z });
    else out.same.push({ capture, field: field2, before: x, after: z });
  }
  return out;
};
var verdictOf3 = (compared3, rules) => {
  const { name: name2, screens } = compared3;
  const { changed: changed3, noisy, same } = sorted(compared3, rules);
  const isNoisy = noisy.length > 0 || screens.some((screen) => screen.status === "noisy");
  const hasMoved = screens.some((screen) => ["changed", "new", "gone"].includes(screen.status));
  const moved2 = changed3.length > 0 || hasMoved ? "changed" : "unchanged";
  const status3 = isNoisy ? "noisy" : moved2;
  return { name: name2, status: status3, changed: changed3, noisy, same, ...screens.length ? { screens } : {} };
};

// src/sim/io/compare/captures.ts
var seenBy2 = (folder, scenario, step7) => {
  const text = () => {
    try {
      return readFileSync15(join48(folder, `${String(step7["label"])}.json`), "utf8");
    } catch (error) {
      throw new SimRefusal(
        `what ${scenario} step ${String(step7["n"])} saw is missing from .phaseproof/cache/sim/. Run it again`,
        { cause: error }
      );
    }
  };
  const found2 = text();
  if (sha256(found2) !== step7["hash"]) {
    throw new SimRefusal(
      `what ${scenario} step ${String(step7["n"])} saw does not match the hash in its record, so it was changed after the run. Run it again`
    );
  }
  const kept2 = parseJson(found2);
  if (kept2 === null) throw new TypeError(`a step of ${scenario} saw nothing`);
  return propertyOf(kept2, "capture") ?? {};
};
var captures = (run3, scenario) => {
  const found2 = run3.record.scenarios.find((ran2) => ran2.name === scenario);
  const named5 = (found2?.steps ?? []).flatMap((step7) => {
    const name2 = step7["capture"];
    if (!name2) return [];
    return [[String(name2), seenBy2(join48(run3.dir, scenario), scenario, step7)]];
  });
  return Object.fromEntries(named5);
};
var compareScenario = (name2, runs, rules) => {
  const failed3 = failedIn2(name2, runs);
  if (failed3) return failed3;
  const [b1, b2, a] = runs;
  const seen = [captures(b1, name2), captures(b2, name2), captures(a, name2)];
  return verdictOf3({ name: name2, captures: seen, screens: compareScreens(name2, runs) }, rules);
};

// src/sim/io/compare/compare.ts
import { randomBytes as randomBytes3 } from "node:crypto";
import { join as join49 } from "node:path";
var lastCompareFile = (root2, phase) => ppPath(root2, "runs", `phase-${phase}-compare.json`);
var asked = (root2, argv) => {
  const args = parseRunArgs(["--ref", "base", ...argv]);
  const toRun = loadRun(root2, args.names);
  const phase = currentPhase(root2);
  const approval = phase ? readJson(approvalFile(root2, phase), null) : null;
  if (!phase || !approval) {
    throw new SimRefusal(
      'compare needs an approved phase: its base commit is what "before" is built from, and its scope says what should change'
    );
  }
  const listed9 = scopeList(scopeText(root2, phase), SCOPE_LINES.changesBehaviour);
  return { ...toRun, args, phase, approval, listed: listed9 };
};
var runSide = async (env, args, side) => {
  const { ref: ref2, role: role2, worktree, references, out } = side;
  out(`--- ${role2}`);
  const startedAt = Date.now();
  const options = {
    ref: ref2,
    names: args.names,
    images: ref2 === "base" ? args.images : {},
    worktree: ref2 === "base" ? worktree : null,
    references
  };
  const done = await runOnce(env, options, out);
  out(`    ${Math.round((Date.now() - startedAt) / 1e3)} s`);
  return done;
};
var threeRuns = async (env, { args, approval }, out) => {
  const { root: root2, stopper } = env;
  const held2 = { worktree: null };
  const stop2 = stopper.on("worktree", () => held2.worktree?.remove());
  try {
    const base2 = propertyOf(approval, "base") ?? propertyOf(approval, "head");
    const worktree = addWorktree(root2, base2);
    setField(held2, "worktree", worktree);
    const before = { ref: "base", worktree, out };
    const first2 = await runSide(env, args, { ...before, role: "before", references: null });
    const role2 = "before again, to see what moves by itself";
    const second = await runSide(env, args, { ...before, role: role2, references: first2 });
    const after = { ref: "head", role: "after", worktree, references: first2, out };
    return [first2, second, await runSide(env, args, after)];
  } finally {
    held2.worktree?.remove();
    stop2();
    await stopper.checkpoint();
  }
};
var imagesLine = ([first2]) => Object.entries(first2.record.images).map(
  ([service, image]) => image.ref ? `${service} is ${image.ref} (${String(image.id).slice(0, 19)}), an image supplied, not built here` : `${service} ${image.how}`
).join("; ");
var sayResults = (runs, { results, startedAt }, out) => {
  const count3 = (status3) => results.filter((verdict) => verdict.status === status3).length;
  const seconds2 = Math.round((Date.now() - startedAt) / 1e3);
  out(
    `${count3("changed")} changed, ${count3("unchanged")} unchanged, ${count3("noisy")} noisy, ${count3("failed")} failed, in ${seconds2} s`
  );
  out(`before: ${imagesLine(runs)}`);
};
var keptResult = ({ name: name2, status: status3, changed: changed3, noisy, screens }) => ({
  name: name2,
  status: status3,
  fields: [...changed3, ...noisy].map(({ capture, field: field2 }) => `${capture}.${field2}`),
  ...screens ? { screens } : {}
});
var keep2 = (root2, comparison, notRun2) => {
  const { phase, runs, results, problems, listed: listed9 } = comparison;
  const record3 = {
    phase,
    runs: runs.map(({ record: record4 }) => record4.run),
    listed: listed9,
    ...notRun2.length ? { notRun: notRun2 } : {},
    results: results.map(keptResult),
    problems
  };
  writeJson(join49(runsDir(root2), `compare-${randomBytes3(4).toString("hex")}.json`), record3);
  writeJson(lastCompareFile(root2, phase), record3);
};
var compare = async (env, argv, out) => {
  const wanted = asked(env.root, argv);
  const { manifest, phase, listed: listed9 } = wanted;
  const startedAt = Date.now();
  const runs = await threeRuns(env, wanted, out);
  const names2 = runs[2].record.scenarios.map(({ name: name2 }) => name2);
  const notRun2 = loadScenarios(env.root, manifest).map(({ name: name2 }) => name2).filter((name2) => !names2.includes(name2));
  const results = names2.map((name2) => compareScenario(name2, runs, manifest.noise ?? []));
  out("--- compared");
  for (const verdict of results) for (const line of describe3(verdict)) out(line);
  const problems = judge2(results, listed9, runs);
  sayResults(runs, { results, startedAt }, out);
  const comparison = { phase, runs, results, problems, listed: listed9 };
  keep2(env.root, comparison, notRun2);
  return comparison;
};
var simCompare = async (env, argv, out) => {
  const { problems } = await compare(env, argv, out);
  if (!problems.length) return;
  const listed9 = problems.map((problem3) => `  ${problem3}`).join("\n");
  throw new SimRefusal(`the comparison does not hold:
${listed9}`);
};

// src/sim/io/environment/env-files.ts
import { readdirSync as readdirSync13 } from "node:fs";
import { join as join50 } from "node:path";
var MAX_ENV_FILES = 200;
var MAX_DIRS = 5e3;
var ENV_FILE = /^\.env(\..*)?$|\.env$|^\.envrc$/;
var SKIP_DIRS = /* @__PURE__ */ new Set(["node_modules", ".git", ".phaseproof", "vendor"]);
var entriesOf3 = (folder) => {
  const read3 = attempt(() => readdirSync13(folder, { withFileTypes: true }));
  return read3.ok ? read3.value.sort((x, y) => x.name < y.name ? -1 : 1) : null;
};
var paths = (rel, entries2, takes) => entries2.filter(takes).map(({ name: name2 }) => rel ? `${rel}/${name2}` : name2);
var isSearched = (entry2) => entry2.isDirectory() && !SKIP_DIRS.has(entry2.name);
var isEnvFile = (entry2) => !entry2.isDirectory() && ENV_FILE.test(entry2.name);
var lookInto = (root2, rel) => {
  const entries2 = entriesOf3(join50(root2, rel));
  if (!entries2) return { folders: [], files: [], unreadable: [`${rel || "."}/`] };
  const folders2 = paths(rel, entries2, isSearched);
  return { folders: folders2, files: paths(rel, entries2, isEnvFile), unreadable: [] };
};
var envFiles = (root2) => {
  const folders2 = [""];
  const found2 = [];
  const unreadable3 = [];
  for (const [at4, rel] of folders2.entries()) {
    if (at4 >= MAX_DIRS) break;
    const looked = lookInto(root2, rel);
    for (const folder of looked.folders) folders2.push(folder);
    for (const file of looked.files) found2.push(file);
    for (const folder of looked.unreadable) unreadable3.push(folder);
  }
  const unsearched = Math.max(0, folders2.length - MAX_DIRS);
  const files = found2.slice(0, MAX_ENV_FILES).sort();
  return { files, skipped: found2.slice(MAX_ENV_FILES), unreadable: unreadable3, unsearched };
};

// src/sim/io/environment/secrets.ts
import { lstatSync as lstatSync16, readFileSync as readFileSync16, statSync as statSync7 } from "node:fs";
import { join as join51 } from "node:path";
var MAX_ENV_BYTES = 256 * 1024;
var isStillThere = (file, error) => {
  const looked = attempt(() => lstatSync16(file).isFile());
  if (!looked.ok) return true;
  return looked.value || !isRecord(error) || error["code"] !== "ENOENT";
};
var textOf2 = (file) => {
  try {
    if (!statSync7(file).isFile() || statSync7(file).size > MAX_ENV_BYTES) {
      throw new Error("too large");
    }
    return { text: readFileSync16(file, "utf8") };
  } catch (error) {
    return { isUnread: isStillThere(file, error) };
  }
};
var fromFile = (root2, rel, services) => {
  const read3 = textOf2(join51(root2, rel));
  const nothing2 = { rel, values: [], isUnread: false, isCrowded: false, names: [] };
  if (!("text" in read3)) return { ...nothing2, isUnread: read3.isUnread };
  const names2 = /* @__PURE__ */ new Set();
  const crowded = /* @__PURE__ */ new Set();
  const values = readEnv(read3.text, {
    shell: rel.split("/").pop() === ".envrc",
    services,
    crowded: () => crowded.add(rel),
    unread: (name2) => names2.add(name2)
  });
  return { ...nothing2, values, isCrowded: crowded.size > 0, names: [...names2] };
};
var isListing = (value2) => typeof value2 === "object" && value2 !== null;
var listedIn = (manifest) => {
  const list = (isListing(manifest) ? manifest.redact : void 0) ?? [];
  if (!Array.isArray(list)) throw new TypeError('"redact" in sim.json is not a list');
  return list;
};
var isShort2 = (value2) => {
  if (value2 === null) throw new TypeError('"redact" in sim.json holds null');
  const length = typeof value2 === "string" ? value2.length : propertyOf(value2, "length");
  return Number(length) < MIN_LENGTH;
};
var servicesOf2 = (manifest) => Object.keys(Object(propertyOf(manifest, "services") ?? {}));
var collectSecrets = (root2, { manifest = {}, scenarios = [] } = {}) => {
  const services = servicesOf2(manifest);
  const listed9 = listedIn(manifest);
  const env = envFiles(root2);
  const read3 = env.files.map((rel) => fromFile(root2, rel, services));
  const values = [
    ...listed9,
    ...read3.flatMap((file) => file.values),
    ...headerValues({ scenarios })
  ];
  const all = [...new Set(values.flatMap(hideable))];
  return {
    secrets: all.slice(0, MAX_SECRETS),
    dropped: Math.max(0, all.length - MAX_SECRETS),
    skipped: env.skipped,
    unsearched: env.unsearched,
    short: listed9.filter(isShort2).length,
    unread: [...env.unreadable, ...read3.filter((file) => file.isUnread).map((file) => file.rel)],
    crowded: read3.filter((file) => file.isCrowded).map((file) => file.rel),
    unclear: read3.filter((file) => file.names.length > 0).map(({ rel, names: names2 }) => ({ file: rel, names: names2 }))
  };
};

// src/proof/refusal.ts
var ReportRefusal = class extends Error {
};

// src/proof/args.ts
var USAGE4 = "usage: phaseproof proof [--no-run] [--zip] [--single-file] [--out <folder>] [--before-image <service>=<image>]...";
var usage = () => {
  throw new ReportRefusal(USAGE4);
};
var valueOf = (flag, rest2) => {
  const next2 = rest2.next();
  const value2 = next2.done ? "" : next2.value;
  if (!value2 || flag === "--out" && value2.startsWith("--")) return usage();
  return { flag, value: value2 };
};
var optionOf = (word2, rest2) => {
  if (word2 === "--no-run" || word2 === "--zip" || word2 === "--single-file") return { flag: word2 };
  return word2 === "--out" || word2 === "--before-image" ? valueOf(word2, rest2) : usage();
};
var optionsOf2 = (args) => {
  const rest2 = args.values();
  const found2 = [];
  for (const word2 of rest2) found2.push(optionOf(word2, rest2));
  return found2;
};
var parseProofArgs = (args) => {
  const options = optionsOf2(args);
  const has = (flag) => options.some((option) => option.flag === flag);
  const outs = options.flatMap((option) => option.flag === "--out" ? [option.value] : []);
  if (outs.length > 1) return usage();
  const before = options.flatMap(
    (option) => option.flag === "--before-image" ? [option.flag, option.value] : []
  );
  const run3 = !has("--no-run");
  if (!run3 && before.length) {
    throw new ReportRefusal("--no-run starts nothing, so it takes no --before-image");
  }
  return { run: run3, zip: has("--zip"), single: has("--single-file"), out: outs[0] ?? null, before };
};

// src/proof/page/render.ts
import { createHash as createHash3 } from "node:crypto";

// src/proof/page/format.ts
var clip2 = (value2, max) => {
  const text = String(value2 ?? "");
  return text.length > max ? `${text.slice(0, max)} ... (cut, ${text.length} characters in all)` : text;
};
var short = (value2, max = 600) => clip2(value2, max);
var asJson = (value2) => clip2(typeof value2 === "string" ? value2 : JSON.stringify(value2, null, 2) ?? "", 4e3);
var plural3 = (count3, one) => `${count3} ${one}${count3 === 1 ? "" : "s"}`;
var duration2 = (ms) => {
  if (typeof ms !== "number" || !Number.isFinite(ms)) return "";
  return ms < 1e3 ? `${ms} ms` : `${(ms / 1e3).toFixed(1)} s`;
};
var dateOf = (value2) => {
  if (value2 === null || typeof value2 === "boolean") return new Date(Number(value2));
  return new Date(typeof value2 === "number" ? value2 : String(value2));
};
var when2 = (iso) => {
  const date = dateOf(iso);
  return Number.isNaN(date.getTime()) ? clip2(iso, 40) : `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
};
var plainProblem = (problem3) => String(problem3).replace(
  "**Changes behaviour:** in the scope does not list it",
  "the plan for this phase does not say it should"
).replaceAll("**", "");

// src/proof/page/markup.ts
var MARKUP = /* @__PURE__ */ Symbol("markup");
var ESCAPES = /* @__PURE__ */ new Map([
  ["&", "&amp;"],
  ["<", "&lt;"],
  [">", "&gt;"],
  ['"', "&quot;"],
  ["'", "&#39;"]
]);
var isMarkup = (value2) => typeof value2 === "object" && value2 !== null && MARKUP in value2;
var htmlOf = (markup2) => markup2[MARKUP];
var written2 = (value2) => {
  if (isMarkup(value2)) return htmlOf(value2);
  if (Array.isArray(value2) && value2.every(isMarkup)) return value2.map(htmlOf).join("");
  return String(value2 ?? "").replace(/[&<>"']/g, (found2) => ESCAPES.get(found2) ?? found2);
};
var markup = (strings, ...values) => ({
  [MARKUP]: strings.reduce((page, piece, i) => `${page}${written2(values[i - 1])}${piece}`)
});
var lines2 = (parts) => parts.map((part2, i) => markup`${i ? "\n" : ""}${part2}`);

// src/proof/page/evidence.ts
var figure = (source, { index, alt, caption }) => {
  if (index === null) {
    return markup`<figure><figcaption>${caption}</figcaption><p>No picture: it is missing, or no longer matches what the run recorded.</p></figure>`;
  }
  const address = source(index);
  return address === null ? markup`<figure><figcaption>${caption}</figcaption><p>This file no longer matches what the run recorded, so it is not shown.</p></figure>` : markup`<figure><figcaption>${caption}</figcaption><img src="${address}" alt="${alt}" loading="lazy"></figure>`;
};
var changedSides = (source, shot) => {
  const label = short(shot.name, 80);
  const side = (index, words, caption) => figure(source, { index, alt: `${label}, ${words}`, caption });
  const diff = shot.diff === null ? "" : side(shot.diff, "where it differs", "Where they differ");
  return markup`<div class="sides"><h5>${label}: changed</h5>${side(shot.before, "before", "Before")}${side(shot.after, "after", "After")}${diff}</div>`;
};
var noisySides = (source, shot) => {
  const label = short(shot.name, 80);
  const after = figure(source, { index: shot.after, alt: `${label}, after`, caption: "After" });
  return markup`<div class="sides"><h5>${label}: unstable between two runs of the old code</h5>${after}</div>`;
};
var single = (source, shot) => {
  const label = short(shot.name, 80);
  if (shot.status === "gone") {
    const caption2 = `${label}: only the old code showed this`;
    return figure(source, { index: shot.before, alt: `${label}, before`, caption: caption2 });
  }
  const caption = `${label}: ${shot.status === "same" ? "same as before" : "new"}`;
  return figure(source, { index: shot.after, alt: label, caption });
};
var isPair = ({ status: status3 }) => status3 === "changed" || status3 === "noisy";
var videoOf = (source, video, position) => {
  if (video.asset === null) return markup`<p>${short(video.note ?? "A video is missing.")}</p>`;
  const address = source(video.asset);
  return address === null ? markup`<p>A video no longer matches what the run recorded, so it is not shown.</p>` : markup`<figure><figcaption>Video of this case${position}</figcaption><video controls preload="metadata" src="${address}"></video></figure><p class="printed">(A video of this case is in the report on screen.)</p>`;
};
var videosOf = (source, videos) => videos.map(
  (video, n) => videoOf(source, video, videos.length > 1 ? ` (${n + 1} of ${videos.length})` : "")
);
var evidence = ({ shots, videos, traces }, source) => {
  const sides = shots.filter(isPair).map(
    (shot) => shot.status === "changed" ? changedSides(source, shot) : noisySides(source, shot)
  );
  const singles = shots.filter((shot) => !isPair(shot)).map((shot) => single(source, shot));
  const films = videosOf(source, videos);
  const notes = traces.map(
    (path) => markup`<p>A browser trace for developers is kept at <code>${short(path)}</code>. It is not part of this report.</p>`
  );
  if (!shots.length && !films.length && !notes.length) return "";
  const together = singles.length ? markup`<div class="shots">${singles}</div>` : "";
  return markup`<h4>What it looked like</h4>${films}${sides}${together}${notes}`;
};

// src/proof/page/pieces.ts
var STATUS = /* @__PURE__ */ new Map([
  ["passed", ["Passed", ""]],
  ["failed", ["Failed", " bad"]],
  ["noisy", ["Cannot judge", " warn"]],
  ["unexpected", ["Not as planned", " bad"]]
]);
var badge = (status3) => {
  const [words, kind] = STATUS.get(status3) ?? ["Failed", " bad"];
  return markup`<span class="badge${kind}">${words}</span>`;
};
var CHANGES = /* @__PURE__ */ new Map([
  ["new", "New"],
  ["gone", "Gone"],
  ["noisy", "Unstable"]
]);
var changedBadge = (status3) => status3 === "same" ? markup`<span class="badge">Same</span>` : markup`<span class="badge warn">${CHANGES.get(status3) ?? "Changed"}</span>`;
var table = ({ headers, rows: rows3, isStacking = true }) => {
  if (!rows3.length) return "";
  const head = headers.map((header) => markup`<th scope="col">${header}</th>`);
  const body = rows3.map((cells) => {
    const columns = cells.map((cell, i) => markup`<td data-label="${headers[i]}">${cell}</td>`);
    return markup`<tr>${columns}</tr>`;
  });
  const stacked = isStacking ? markup` class="stack"` : "";
  return markup`<div class="scroll"><table${stacked}><thead><tr>${head}</tr></thead><tbody>
${lines2(body)}
</tbody></table></div>`;
};

// src/proof/page/step.ts
var detailsOf = ({ asked: asked2, saw }) => {
  const hasSaw = saw !== void 0 && saw !== null;
  if (!asked2 && !hasSaw) return "";
  const request2 = asked2 ? markup`<p>What was asked</p><pre>${asJson(asked2)}</pre>` : "";
  const answer5 = hasSaw ? markup`<p>What came back</p><pre>${asJson(saw)}</pre>` : "";
  return markup`<details><summary>Details</summary>${request2}${answer5}</details>`;
};
var stepItem = (step7) => {
  const { state, cleanup } = step7;
  const kind = state === "ok" ? "" : markup` class="${state === "failed" ? "failed" : "notrun"}"`;
  const tidying = cleanup ? " (tidying up)" : "";
  const failed3 = state === "failed" ? markup` <span class="badge bad">Failed</span>` : "";
  return markup`<li${kind}><p>${short(step7.says)}${tidying}${failed3}</p>
<dl class="pair"><dt>Expected</dt><dd>${short(step7.expected)}</dd><dt>Happened</dt><dd>${short(step7.happened)}</dd></dl>${detailsOf(step7)}</li>`;
};

// src/proof/page/case.ts
var shown2 = (value2) => short(typeof value2 === "string" ? value2 : JSON.stringify(value2), 300);
var beforeAndAfter = (rows3) => {
  if (!rows3.length) return "";
  const cells = rows3.map((row2) => [
    short(row2.name, 120),
    shown2(row2.before),
    shown2(row2.after),
    changedBadge(row2.status)
  ]);
  const made = table({ headers: ["Value", "Before", "After", "Result"], rows: cells });
  return markup`<h4>Before and after</h4>${made}`;
};
var heading2 = (found2, number) => {
  const why = found2.why ? markup`<p class="why">${short(found2.why, 600)}</p>` : "";
  const reason2 = found2.reason ? markup`<p class="reason">${short(found2.reason)}</p>` : "";
  const failure2 = found2.beforeFailure ? markup`<p class="note">${short(found2.beforeFailure)}</p>` : "";
  const notes = found2.notes.map((note2) => markup`<p class="note">${short(note2)}</p>`);
  return markup`<header><div><p class="num">Case ${number} &middot; ${duration2(found2.ms)}</p><h3>${short(found2.title, 300)}</h3></div>${badge(found2.status)}</header>
${why}${reason2}
${failure2}${notes}`;
};
var caseSection = (found2, index, source) => {
  const number = index + 1;
  const manual = found2.manual.map((line) => markup`<li>${short(line)}</li>`);
  return markup`<section class="case" id="case-${number}" data-case="case-${number}" data-title="${short(found2.title, 200)}">
${heading2(found2, number)}
<h4>Steps</h4>
<ol class="steps">
${lines2(found2.steps.map(stepItem))}
</ol>
${evidence(found2, source)}
${beforeAndAfter(found2.compare.rows)}
<div class="yourself"><h4>Check it yourself</h4>
<ol>${manual}</ol>
<label><input type="checkbox">I checked this and it behaved as described</label>
<textarea aria-label="Your notes for this case" placeholder="Notes: what you saw"></textarea></div>
</section>`;
};

// src/proof/page/rest.ts
var failuresTable = ({ failures }) => table({
  headers: ["Case", "What was broken on purpose", "What should happen", "What happened"],
  rows: failures.map((found2) => [
    short(found2.title, 200),
    short(found2.broken),
    short(found2.expected),
    short(found2.happened)
  ])
});
var checksBlock = ({ checks: { note: note2, results } }) => {
  const rows3 = results.map((result) => {
    const output2 = result.tail ? markup`<details><summary>Output</summary><pre>${clip2(result.tail, 4e3)}</pre></details>` : "";
    return [
      markup`<code>${short(result.cmd, 300)}</code>${output2}`,
      result.ok ? markup`<span class="badge">Pass</span>` : markup`<span class="badge bad">Fail</span>`,
      duration2(result.ms)
    ];
  });
  const made = table({ headers: ["Command", "Result", "Time"], rows: rows3 });
  const said = note2 ? markup`<p class="note">${short(note2)}</p>` : "";
  const none = note2 ? "" : markup`<p>No check run is recorded.</p>`;
  return markup`${said}${made || none}`;
};
var shortId = (id) => short(String(id).slice(0, 19), 20);
var imageRow = ({ service, image, id, how, before }) => {
  const earlier = before ? markup`. Before: ${short(before.how)}${before.ref ? ` (${short(before.ref, 160)})` : ""} <code class="id">${shortId(before.id)}</code>` : "";
  return [
    short(service, 80),
    short(image, 160),
    markup`<code class="id">${shortId(id)}</code>`,
    markup`${short(how)}${earlier}`
  ];
};
var mocked = ({ mocks }) => {
  if (!mocks.length) return markup`<p>Nothing was mocked.</p>`;
  const items2 = mocks.map(
    (mock) => markup`<li>${short(mock.api, 80)}, played by ${short(mock.service, 80)}</li>`
  );
  return markup`<ul>${items2}</ul>`;
};
var browserBlock = ({ browser: browser2 }) => {
  if (!browser2) return "";
  const image = browser2.image ? markup`: ${short(browser2.image, 200)} <code>${shortId(browser2.id)}</code>` : "";
  return markup`<h4>Browser</h4><p>${short(browser2.how)}${image}</p>`;
};
var talksTo = ({ stack: stack2 }) => {
  if (!stack2.length) return "";
  const rows3 = stack2.map((entry2) => [
    short(entry2.kind, 60),
    short(entry2.name, 120),
    short(entry2.folder, 200)
  ]);
  const made = table({ headers: ["Kind", "Name", "Folder"], rows: rows3, isStacking: false });
  return markup`<h4>What the project talks to</h4>${made}`;
};
var rest = (model) => {
  const env = model.environment;
  const failures = failuresTable(model);
  const tested = failures ? markup`<h2>Failures tested</h2>${failures}` : "";
  const images = table({
    headers: ["Service", "Image", "Id", "Where it came from"],
    rows: env.images.map(imageRow)
  });
  return markup`${tested}
<h2>Automated checks</h2>
${checksBlock(model)}
<h2>Environment</h2>
<h4>Faked for this run (no real outside service was called)</h4>
${mocked(env)}
${browserBlock(env)}
<h4>Images</h4>${images || markup`<p>No images are recorded.</p>`}
${talksTo(env)}`;
};

// src/proof/page/top.ts
var VERDICTS2 = {
  PASSED: { kind: "", words: "PASSED" },
  INCOMPLETE: { kind: " incomplete", words: "NOT COMPLETE" },
  FAILED: { kind: " fail", words: "FAILED" }
};
var problemList = ({ verdict, problems }) => {
  if (verdict === "PASSED" || !problems.length) return "";
  const items2 = problems.slice(0, 30).map((problem3) => markup`<li>${short(plainProblem(problem3))}</li>`);
  const more = problems.length > 30 ? markup`<li>and ${problems.length - 30} more</li>` : "";
  return markup`<ul>${items2}${more}</ul>`;
};
var verdictBox = (model, passed2) => {
  const { kind, words } = VERDICTS2[model.verdict];
  const notRun2 = model.notRun ?? [];
  const skipped = notRun2.length ? markup`<p>Did not run: ${short(notRun2.join(", "))}. This is not a full test of the phase.</p>` : "";
  const total = plural3(model.cases.length + notRun2.length, "test case");
  return markup`<div class="verdict${kind}" role="status"><strong>${words}</strong><p>${passed2} of ${total} passed.</p>${skipped}${problemList(model)}</div>`;
};
var unsealed = ({ sealed, unsealed: reasons }) => sealed ? "" : markup`<div class="unsealed" role="alert"><strong>NOT SEALED</strong><p>This run could touch the real internet, so it does not count as proof. ${reasons.map((reason2) => short(reason2)).join(" ")}</p></div>`;
var facts2 = (model, passed2) => {
  const notRun2 = model.notRun ?? [];
  const left = notRun2.length ? `, ${notRun2.length} not run` : "";
  const sealed = model.sealed ? "Yes, checked at the start and the end" : markup`<strong>NO</strong>`;
  return markup`<dl class="facts">
<div><dt>Date</dt><dd>${when2(model.date)}</dd></div>
<div><dt>Commit</dt><dd><code>${short(String(model.commit).slice(0, 12), 20)}</code></dd></div>
<div><dt>Test cases</dt><dd>${passed2} passed, ${model.cases.length - passed2} failed${left}</dd></div>
<div><dt>Sealed from the internet</dt><dd>${sealed}</dd></div>
</dl>`;
};
var top = (model) => {
  const passed2 = model.cases.filter((found2) => found2.status === "passed").length;
  const goal = model.goal ? markup`<p class="lead">${short(model.goal, 600)}</p>` : "";
  const notes = model.notes.map((note2) => markup`<p class="note">${short(note2)}</p>`);
  return markup`<p class="eyebrow">phaseproof report &middot; phase ${model.phase}</p>
<h1>${short(model.name, 120)}</h1>
${goal}
${verdictBox(model, passed2)}
${unsealed(model)}
${notes}
${facts2(model, passed2)}`;
};

// src/proof/page/render.ts
var LIMIT = "Secrets are found by where they stand and what they look like. One that nothing names, or that is named in an unusual way, can be missed, unless it is 8 characters or more and mixes letters and digits. Read the report before you send it.";
var contents = (cases) => lines2(
  cases.map(
    (found2, i) => markup`<li><a href="#case-${i + 1}">${i + 1}. ${short(found2.title, 300)}</a>${badge(found2.status)}</li>`
  )
);
var mainPart = (model, { src, reportId: reportId2, replaced: replaced2 }) => {
  const sections2 = model.cases.map((found2, i) => caseSection(found2, i, src));
  return markup`<body data-report="${reportId2}" data-phase="${model.phase}">
<main>
${top(model)}
<h2>Test cases</h2>
<ol class="contents">
${contents(model.cases)}
</ol>
<div class="checkbar"><p id="checked">Tick each case you check by hand.</p><p id="saved" class="no-script" data-state="unsaved">Not saved: this page's script is off, so ticks and notes are lost when you close it.</p><button type="button" id="export" class="needs-script">Export my checks</button></div>
${lines2(sections2)}
${rest(model)}
<footer>
<p>${plural3(replaced2, "replacement")} made to keep secrets out of this page. Hidden values show as &lt;redacted&gt;.</p>
<p>${LIMIT}</p>
<p>This cannot see inside a screenshot or a video: look at them before you pass the report on.</p>
<p>Report ${reportId2}. Made by phaseproof. Nothing here is loaded from the internet.</p>
</footer>
</main>`;
};
var TITLES2 = { PASSED: "Passed", INCOMPLETE: "Not complete", FAILED: "FAILED" };
var titleOf = ({ verdict, sealed, phase }) => markup`<title>${TITLES2[verdict]}${sealed ? "" : ", NOT SEALED"}: phase ${phase} proof report</title>`;
var hash = (text) => `'sha256-${createHash3("sha256").update(text).digest("base64")}'`;
var render = (model, page) => {
  const style = `
${page.css}`;
  const script = `
${page.js}`;
  const policy = `default-src 'none'; img-src 'self' data:; media-src 'self' data:; style-src ${hash(style)}; script-src ${hash(script)}; base-uri 'none'; form-action 'none'`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
${htmlOf(titleOf(model))}
<style>${style}</style>
</head>
${htmlOf(mainPart(model, page))}
<script>${script}</script>
</body>
</html>
`;
};

// src/proof/record.ts
var approvalId = (approval) => sha256(JSON.stringify(approval));
var sealedFacts = (runs) => {
  const browsers = runs.flatMap(({ record: record3 }) => record3.browser ? [record3.browser] : []);
  return {
    containers: runs.every(
      ({ record: record3 }) => !record3.online && record3.seal.start.sealed === true && record3.seal.end.sealed === true
    ),
    browser: browsers.length ? browsers.every((browser2) => browser2.sealed === true) : null
  };
};
var hasVerdict = ({ result, sealed }) => isOneOf(["pass", "fail"], result) && isRecord(sealed) && typeof sealed["containers"] === "boolean" && isOneOf([true, false, null], sealed["browser"]);
var hasTies = ({ sim: sim2, approval, fingerprint }) => typeof sim2 === "string" && typeof approval === "string" && (fingerprint === null || typeof fingerprint === "string");
var hasLists = ({ runs, changed: changed3, problems }) => Array.isArray(runs) && Array.isArray(changed3) && Array.isArray(problems);
var isProofRecord = (value2, phase) => isRecord(value2) && value2["phase"] === phase && hasVerdict(value2) && hasTies(value2) && hasLists(value2);
var imagesOf3 = ({ images }) => Object.fromEntries(
  Object.entries(images).map(([service, image]) => [
    service,
    { id: image.id, how: image.how, ...image.ref ? { ref: image.ref } : {} }
  ])
);
var runAt = (runs, at4) => {
  const found2 = runs.at(at4);
  if (!found2) throw new TypeError("a proof record needs the runs of a compare");
  return found2.record;
};
var proofOf = (compared3, { approval, at: at4 }) => {
  const { phase, runs, results, problems, listed: listed9 } = compared3;
  const after = runAt(runs, -1);
  const { before, after: end } = after.fingerprint;
  const isCounted = runs.every(({ record: record4 }) => record4.counts === true);
  const record3 = {
    phase,
    at: at4,
    result: problems.length || !isCounted ? "fail" : "pass",
    problems,
    sealed: sealedFacts(runs),
    fingerprint: before === end ? end : null,
    sim: after.sim.after,
    approval: approvalId(approval),
    images: { before: imagesOf3(runAt(runs, 0)), after: imagesOf3(after) },
    runs: runs.map(({ record: record4 }) => record4.run),
    changed: listed9.filter(
      (name2) => results.some((result) => result.name === name2 && result.status === "changed")
    )
  };
  return record3;
};

// src/proof/io/out.ts
import { copyFileSync as copyFileSync4, existsSync as existsSync21, lstatSync as lstatSync17, mkdirSync as mkdirSync16, readFileSync as readFileSync17 } from "node:fs";
import { readdirSync as readdirSync14, realpathSync as realpathSync8, rmdirSync, rmSync as rmSync13, statSync as statSync8, writeFileSync as writeFileSync10 } from "node:fs";
import { spawnSync as spawnSync10 } from "node:child_process";
import { dirname as dirname9, isAbsolute as isAbsolute8, join as join52, relative as relative5, resolve as resolve6, sep as sep4 } from "node:path";
var MARKER = ".phaseproof-report.json";
var OURS = /^(index\.html|assets\/[0-9a-f]{16,64}\.(png|webm))$/;
var GIT_TIMEOUT_MS4 = 2e4;
var inside = (path) => path !== "" && path !== ".." && !path.startsWith(`..${sep4}`) && !isAbsolute8(path);
var isOurs = (value2) => typeof value2 === "string" && OURS.test(value2);
var marked = (dir) => readOrDefault(() => {
  const file = join52(dir, MARKER);
  if (!lstatSync17(file).isFile()) return null;
  const files = field(parseJson(readFileSync17(file, "utf8")), "files");
  return Array.isArray(files) && files.every(isOurs) ? files : null;
}, null);
var checkIgnored = ({ home, dir, files }, no) => {
  const fromHome = relative5(home, dir);
  if (!inside(fromHome)) return;
  if (foldName(fromHome.split(sep4)[0] ?? "") === foldName(".phaseproof")) {
    no(".phaseproof/ is phaseproof's own. The report is already in .phaseproof/proof/");
  }
  const paths2 = [...files, MARKER].map((file) => `${fromHome.split(sep4).join("/")}/${file}`);
  const git6 = spawnSync10("git", ["check-ignore", "-z", "--stdin"], {
    cwd: home,
    input: `${paths2.join("\0")}\0`,
    encoding: "utf8",
    timeout: GIT_TIMEOUT_MS4
  });
  if (git6.status !== 0 && git6.status !== 1) {
    no(
      "it is inside the project and git cannot say whether it is ignored. Give a folder outside the project"
    );
  }
  if (git6.stdout.split("\0").filter(Boolean).length !== paths2.length) {
    no(
      "it is inside the project and git does not ignore it, so the report would count as changed code at the gate. Add the folder to .gitignore, or give one outside the project"
    );
  }
};
var checkOwn = ({ dir, files }, no) => {
  if (!statSync8(dir).isDirectory()) no("that is a file, not a folder");
  const names2 = readdirSync14(dir);
  if (!names2.length) return;
  const before = marked(dir);
  if (!before) {
    no(
      "that folder holds files phaseproof did not write, and it never clears such a folder. Give a new or empty one"
    );
  }
  if (names2.includes("assets") && !lstatSync17(join52(dir, "assets")).isDirectory()) {
    no("its assets entry is not a plain folder");
  }
  const foreign = files.find((file) => !before?.includes(file) && existsSync21(join52(dir, file)));
  if (foreign !== void 0) {
    no(`${foreign} there is not from an earlier report, so it is not overwritten`);
  }
};
var checkOut = (root2, { wanted, cwd = process.cwd() }, files) => {
  const no = (why) => {
    throw new ReportRefusal(`--out ${wanted}: ${why}`);
  };
  const dir = writeTarget(root2, resolve6(cwd, wanted));
  const home = realpathSync8.native(root2);
  if (dir === home || inside(relative5(dir, home))) {
    no("that folder holds the project. Give a folder of its own for the report");
  }
  const place = { home, dir, files };
  checkIgnored(place, no);
  if (existsSync21(dir)) checkOwn(place, no);
  return dir;
};
var dropIfEmpty = (folder) => {
  attempt(() => rmdirSync(folder));
};
var writeOut = (root2, report5, target) => {
  const dir = checkOut(root2, target, report5.files);
  for (const file of marked(dir) ?? []) rmSync13(join52(dir, file), { force: true });
  mkdirSync16(dir, { recursive: true });
  writeFileSync10(join52(dir, MARKER), `${JSON.stringify({ files: report5.files })}
`);
  for (const file of report5.files) {
    mkdirSync16(dirname9(join52(dir, file)), { recursive: true });
    copyFileSync4(join52(report5.dir, file), join52(dir, file));
  }
  if (!report5.files.some((file) => file.startsWith("assets/"))) dropIfEmpty(join52(dir, "assets"));
  return dir;
};

// src/proof/io/record.ts
import { rmSync as rmSync14 } from "node:fs";
var proofFile = (root2, phase) => ppPath(root2, "runs", `phase-${phase}-proof.json`);
var dropProof = (root2, phase) => rmSync14(proofFile(root2, phase), { force: true });
var writeProof = (root2, approval, compared3) => {
  const record3 = proofOf(compared3, { approval, at: (/* @__PURE__ */ new Date()).toISOString() });
  writeJson(proofFile(root2, compared3.phase), record3);
  return record3;
};
var AGAIN = "Run phaseproof proof";
var notRun = (why) => ({ state: "not run", why, record: null });
var unreadable = (root2, phase) => notRun(
  readText(proofFile(root2, phase)) === null ? `there is no proof run for phase ${phase}. ${AGAIN}` : `the proof record of phase ${phase} cannot be read. ${AGAIN}`
);
var unsealed2 = (record3) => {
  if (record3.sealed.browser === false) {
    const why2 = 'browser not sealed: a browser step of the proof run ran on this machine, which can reach anything. Set browser.mode to "container" and approve again, then run phaseproof proof';
    return { state: "not sealed", why: why2, record: record3 };
  }
  if (record3.sealed.containers) return null;
  const why = `the proof run was not sealed: the simulation could reach outside its own network. ${AGAIN}`;
  return { state: "not sealed", why, record: record3 };
};
var outdated = (approval, record3) => {
  const signed = Object(
    field(field(approval, "proof"), "files") ?? {}
  );
  if (record3.sim !== simHash(signed)) {
    return `the proof run used a different sim/ from the one the owner signed. ${AGAIN}`;
  }
  return record3.approval === approvalId(approval) ? null : `the phase was approved again after the proof run, and what should change may differ now. ${AGAIN}`;
};
var codeMoved = ({ root: root2, phase, approval }, then) => {
  const base2 = field(approval, "base") ?? field(approval, "head") ?? gitHead(root2);
  const now2 = fingerprintOf(root2, phase, { kind: "code", base: base2 });
  if (now2 === null)
    return "the code could not be compared with the proof run: git could not list it";
  return now2 === then ? null : `code changed after the proof run. ${AGAIN} again`;
};
var staleness = (held2, record3) => {
  const { phase, approval } = held2;
  if (!approval) {
    return `phase ${phase} is not approved. The owner approves it, then ${AGAIN.toLowerCase()}`;
  }
  const why = outdated(approval, record3);
  if (why !== null || record3.fingerprint === null) return why;
  return codeMoved(held2, record3.fingerprint);
};
var judgeProof = (root2, phase) => {
  const record3 = readJson(proofFile(root2, phase), null);
  if (!record3) return unreadable(root2, phase);
  if (!isProofRecord(record3, phase)) {
    return notRun(
      `the proof record of phase ${phase} is not one phaseproof wrote for this phase. ${AGAIN}`
    );
  }
  const open2 = unsealed2(record3);
  if (open2) return open2;
  const approval = readJson(approvalFile(root2, phase), null);
  const stale3 = staleness({ root: root2, phase, approval }, record3);
  if (stale3 !== null) return { state: "stale", why: stale3, record: record3 };
  if (record3.result !== "pass" || record3.fingerprint === null) {
    const why = `the proof run did not pass: ${record3.problems[0] ?? "the code changed while it ran"}`;
    return { state: "failed", why, record: record3 };
  }
  return { state: "passed", why: null, record: record3 };
};

// src/proof/io/write.ts
import { lstatSync as lstatSync20, mkdirSync as mkdirSync17, mkdtempSync as mkdtempSync4, readFileSync as readFileSync19, renameSync as renameSync2 } from "node:fs";
import { rmSync as rmSync15, statSync as statSync10, writeFileSync as writeFileSync11 } from "node:fs";
import { join as join60 } from "node:path";

// src/proof/zip.ts
import { deflateRawSync } from "node:zlib";
var entryOfTable = (index) => Array.from({ length: 8 }).reduce(
  (value2) => value2 & 1 ? 3988292384 ^ value2 >>> 1 : value2 >>> 1,
  index
) >>> 0;
var TABLE = new Uint32Array(256).map((_, index) => entryOfTable(index));
var crc32 = (data) => (data.reduce((value2, byte) => (TABLE[(value2 ^ byte) & 255] ?? 0) ^ value2 >>> 8, 4294967295) ^ 4294967295) >>> 0;
var DATE = 33;
var UTF8 = 2048;
var bytesOf = ([size, value2]) => {
  const out = Buffer.alloc(size);
  if (size === 2) out.writeUInt16LE(value2);
  else out.writeUInt32LE(value2);
  return out;
};
var fields2 = (values) => Buffer.concat(values.map(bytesOf));
var packed = ({ name: name2, data }) => {
  const deflated = deflateRawSync(data);
  const isStored = deflated.length >= data.length;
  const bytes = isStored ? data : deflated;
  const label = Buffer.from(name2.replaceAll("\\", "/"), "utf8");
  const shared = [
    [2, 20],
    [2, UTF8],
    [2, isStored ? 0 : 8],
    [2, 0],
    [2, DATE],
    [4, crc32(data)],
    [4, bytes.length],
    [4, data.length],
    [2, label.length],
    [2, 0]
  ];
  return { label, bytes, shared, local: fields2([[4, 67324752], ...shared]) };
};
var offsetsOf = (entries2) => {
  const offsets = [0];
  for (const { local, label, bytes } of entries2) {
    offsets.push((offsets.at(-1) ?? 0) + local.length + label.length + bytes.length);
  }
  return offsets;
};
var listing = ({ shared, label }, offset) => [
  fields2([[4, 33639248], [2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]),
  label
];
var ending = (count3, size, offset) => fields2([
  [4, 101010256],
  [2, 0],
  [2, 0],
  [2, count3],
  [2, count3],
  [4, size],
  [4, offset],
  [2, 0]
]);
var zip = (entries2, { maxBytes = 4294967294, maxEntries = 65534 } = {}) => {
  const tooBig = () => new Error(
    "the report is too large for a zip file (over 4 GB or 65,534 files). Share the folder another way"
  );
  if (entries2.length > maxEntries || entries2.some(({ data }) => data.length > maxBytes)) {
    throw tooBig();
  }
  const all = entries2.map(packed);
  const offsets = offsetsOf(all);
  const offset = offsets.at(-1) ?? 0;
  if (offset > maxBytes) throw tooBig();
  const directory = all.flatMap((entry2, i) => listing(entry2, offsets[i] ?? 0));
  const size = directory.reduce((total, part2) => total + part2.length, 0);
  const body = all.flatMap(({ local, label, bytes }) => [local, label, bytes]);
  return Buffer.concat([...body, ...directory, ending(entries2.length, size, offset)]);
};

// src/proof/evidence.ts
import { join as join53 } from "node:path";
var SAFE_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,250}$/;
var assetOf = (run3, entry2) => {
  const file = field(entry2, "file");
  const sha2562 = field(entry2, "sha256");
  if (typeof file !== "string" || !SAFE_FILE.test(file)) return null;
  if (typeof sha2562 !== "string" || !/^[0-9a-f]{64}$/.test(sha2562)) return null;
  const ext = file.endsWith(".webm") ? "webm" : "png";
  return { from: join53(run3.dir, "evidence", file), sha256: sha2562, ext };
};
var entriesIn2 = (run3, name2) => listOf(run3.record.evidence ?? []).filter((entry2) => needed(entry2, "scenario") === name2);
var fileFor = (run3, name2, { kind, screen }) => {
  const found2 = entriesIn2(run3, name2).find(
    (entry2) => field(entry2, "kind") === kind && field(entry2, "step") === field(screen, "step") && field(entry2, "name") === field(screen, "name")
  );
  return assetOf(run3, found2);
};
var shotOf = (screen, { runs, name: name2, hide }) => {
  const [before, , after] = runs;
  const shown5 = hide.text(needed(screen, "name"));
  const status3 = field(screen, "status");
  const picture = { kind: "screenshot", screen };
  return {
    name: shown5,
    status: status3,
    before: status3 === "same" || status3 === "new" ? null : fileFor(before, name2, picture),
    after: status3 === "gone" ? null : fileFor(after, name2, picture),
    diff: status3 === "changed" ? fileFor(after, name2, { kind: "diff", screen }) : null
  };
};
var traceOf = (run3, entry2, hide) => `.phaseproof/cache/sim/${run3.record.run}/evidence/${hide.text(field(entry2, "file"))}`;
var videoOf2 = (run3, entry2, hide) => {
  const name2 = hide.text(field(entry2, "name"));
  if (!field(entry2, "large")) return { name: name2, asset: assetOf(run3, entry2), note: null };
  const note2 = `The video is over 50 MB, so it is not in the report. It is at ${traceOf(run3, entry2, hide)}`;
  return { name: name2, asset: null, note: note2 };
};
var evidenceOf2 = (screens, context) => {
  const { runs, name: name2, hide } = context;
  const [, , after] = runs;
  const shots = listOf(screens ?? []).map((screen) => shotOf(screen, context));
  const mine = entriesIn2(after, name2);
  const videos = mine.filter((entry2) => field(entry2, "kind") === "video").map((entry2) => videoOf2(after, entry2, hide));
  const traces = mine.filter((entry2) => field(entry2, "kind") === "trace").map((entry2) => traceOf(after, entry2, hide));
  return { shots, videos, traces };
};
var filesOf2 = ({ shots, videos }) => [
  ...shots.flatMap(({ before, after, diff }) => [before, after, diff]),
  ...videos.map(({ asset }) => asset)
];
var listAssets = (cases) => {
  const wanted = cases.flatMap(filesOf2).filter((asset) => asset !== null);
  const firsts = new Map([...wanted].reverse().map((asset) => [asset.sha256, asset]));
  const assets = wanted.filter((asset) => firsts.get(asset.sha256) === asset);
  const places = new Map(assets.map((asset, place) => [asset.sha256, place]));
  const placeOf = (asset) => asset === null ? null : places.get(asset.sha256) ?? null;
  const numbered = cases.map((found2) => ({
    ...found2,
    shots: found2.shots.map((shot) => ({
      ...shot,
      before: placeOf(shot.before),
      after: placeOf(shot.after),
      diff: placeOf(shot.diff)
    })),
    videos: found2.videos.map((video) => ({ ...video, asset: placeOf(video.asset) }))
  }));
  return { assets, cases: numbered };
};

// src/proof/hide.ts
var asIs = (value2) => value2;
var AS_IS = { text: asIs, whole: asIs, deep: asIs };

// src/proof/words.ts
var MAX_NESTING3 = 1e3;
var tooDeep = () => new RangeError("Maximum call stack size exceeded");
var ref = (text) => text.replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, "(the $1 kept earlier)");
var shownText = (value2, hide) => ref(textValue(hide.text(value2)));
var val = (value2, hide) => typeof value2 === "string" ? `"${shownText(value2, hide)}"` : ref(JSON.stringify(hide.deep(value2)) ?? "nothing");
var listed6 = ({ of, joiner = " is " }, hide) => entriesOf(of).map(([key, value2]) => `${hide.text(key)}${joiner}${val(value2, hide)}`).join(", ");
var seconds = (count3) => `${count3} second${count3 === 1 ? "" : "s"}`;
var times = (count3) => `${count3} time${count3 === 1 ? "" : "s"}`;
var FAULTS = {
  stop: "is stopped",
  start: "is started again",
  pause: "is paused",
  resume: "carries on",
  disconnect: "is cut off from the network",
  connect: "is connected again",
  slow: "answers slowly",
  error: "answers with an error",
  drop: "drops the connection",
  restore: "answers normally again"
};
var answer4 = (step7, hide) => {
  const expect = needed(step7, "expect") ?? {};
  const status3 = field(expect, "status");
  const json = field(expect, "json");
  const headers = field(expect, "headers");
  const parts = [
    ...status3 === void 0 ? [] : [`status ${[status3].flat().join(" or ")}`],
    ...json ? [listed6({ of: json }, hide)] : [],
    ...headers ? [listed6({ of: headers, joiner: " header holds " }, hide)] : []
  ];
  return parts.length ? `An answer with ${parts.join(", ")}.` : "An answer.";
};
var command2 = (step7, hide) => {
  const expect = needed(step7, "expect") ?? {};
  const output2 = field(expect, "output");
  const prints = output2 ? ` and prints ${val(field(output2, "contains"), hide)}` : "";
  return `The command ends with code ${field(expect, "exit") ?? 0}${prints}.`;
};
var message = (step7, hide) => {
  const match = field(step7, "match");
  const where3 = match ? ` where ${listed6({ of: match }, hide)}` : "";
  const topic = hide.text(field(step7, "topic"));
  return `A message on ${topic}${where3}, within ${seconds(field(step7, "within"))}.`;
};
var call2 = (step7, hide) => {
  const status3 = field(step7, "status");
  const answered2 = status3 === void 0 ? "" : `, answered ${status3}`;
  const path = shownText(field(step7, "path"), hide);
  return `${hide.text(field(step7, "api"))} receives ${field(step7, "method")} ${path} exactly ${times(field(step7, "count"))}${answered2}.`;
};
var fault2 = (step7, hide) => {
  const service = field(step7, "service");
  const what = service === void 0 ? `The ${hide.text(field(step7, "api"))} API` : shownText(service, hide);
  const action = field(step7, "action");
  return `${what} ${FAULTS[`${action}`] ?? action}.`;
};
var reply = (step7, hide) => `A message back where ${listed6({ of: field(step7, "match") ?? {} }, hide)}, within ${seconds(field(step7, "within"))}.`;
var WORDS4 = /* @__PURE__ */ new Map([
  ["request", answer4],
  ["run", command2],
  ["send", (step7, hide) => `The message is put on ${hide.text(field(step7, "topic"))}.`],
  ["receive", message],
  ["called", call2],
  ["fault", fault2],
  ["realtime", reply],
  ["browser", () => "The browser can do this on the page."]
]);
var polled = (step7) => {
  const found2 = [step7];
  for (const held2 of found2) {
    if (needed(held2, "kind") !== "wait") break;
    if (found2.length > MAX_NESTING3) throw tooDeep();
    found2.push(field(held2, "poll") ?? {});
  }
  return found2;
};
var expected2 = (step7, hide = AS_IS) => {
  const chain = polled(step7);
  const last = chain.at(-1);
  const inner = WORDS4.get(field(last, "kind"))?.(last, hide) ?? "It works.";
  return chain.slice(0, -1).reduceRight((said, wait4) => {
    const lowered = said.replace(/^(An?|The) /, (start4) => start4.toLowerCase());
    return `Within ${seconds(field(wait4, "within"))}: ${lowered}`;
  }, inner);
};
var at3 = (value2, path) => path.split(".").reduce(
  (held2, key) => held2 !== null && typeof held2 === "object" && Object.hasOwn(held2, key) ? field(held2, key) : void 0,
  value2
);
var answered = ({ step: step7, seen, hide }) => {
  const json = field(needed(step7, "expect"), "json") ?? {};
  const values = Object.keys(Object(json)).map(
    (path) => `${hide.text(path)} is ${val(at3(field(seen, "json"), path), hide)}`
  );
  return `The answer had ${[`status ${field(seen, "status")}`, ...values].join(", ")}.`;
};
var browsed = ({ seen }) => {
  const shots = field(field(seen, "screenshots"), "length");
  const videos = field(seen, "videos") ?? 0;
  return `It did. ${shots ?? 0} screenshot${shots === 1 ? "" : "s"} and ${videos} video${field(seen, "videos") === 1 ? "" : "s"} were kept.`;
};
var RESULTS = /* @__PURE__ */ new Map([
  ["request", answered],
  ["run", ({ seen }) => `It ended with code ${field(seen, "exit")}.`],
  ["send", () => "Sent."],
  [
    "receive",
    ({ seen }) => {
      const count3 = field(seen, "count");
      return `${count3} matching message${count3 === 1 ? "" : "s"} arrived.`;
    }
  ],
  ["called", ({ seen }) => `Seen ${times(field(seen, "count"))}.`],
  ["fault", () => "Done."],
  ["realtime", ({ seen }) => `It arrived (message ${field(seen, "count")} on the connection).`],
  ["browser", browsed]
]);
var happened = (step7, seen, hide = AS_IS) => {
  const isWait = needed(step7, "kind") === "wait";
  const inner = isWait ? field(step7, "poll") : step7;
  if (!seen) return "It held.";
  return RESULTS.get(field(inner, "kind"))?.({ step: inner, seen, hide }) ?? "It held.";
};
var shown3 = (value2, hide, depth = 0) => {
  if (value2 === null || typeof value2 !== "object" || Array.isArray(value2)) return hide.deep(value2);
  if (depth > MAX_NESTING3) throw tooDeep();
  const under = (key, held2) => {
    if (key === "kind" || key === "action") return held2;
    return key === "expect" || key === "poll" ? shown3(held2, hide, depth + 1) : hide.deep(held2);
  };
  return Object.fromEntries(Object.entries(value2).map(([key, held2]) => [key, under(key, held2)]));
};

// src/proof/steps.ts
var plannedSteps = ({ def, result }) => {
  const written4 = (key, prefix) => listOf(field(def, key) ?? []).map((step7, i) => [`${prefix}-${i + 1}`, step7]);
  const planned = [...written4("steps", "step"), ...written4("cleanup", "cleanup")];
  const labels = new Set(planned.map(([label]) => label));
  const rest2 = result.steps.filter((step7) => !labels.has(step7["label"])).map((step7) => [step7["label"], { kind: step7["kind"], says: step7["says"] }]);
  return [...planned, ...rest2];
};
var outcome = ({ result, step: step7, detail }, hide) => {
  if (!detail) {
    return {
      happened: "What this step saw is no longer on disk as the run recorded it, so it is not shown."
    };
  }
  const seen = field(detail, "seen");
  const why = field(detail, "detail");
  return {
    happened: result.ok ? happened(step7, seen, hide) : `It failed: ${why ? hide.text(why) : result["why"]}`,
    saw: seen === null ? null : shown3(seen, hide)
  };
};
var stepsOf = (read3, hide) => {
  const ran2 = new Map(read3.result.steps.map((step7) => [step7["label"], step7]));
  return plannedSteps(read3).map(([label, step7]) => {
    const result = ran2.get(label);
    const base2 = {
      label,
      says: hide.whole(needed(step7, "says") ?? result?.["says"] ?? label),
      cleanup: textValue(label).startsWith("cleanup-"),
      expected: expected2(step7, hide),
      asked: read3.def ? shown3(step7, hide) : null
    };
    if (!result) {
      return { ...base2, state: "not run", happened: "Not run, because an earlier step failed." };
    }
    const found2 = { result, step: step7, detail: read3.details.get(label) };
    return { ...base2, state: result.ok ? "ok" : "failed", ...outcome(found2, hide) };
  });
};

// src/proof/cases.ts
var rowsOf2 = (judged3, hide) => {
  const rows3 = (status3, values = []) => values.map((value2) => ({
    name: hide.text(`${field(value2, "capture")}.${field(value2, "field")}`),
    status: status3,
    before: hide.deep(field(value2, "before") ?? field(value2, "was")),
    after: hide.deep(field(value2, "after") ?? field(value2, "then"))
  }));
  return [
    ...rows3("changed", judged3.changed),
    ...rows3("noisy", judged3.noisy),
    ...rows3("same", judged3.same)
  ];
};
var namesListed = (listed9) => typeof listed9 === "string" ? [...listed9] : listOf(listed9);
var isListed = (listed9, name2) => typeof listed9 === "string" ? listed9.includes(textValue(name2)) : listOf(listed9).includes(name2);
var moved = (status3, listed9) => {
  if (status3 === "noisy") {
    return [
      "noisy",
      "The old code gave different results on two runs, so a change here cannot be judged."
    ];
  }
  if (status3 === "changed" && !listed9) {
    return [
      "unexpected",
      "The behaviour changed, and the plan for this phase does not say it should."
    ];
  }
  if (status3 === "unchanged" && listed9) {
    return ["unexpected", "The plan for this phase says this should change, and it did not."];
  }
  const meant = "It changed, as the plan for this phase says it should.";
  return ["passed", status3 === "changed" ? meant : null];
};
var outcomeOf4 = ({ result, compared: compared3 }, listed9) => {
  if (!result.ok) return ["failed", "A step failed on the new code."];
  if (compared3.status === "failed") return ["failed", compared3.note ?? "A run failed."];
  return moved(compared3.status, listed9);
};
var notesOf = ({ isAsRun, def, compared: compared3 }) => {
  const now2 = def ? "The scenario as it ran is no longer on disk. The title and steps below are read from sim/ as it is now." : "The scenario as it ran is no longer on disk.";
  const noted = compared3.note && compared3.status !== "failed" ? [compared3.note] : [];
  return [...isAsRun ? [] : [now2], ...noted];
};
var duration3 = ({ result }) => result.steps.reduce((sum, step7) => {
  const ms = step7["ms"];
  return sum + (typeof ms === "number" && Number.isFinite(ms) ? ms : 0);
}, 0);
var caseOf = (read3, { runs, listed: listed9, hide }) => {
  const { result, def, compared: compared3 } = read3;
  const { name: name2 } = result;
  const [status3, reason2] = outcomeOf4(read3, isListed(listed9, name2));
  const steps = stepsOf(read3, hide);
  const beforeFailure = compared3.status === "failed" && result.ok ? compared3.note : null;
  return {
    name: hide.text(name2),
    title: hide.whole(field(def, "title") ?? name2),
    why: hide.whole(field(def, "why") ?? ""),
    manual: listOf(field(def, "manual") ?? []).map((line) => hide.whole(line)),
    status: status3,
    reason: reason2,
    beforeFailure,
    ms: duration3(read3),
    steps,
    compare: { status: compared3.status, rows: rowsOf2(compared3, hide) },
    ...evidenceOf2(compared3.screens, { runs, name: name2, hide }),
    notes: notesOf(read3)
  };
};
var UNDOING = ["restore", "start", "resume", "connect"];
var faultsIn = ({ steps }) => steps.filter(
  ({ asked: asked2 }) => field(asked2, "kind") === "fault" && !UNDOING.includes(field(asked2, "action"))
);
var failureRows = (cases) => cases.filter((found2) => faultsIn(found2).length).map((found2) => ({
  title: found2.title,
  broken: faultsIn(found2).map((step7) => step7.says).join(" "),
  expected: found2.why,
  happened: found2.status === "passed" ? "Every step held." : found2.steps.find((step7) => step7.state === "failed")?.happened ?? found2.reason
}));

// src/proof/facts.ts
var checksOf = ({ checks: { run: run3, note: note2 } }, hide) => {
  const results = field(run3, "results");
  if (!Array.isArray(results)) {
    return { results: [], note: "No check run is recorded for this phase." };
  }
  return {
    ranAt: field(run3, "ranAt"),
    note: note2,
    results: results.map((result) => ({
      cmd: hide.text(String(needed(result, "cmd"))),
      ok: field(result, "code") === 0,
      ms: field(result, "ms"),
      tail: hide.text(String(field(result, "tail") ?? ""))
    }))
  };
};
var earlierOf = ({ before }, service, hide) => {
  const earlier = before.images[service];
  if (!earlier) return null;
  const { id, how, ref: ref2 } = earlier;
  return { id, how, ref: ref2 && hide.text(ref2) };
};
var madeOf = ({ after }, service) => {
  const made = after.images[service];
  return {
    id: made?.id ?? after.used?.[service]?.id ?? "",
    how: made?.how ?? "a published image, the same in both runs"
  };
};
var imageOf3 = (runs, service, hide) => ({
  service: hide.text(service),
  image: hide.text(runs.after.used?.[service]?.image ?? ""),
  ...madeOf(runs, service),
  before: earlierOf(runs, service, hide)
});
var imagesOf4 = ({ runs }, hide) => {
  const [{ record: before }, , { record: after }] = runs;
  const services = /* @__PURE__ */ new Set([...Object.keys(after.used ?? {}), ...Object.keys(after.images)]);
  return [...services].sort().map((service) => imageOf3({ before, after }, service, hide));
};
var browserOf = ({ runs }, hide) => {
  const { browser: browser2 } = runs[2].record;
  if (!browser2) return null;
  if (browser2.mode !== "container") return { how: "a browser on this machine, NOT sealed" };
  return {
    image: hide.text(browser2.image),
    id: browser2.imageId,
    how: `Playwright ${browser2.playwright}, inside the sealed network`
  };
};
var environmentOf3 = (read3, hide) => ({
  stack: read3.stack.slice(0, 60).map((entry2) => ({
    kind: String(needed(entry2, "kind")),
    name: hide.text(String(field(entry2, "name"))),
    folder: hide.text(String(field(entry2, "folder")))
  })),
  images: imagesOf4(read3, hide),
  browser: browserOf(read3, hide),
  mocks: Object.entries(read3.manifest.mocks ?? {}).map(([api, mock]) => ({
    api: hide.text(api),
    service: hide.text(mock.service)
  }))
});

// src/proof/choose.ts
var phaseTitle = (scope, folder) => {
  const heading3 = String(scope ?? "").split("\n")[0] ?? "";
  const first2 = /^#[ \t]+(.*)$/.exec(heading3.trim())?.[1] ?? "";
  return first2.replace(/^phase[ \t]+\d+[ \t]*[-:.]?[ \t]*/i, "").trim() || folder;
};
var problemsShown = (problems, names2, hide) => {
  const swaps = [...new Set(names2)].sort((a, b) => Number(field(b, "length")) - Number(field(a, "length"))).map((name2) => [name2, hide.text(name2)]).filter(([name2, to]) => name2 !== to);
  return problems.map(
    (problem3) => swaps.reduce(
      (text, [name2, to]) => textValue(text).replaceAll(textValue(name2), textValue(to)),
      problem3
    )
  );
};
var verdictOf4 = ({ runs }, problems, notRun2) => {
  const sealed = sealedFacts(runs);
  const failed3 = problems || !runs.every((run3) => run3.record.counts === true);
  const passed2 = notRun2 ? "INCOMPLETE" : "PASSED";
  return {
    verdict: failed3 ? "FAILED" : passed2,
    sealed: sealed.containers && sealed.browser !== false,
    unsealed: [
      ...sealed.containers ? [] : ["The simulation could reach outside its own network."],
      ...sealed.browser === false ? ["A browser step ran on this machine, not inside the sealed network."] : []
    ]
  };
};
var headOf4 = ({ phase, scope, folder }, hide) => {
  const title = phaseTitle(scope, folder?.split(/[\\/]/).pop() ?? `phase-${phase}`);
  return { name: hide.text(title), goal: hide.text(scopeField(scope, SCOPE_LINES.goal) ?? "") };
};
var modelOf2 = ({ read: read3, cases, hide }) => {
  const { phase, record: record3, runs } = read3;
  const after = runs[2].record;
  const problems = listOf(field(record3, "problems") ?? []);
  const notRun2 = listOf(field(record3, "notRun") ?? []);
  const listed9 = namesListed(field(record3, "listed") ?? []);
  return {
    phase,
    ...headOf4(read3, hide),
    ...verdictOf4(read3, problems.length, notRun2.length),
    commit: after.commit ?? "",
    date: after.at ?? "",
    problems: problemsShown(problems, [...after.scenarios.map((ran2) => ran2.name), ...listed9], hide),
    notRun: notRun2.map((name2) => hide.text(name2)),
    notes: read3.notes,
    cases,
    failures: failureRows(cases),
    checks: checksOf(read3, hide),
    environment: environmentOf3(read3, hide)
  };
};
var chooseModel = (read3, hide) => {
  const { runs } = read3;
  const listed9 = field(read3.record, "listed") ?? [];
  const found2 = read3.cases.map((one) => caseOf(one, { runs, listed: listed9, hide }));
  const { assets, cases } = listAssets(found2);
  return { assets, model: modelOf2({ read: read3, cases, hide }) };
};

// src/proof/redact.ts
var hideWith = ({ text, whole: whole2, deep }) => ({
  text: (value2) => text(textValue(value2)),
  whole: (value2) => whole2(textValue(value2)),
  deep
});
var plural4 = (count3, one) => `${count3} ${one}${count3 === 1 ? "" : "s"}`;
var some = (names2, shown5) => `${names2.slice(0, shown5).join(", ")}${names2.length > shown5 ? ` and ${names2.length - shown5} more` : ""}`;
var SHARE = "so values from there may show on this page. Read it through before you share it.";
var fileNotes = (found2, { maxEnvFiles, hide }) => {
  const named5 = (files) => hide(some(files, 10));
  const { unread: unread4, skipped, crowded, unsearched } = found2;
  const unclear2 = found2.unclear.map(
    ({ file, names: names2 }) => (
      // The whole sentence goes through the redactor: a name can hold what a value does.
      hide(
        `${file}: the value of ${some(names2, 30)} is written in a way this report does not fully read, so it may show on this page. If it is a secret, add its value to "redact" in sim.json.`
      )
    )
  );
  return [
    ...unread4.length ? [`${plural4(unread4.length, "env file")} could not be read (${named5(unread4)}), ${SHARE}`] : [],
    ...unclear2,
    ...skipped.length ? [
      `${plural4(skipped.length, "env file")} skipped, over the limit of ${maxEnvFiles} (${named5(skipped)}), ${SHARE}`
    ] : [],
    ...crowded.length ? [
      `${plural4(crowded.length, "env file")} ${crowded.length === 1 ? "has" : "have"} a line with more than ${MAX_PER_LINE} assignments (${named5(crowded)}), ${SHARE}`
    ] : [],
    ...unsearched ? [`${plural4(unsearched, "folder")} not searched for env files, over the limit, ${SHARE}`] : []
  ];
};
var shortNote = (short3) => {
  const [entries2, are] = short3 === 1 ? ["entry", "is"] : ["entries", "are"];
  return `${short3} ${entries2} under "redact" in sim.json ${are} shorter than ${MIN_LENGTH} characters and ${are} not used.`;
};
var redactionNotes = (found2, limits) => [
  ...fileNotes(found2, limits),
  ...found2.dropped ? [
    `${plural4(found2.dropped, "secret value")} skipped, over the limit of ${MAX_SECRETS}, and may show on this page. The "redact" list of sim.json is never skipped.`
  ] : [],
  ...found2.short ? [shortNote(found2.short)] : []
];

// src/stack/folders.ts
var folderOf = (path) => path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".";
var isRelated = (first2, second) => first2 === second || first2 === "." || second === "." || first2.startsWith(`${second}/`) || second.startsWith(`${first2}/`);
var isWithin = (folder, path) => folder === "." || path.startsWith(`${folder}/`);
var foldersOver = (path) => {
  const parts = path.split("/").slice(0, -1);
  return [".", ...parts.map((_, depth) => parts.slice(0, depth + 1).join("/"))];
};

// src/stack/packages.json
var packages_default = {
  note: "Known client packages. Each service has a kind, the names it goes by (image names and env-key stems) and its packages per manifest type. Add a line here to teach the scanner a new one. kind http never becomes an entry.",
  services: {
    mongodb: { kind: "database", names: ["mongo", "mongodb", "mongoose"], npm: ["mongodb", "mongoose"], pip: ["pymongo", "motor", "mongoengine"], go: ["go.mongodb.org/mongo-driver"], maven: ["org.mongodb:mongodb-driver-sync", "org.mongodb:mongodb-driver-reactivestreams"], composer: ["mongodb/mongodb"], gem: ["mongo", "mongoid"] },
    postgres: { kind: "database", names: ["postgres", "postgresql", "postgis", "pg"], npm: ["pg", "postgres", "pg-promise"], pip: ["psycopg2", "psycopg2-binary", "psycopg", "asyncpg"], go: ["github.com/lib/pq", "github.com/jackc/pgx"], maven: ["org.postgresql:postgresql"], composer: [], gem: ["pg"] },
    mysql: { kind: "database", names: ["mysql", "mariadb"], npm: ["mysql", "mysql2"], pip: ["pymysql", "mysqlclient", "mysql-connector-python", "aiomysql"], go: ["github.com/go-sql-driver/mysql"], maven: ["mysql:mysql-connector-java", "com.mysql:mysql-connector-j", "org.mariadb.jdbc:mariadb-java-client"], composer: [], gem: ["mysql2"] },
    redis: { kind: "cache", names: ["redis", "valkey"], npm: ["redis", "ioredis"], pip: ["redis", "aioredis"], go: ["github.com/redis/go-redis", "github.com/go-redis/redis", "github.com/gomodule/redigo"], maven: ["redis.clients:jedis", "io.lettuce:lettuce-core"], composer: ["predis/predis"], gem: ["redis"] },
    kafka: { kind: "queue", names: ["kafka", "redpanda"], npm: ["kafkajs", "node-rdkafka", "@confluentinc/kafka-javascript"], pip: ["kafka-python", "confluent-kafka", "aiokafka"], go: ["github.com/segmentio/kafka-go", "github.com/IBM/sarama", "github.com/Shopify/sarama"], maven: ["org.apache.kafka:kafka-clients"], composer: [], gem: ["ruby-kafka", "rdkafka"] },
    rabbitmq: { kind: "queue", names: ["rabbitmq", "amqp"], npm: ["amqplib", "amqp-connection-manager"], pip: ["pika", "aio-pika", "kombu"], go: ["github.com/rabbitmq/amqp091-go", "github.com/streadway/amqp"], maven: ["com.rabbitmq:amqp-client"], composer: ["php-amqplib/php-amqplib"], gem: ["bunny"] },
    nats: { kind: "queue", names: ["nats"], npm: ["nats"], pip: ["nats-py"], go: ["github.com/nats-io/nats.go"], maven: ["io.nats:jnats"], composer: [], gem: ["nats-pure"] },
    sqs: { kind: "queue", names: ["sqs"], npm: ["@aws-sdk/client-sqs", "sqs-consumer"], pip: ["aioboto3-sqs"], go: ["github.com/aws/aws-sdk-go-v2/service/sqs"], maven: ["software.amazon.awssdk:sqs"], composer: [], gem: ["aws-sdk-sqs"] },
    elasticsearch: { kind: "database", names: ["elasticsearch", "elastic"], npm: ["@elastic/elasticsearch", "elasticsearch"], pip: ["elasticsearch", "elasticsearch-dsl"], go: ["github.com/elastic/go-elasticsearch"], maven: ["co.elastic.clients:elasticsearch-java", "org.elasticsearch.client:elasticsearch-rest-high-level-client"], composer: ["elasticsearch/elasticsearch"], gem: ["elasticsearch"] },
    websocket: { kind: "realtime", names: ["ws", "websocket", "websockets", "socketio", "socket"], npm: ["ws", "socket.io", "websocket", "@fastify/websocket"], pip: ["websockets", "python-socketio", "channels"], go: ["github.com/gorilla/websocket", "nhooyr.io/websocket"], maven: ["org.java-websocket:Java-WebSocket"], composer: ["cboden/ratchet", "textalk/websocket"], gem: ["faye-websocket", "websocket-driver"] },
    stripe: { kind: "outside API", sdk: true, names: ["stripe"], npm: ["stripe"], pip: ["stripe"], go: ["github.com/stripe/stripe-go"], maven: ["com.stripe:stripe-java"], composer: ["stripe/stripe-php"], gem: ["stripe"] },
    sendgrid: { kind: "outside API", sdk: true, names: ["sendgrid"], npm: ["@sendgrid/mail"], pip: ["sendgrid"], go: ["github.com/sendgrid/sendgrid-go"], maven: ["com.sendgrid:sendgrid-java"], composer: ["sendgrid/sendgrid"], gem: ["sendgrid-ruby"] },
    openai: { kind: "outside API", sdk: true, names: ["openai"], npm: ["openai"], pip: ["openai"], go: ["github.com/sashabaranov/go-openai"], maven: [], composer: ["openai-php/client"], gem: ["ruby-openai"] },
    "http-client": { kind: "http", names: [], npm: ["axios", "node-fetch", "got", "undici", "superagent", "ky"], pip: ["requests", "httpx", "aiohttp", "urllib3"], go: ["github.com/go-resty/resty"], maven: ["com.squareup.okhttp3:okhttp", "org.apache.httpcomponents:httpclient"], composer: ["guzzlehttp/guzzle"], gem: ["faraday", "httparty", "rest-client"] }
  },
  imports: {
    pip: { "psycopg2-binary": "psycopg2", "python-socketio": "socketio", mysqlclient: "MySQLdb", "mysql-connector-python": "mysql.connector", "aio-pika": "aio_pika", "kafka-python": "kafka", "confluent-kafka": "confluent_kafka", "nats-py": "nats", "elasticsearch-dsl": "elasticsearch_dsl" },
    composer: { "predis/predis": "Predis", "php-amqplib/php-amqplib": "PhpAmqpLib", "mongodb/mongodb": "MongoDB", "elasticsearch/elasticsearch": "Elastic", "guzzlehttp/guzzle": "GuzzleHttp", "sendgrid/sendgrid": "SendGrid", "openai-php/client": "OpenAI", "cboden/ratchet": "Ratchet", "textalk/websocket": "WebSocket", "stripe/stripe-php": "Stripe" },
    maven: { "org.mongodb": "com.mongodb", mysql: "com.mysql", "com.stripe": "com.stripe", "org.java-websocket": "org.java_websocket", "software.amazon.awssdk:sqs": "software.amazon.awssdk.services.sqs" }
  }
};

// src/stack/table.ts
var KIND = {
  database: "database",
  cache: "cache",
  queue: "queue",
  realtime: "realtime",
  outsideApi: "outside API",
  ownService: "own service"
};
var KIND_ORDER = Object.values(KIND);
var HTTP = "http";
var ECOSYSTEMS = ["npm", "pip", "go", "maven", "composer", "gem"];
var SERVICES = new Map(
  Object.entries(packages_default.services)
);
var serviceNamed = (name2) => SERVICES.get(name2);
var kindOf = (name2) => SERVICES.get(name2)?.kind;
var ALIASES = new Map(
  [...SERVICES].filter(([, service]) => service.kind !== HTTP).flatMap(([key, service]) => [key, ...service.names].map((name2) => [name2, key]))
);
var packagesOf = (ecosystem) => new Map(
  [...SERVICES].flatMap(
    ([key, service]) => (service[ecosystem] ?? []).map((pkg) => [pkg, key])
  )
);
var PACKAGES = new Map(
  ECOSYSTEMS.map((ecosystem) => [ecosystem, packagesOf(ecosystem)])
);
var asListed = (ecosystem, pkg) => {
  if (ecosystem === "pip") return pkg.toLowerCase().replace(/_/g, "-");
  return ecosystem === "go" ? pkg.replace(/\/v\d+$/, "") : pkg;
};
var packageKey = (ecosystem, pkg) => PACKAGES.get(ecosystem)?.get(asListed(ecosystem, pkg));
var importedAs = (ecosystem, pkg) => {
  const names2 = packages_default.imports[ecosystem];
  return names2[pkg];
};

// src/stack/join/attach.ts
var RANK = { guess: 1, known: 2, own: 3 };
var raise = (registry, slot, { kind, rank: rank2 }) => {
  if (kind && rank2 > registry.factsOf(slot).rank) registry.learn(slot, { kind, rank: rank2 });
};
var claimOf = ({ name: name2, kind, rank: rank2 }) => {
  const known = kindOf(name2);
  return known ? { kind: known, rank: RANK.known } : { kind, rank: rank2 ?? RANK.guess };
};
var attach = (registry, wanted) => {
  const { name: name2, folder, evidence: evidence2, display, service } = wanted;
  const found2 = registry.find(name2, folder);
  const targets = found2.length ? found2 : [registry.make(name2, folder)];
  const claim = claimOf(wanted);
  for (const slot of targets) {
    raise(registry, slot, claim);
    if (display) registry.learn(slot, { display });
    if (service) registry.learn(slot, { service });
    for (const each of evidence2) registry.add(slot, each);
  }
  return targets;
};

// src/stack/join/registry.ts
var DEPLOYMENT = /* @__PURE__ */ new Set(["compose", "kubernetes", "helm", "broker"]);
var NO_FACTS = { kind: KIND.outsideApi, rank: 0 };
var addEvidence = (slot, evidence2) => {
  const { type, file = "", line, root: root2 } = evidence2;
  const isHere = isWithin(slot.folder, file) || (root2 ? isWithin(slot.folder, root2) : false);
  if (!DEPLOYMENT.has(type) && !isHere) return false;
  const id = `${type}\0${evidence2.file}\0${line}`;
  if (!slot.evidence.has(id)) slot.evidence.set(id, evidence2);
  return true;
};
var createRegistry = () => {
  const slots = /* @__PURE__ */ new Map();
  const byName2 = /* @__PURE__ */ new Map();
  const facts4 = /* @__PURE__ */ new Map();
  const make = (name2, folder) => {
    const key = `${name2}@${folder}`;
    const known = slots.get(key);
    if (known) return known;
    const slot = { canon: name2, folder, evidence: /* @__PURE__ */ new Map() };
    slots.set(key, slot);
    const named5 = byName2.get(name2) ?? [];
    named5.push(slot);
    byName2.set(name2, named5);
    return slot;
  };
  const factsOf = (slot) => facts4.get(slot) ?? NO_FACTS;
  return {
    make,
    factsOf,
    find: (name2, folder) => (byName2.get(name2) ?? []).filter((slot) => isRelated(slot.folder, folder)),
    add: addEvidence,
    learn: (slot, more) => {
      facts4.set(slot, { ...factsOf(slot), ...more });
    },
    has: (name2) => byName2.has(name2),
    all: () => [...slots.values()]
  };
};

// src/stack/join/asyncapi.ts
var addChannel = (registry, { broker, file }, channel) => {
  const evidence2 = [...broker.evidence.values()];
  const running = evidence2.find((each) => DEPLOYMENT.has(each.type)) ?? evidence2[0];
  const slot = registry.make(`channel:${channel.name}`, broker.folder);
  const via = registry.factsOf(broker).display ?? broker.canon;
  registry.learn(slot, { kind: KIND.queue, rank: RANK.own, display: channel.name, via });
  registry.add(slot, { type: "spec", file, line: channel.line, note: channel.name });
  const shared = { ...running, type: "broker" };
  registry.add(slot, shared);
  const operations = channel.operations.map((operation) => ({ ...operation, file }));
  registry.learn(slot, { operations });
};
var brokersOf = (registry, spec, { file, folder }) => {
  const broker = ALIASES.get(spec.protocol) ?? ALIASES.get(spec.protocol.replace(/s$/, ""));
  if (!broker) return [];
  return registry.find(broker, folder).filter((slot) => isWithin(slot.folder, file));
};
var joinAsyncApi = (registry, at4, spec) => {
  const brokers = brokersOf(registry, spec, at4);
  for (const broker of brokers) {
    for (const channel of spec.channels) addChannel(registry, { broker, file: at4.file }, channel);
  }
  if (brokers.length) return [];
  const operations = spec.channels.map((channel) => channel.name);
  return [{ file: at4.file, title: spec.title, type: spec.type, operations }];
};

// src/stack/join/deploy.ts
import { posix as posix2 } from "node:path";

// src/stack/canon.ts
var PUBLIC_PREFIX = /^(?:next-public|nuxt-public|nuxt|vite|public|react-app|expo-public)-/;
var SUFFIXES = /* @__PURE__ */ new Set([
  "api",
  "url",
  "uri",
  "host",
  "key",
  "brokers",
  "endpoint",
  "dsn",
  "addr",
  "address"
]);
var withoutSuffixes = (name2) => {
  const words = name2.split("-");
  const last = words.findLastIndex((word2) => !SUFFIXES.has(word2));
  return words.slice(0, Math.max(last, 0) + 1).join("-");
};
var canon = (name2) => {
  const dashed = String(name2).replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase().replace(/[^a-z0-9.@/]+/g, "-").split("-").filter(Boolean).join("-");
  const stem = withoutSuffixes(dashed.replace(PUBLIC_PREFIX, ""));
  return ALIASES.get(stem) ?? stem;
};
var serviceOfImage = (image) => {
  const [tagged = ""] = (image ?? "").split("@");
  const [name2 = ""] = (tagged.split("/").at(-1) ?? "").split(":");
  return ALIASES.get(name2.toLowerCase());
};

// src/stack/join/deploy.ts
var ownerFolders = (manifests) => {
  const known = /* @__PURE__ */ new Map();
  const search2 = (folder) => manifests.map((manifest) => manifest.folder).filter((own2) => own2 === "." || folder === own2 || folder.startsWith(`${own2}/`)).reduce((best, own2) => best === "." || own2.length > best.length ? own2 : best, ".");
  return (folder) => {
    const found2 = known.get(folder) ?? search2(folder);
    known.set(folder, found2);
    return found2;
  };
};
var imageOf4 = (written4) => String(written4 ?? "").replace(/^\$\{[A-Za-z_]\w*:?-(.+)\}$/, "$1") || void 0;
var deployedAs = ({ name: name2, ports }, image) => ({
  name: name2,
  ...image ? { image } : {},
  ...ports?.length ? { ports } : {}
});
var deploy = ({ registry, apps }, { type, file, folder, isOwn }, running) => {
  const image = imageOf4(running.image);
  const infrastructure = serviceOfImage(image);
  const evidence2 = { type, file, line: running.imageLine ?? running.line, note: image };
  const service = deployedAs(running, image);
  const owner = apps.ownerFolder(folder);
  if (infrastructure && serviceNamed(infrastructure)?.kind !== HTTP) {
    attach(registry, { name: infrastructure, folder: owner, evidence: [evidence2], service });
  } else if (isOwn) {
    attach(registry, {
      name: canon(running.name),
      folder: owner,
      evidence: [{ ...evidence2, line: running.line }],
      kind: KIND.ownService,
      rank: RANK.own,
      display: running.name,
      service
    });
  }
};
var joinCompose = (registry, apps, composes) => composes.flatMap(
  ({ file, folder, services }) => services.flatMap((service) => {
    const { build: build2, name: name2, line } = service;
    const at4 = { type: "compose", file, folder };
    if (!build2) {
      deploy({ registry, apps }, { ...at4, isOwn: false }, service);
      return [];
    }
    const inside2 = folder === "." ? "" : folder;
    const context = posix2.normalize(posix2.join(inside2, build2.context)) || ".";
    const app = apps.folders.has(context) || apps.names.has(canon(name2));
    deploy({ registry, apps }, { ...at4, isOwn: !app }, { ...service, image: void 0 });
    return [{ service: name2, file, line, context, app }];
  })
);
var joinWorkloads = (registry, apps, files) => {
  for (const { type, file, folder, workloads } of files) {
    for (const workload of workloads) {
      const name2 = canon(workload.name);
      const isOwn = !apps.names.has(name2) && apps.envStems.has(name2);
      deploy({ registry, apps }, { type, file, folder, isOwn }, workload);
    }
  }
};

// src/stack/join/env.ts
var keyEvidence = (key, use) => [
  { type: "env", file: key.file, line: key.line, note: key.key },
  ...use ? [{ type: "key-use", file: use.file, line: use.line, note: key.key }] : []
];
var joinKeys = (registry, keys, seen) => {
  const confirmed = /* @__PURE__ */ new Set();
  for (const key of keys) {
    const [declared3, ...used] = keyEvidence(key, seen.uses.get(key));
    for (const slot of registry.find(key.name, key.folder)) {
      if (!registry.add(slot, declared3)) continue;
      confirmed.add(key);
      for (const each of used) registry.add(slot, each);
    }
  }
  return confirmed;
};
var candidateOf = (key, use) => ({
  name: key.name,
  kind: kindOf(key.name) ?? KIND.outsideApi,
  key: key.key,
  folder: key.folder,
  file: key.file,
  line: key.line,
  ...use ? { use } : {}
});

// src/stack/join/listed.ts
var GROUP = {
  package: "client",
  import: "client",
  "key-use": "client",
  compose: "deploy",
  kubernetes: "deploy",
  helm: "deploy",
  broker: "deploy",
  env: "env",
  spec: "spec"
};
var contractOf = ({ contract, sdk }) => {
  if (contract) return contract;
  return sdk ? { source: "sdk", package: sdk } : { source: "calls" };
};
var extras = (facts4) => {
  const { kind, via, service, operations } = facts4;
  return {
    ...via ? { via } : {},
    ...service ? { service } : {},
    ...operations ? { operations } : {},
    ...kind === KIND.outsideApi ? { contract: contractOf(facts4) } : {}
  };
};
var entryOf2 = (slot, facts4) => {
  const evidence2 = [...slot.evidence.values()];
  const groups = new Set(evidence2.map((each) => GROUP[each.type]));
  return {
    kind: facts4.kind,
    name: facts4.display ?? slot.canon,
    folder: slot.folder,
    strength: groups.size >= 2 ? "strong" : "weak",
    evidence: evidence2,
    ...extras(facts4)
  };
};
var byKindAndName = (first2, second) => KIND_ORDER.indexOf(first2.kind) - KIND_ORDER.indexOf(second.kind) || first2.name.localeCompare(second.name) || first2.folder.localeCompare(second.folder);
var listEntries = (registry) => registry.all().map((slot) => entryOf2(slot, registry.factsOf(slot))).sort(byKindAndName);
var byFileAndLine = (first2, second) => first2.file.localeCompare(second.file) || (first2.line ?? 0) - (second.line ?? 0);
var rowOf = ({ package: name2, kind, key, folder, file, line }) => ({
  package: name2,
  kind,
  name: key,
  folder,
  file,
  line
});
var listUnused = (registry, { unused }) => unused.flatMap((each) => {
  const { kind, key, folder, file, line } = each;
  const found2 = kind === "http" ? [] : registry.find(key, folder);
  const targets = found2.filter((slot) => slot.folder === folder);
  const note2 = `${each.package} (no import found)`;
  for (const slot of targets) registry.add(slot, { type: "package", file, line, note: note2 });
  return targets.length ? [] : [rowOf(each)];
}).sort(byFileAndLine);
var listNotChecked = ({ notChecked }) => notChecked.map(rowOf);
var listFound = (registry, packages) => {
  const unused = listUnused(registry, packages);
  return { entries: listEntries(registry), unused };
};

// src/stack/join/openapi.ts
var fromKeys = ({ registry, seen, keysByName, confirmed }, { name: name2, file, evidence: evidence2 }) => {
  const targets = [];
  const keys = (keysByName.get(name2) ?? []).filter(
    (key) => !confirmed.has(key) && isWithin(key.folder, file)
  );
  for (const key of keys) {
    const named5 = keyEvidence(key, seen.uses.get(key));
    for (const slot of attach(registry, { name: name2, folder: key.folder, evidence: named5 })) {
      confirmed.add(key);
      if (registry.add(slot, evidence2) && !targets.includes(slot)) targets.push(slot);
    }
  }
  return targets;
};
var joinOpenApi = (describing, at4, spec) => {
  const { registry } = describing;
  const { file, folder } = at4;
  const evidence2 = { type: "spec", file, line: spec.titleLine, note: spec.title };
  const name2 = canon(spec.title);
  const related = registry.find(name2, folder).filter((slot) => registry.add(slot, evidence2));
  const isUnknown = !related.length && !registry.has(name2);
  const targets = isUnknown ? fromKeys(describing, { name: name2, file, evidence: evidence2 }) : related;
  for (const slot of targets) {
    registry.add(slot, evidence2);
    const operations2 = spec.operations.map(({ op, line }) => ({ op, file, line }));
    registry.learn(slot, { operations: operations2, contract: { source: "spec", file } });
  }
  if (targets.length) return [];
  const operations = spec.operations.map(({ op }) => op);
  return [{ file, title: spec.title, type: spec.type, operations }];
};

// src/stack/sources/seen.ts
var newSeen = () => ({
  imports: /* @__PURE__ */ new Map(),
  uses: /* @__PURE__ */ new Map(),
  unchecked: /* @__PURE__ */ new Set(),
  bundled: /* @__PURE__ */ new Map()
});
var indexKeys = (keys) => {
  const byKey = /* @__PURE__ */ new Map();
  const unused = /* @__PURE__ */ new Map();
  for (const each of keys) {
    const named5 = byKey.get(each.key) ?? [];
    named5.push(each);
    byKey.set(each.key, named5);
    const folder = unused.get(each.folder) ?? /* @__PURE__ */ new Set();
    folder.add(each);
    unused.set(each.folder, folder);
  }
  return { byKey, unused };
};
var hasUnusedKey = ({ unused }, path) => foldersOver(path).some((folder) => Boolean(unused.get(folder)?.size));
var noteUses = (seen, keys, at4) => {
  const { file, line } = at4;
  for (const word2 of at4.words) {
    for (const key of keys.byKey.get(word2) ?? []) {
      if (seen.uses.has(key) || !isWithin(key.folder, file)) continue;
      seen.uses.set(key, { file, line });
      keys.unused.get(key.folder)?.delete(key);
    }
  }
};
var foundImport = (seen, declaring2, wanted) => {
  const own2 = seen.imports.get(wanted);
  if (own2) return own2;
  const bundled = seen.bundled.get(declaring2);
  if (!bundled || wanted.dep.noRequire) return void 0;
  return { ...bundled, note: "Bundler.require" };
};

// src/stack/join/packages.ts
var listed7 = ({ declaring: declaring2, wanted }, kind) => {
  const { folder, file } = declaring2.manifest;
  const { dep, key } = wanted;
  return {
    package: dep.pkg,
    key,
    kind,
    folder,
    name: key,
    file: dep.file ?? file,
    line: dep.line
  };
};
var declaredAt = ({ declaring: declaring2, wanted }) => {
  const { folder, file } = declaring2.manifest;
  const { dep } = wanted;
  const isElsewhere = dep.file !== void 0 && !isWithin(folder, dep.file);
  return {
    type: "package",
    file: dep.file ?? file,
    line: dep.line,
    note: dep.pkg,
    ...isElsewhere ? { root: file } : {}
  };
};
var imported = ({ file, line, note: note2 }) => ({
  type: "import",
  file,
  line,
  ...note2 ? { note: note2 } : {}
});
var addImported = (registry, declared3, found2) => {
  const { declaring: declaring2, wanted } = declared3;
  const service = serviceNamed(wanted.key);
  const slot = registry.make(wanted.key, declaring2.manifest.folder);
  raise(registry, slot, { kind: service?.kind, rank: RANK.known });
  registry.add(slot, declaredAt(declared3));
  registry.add(slot, imported(found2));
  if (service?.sdk) registry.learn(slot, { sdk: wanted.dep.pkg });
};
var listOf5 = ({ seen, lists }, { declaring: declaring2, wanted }, isFound) => {
  const { file } = wanted.dep;
  if (isFound || file && !isWithin(declaring2.manifest.folder, file)) return null;
  return seen.unchecked.has(declaring2) ? lists.notChecked : lists.unused;
};
var take3 = (joining, declared3) => {
  const { declaring: declaring2, wanted } = declared3;
  const found2 = foundImport(joining.seen, declaring2, wanted);
  const kind = serviceNamed(wanted.key)?.kind ?? KIND.outsideApi;
  if (found2 && kind !== HTTP) return addImported(joining.registry, declared3, found2);
  listOf5(joining, declared3, found2 !== void 0)?.push(listed7(declared3, kind));
};
var joinPackages = (registry, declaring2, seen) => {
  const lists = { unused: [], notChecked: [] };
  for (const each of declaring2) {
    for (const wanted of each.wanted) {
      take3({ registry, seen, lists }, { declaring: each, wanted });
    }
  }
  return lists;
};

// src/stack/join/join.ts
var appsOf = ({ declaring: declaring2, appNames: appNames2, keys }) => {
  const manifests = declaring2.map((each) => each.manifest);
  return {
    names: appNames2,
    folders: new Set(manifests.map((manifest) => manifest.folder)),
    ownerFolder: ownerFolders(manifests),
    envStems: new Set(keys.map((key) => key.name))
  };
};
var byName = (keys) => {
  const named5 = /* @__PURE__ */ new Map();
  for (const key of keys) {
    const same = named5.get(key.name) ?? [];
    same.push(key);
    named5.set(key.name, same);
  }
  return named5;
};
var joinSpecs = (describing, specs) => specs.flatMap(
  (file) => file.spec.type === "openapi" ? joinOpenApi(describing, file, file.spec) : joinAsyncApi(describing.registry, file, file.spec)
);
var join54 = (joining) => {
  const { declaring: declaring2, keys, composes, kubes, helms, specs, seen } = joining;
  const registry = createRegistry();
  const packages = joinPackages(registry, declaring2, seen);
  const apps = appsOf(joining);
  const built2 = joinCompose(registry, apps, composes);
  joinWorkloads(registry, apps, kubes);
  joinWorkloads(registry, apps, helms);
  const confirmed = joinKeys(registry, keys, seen);
  const describing = { registry, seen, keysByName: byName(keys), confirmed };
  const unmatched2 = joinSpecs(describing, specs);
  const candidates = keys.filter((key) => !confirmed.has(key)).map((key) => candidateOf(key, seen.uses.get(key))).sort(byFileAndLine);
  const { entries: entries2, unused } = listFound(registry, packages);
  return {
    entries: entries2,
    candidates,
    unused,
    notChecked: listNotChecked(packages),
    built: built2,
    specs: unmatched2
  };
};

// src/stack/join/tidy.ts
var MAX_PER_FILE = 20;
var tidy = (unread4) => {
  const reasons = /* @__PURE__ */ new Map();
  const listed9 = unread4.filter((each) => {
    const { file } = each;
    const reason2 = "reason" in each ? each.reason : "";
    const seen = reasons.get(file) ?? /* @__PURE__ */ new Set();
    reasons.set(file, seen);
    if (seen.has(reason2)) return false;
    seen.add(reason2);
    return seen.size <= MAX_PER_FILE;
  });
  const more = [...reasons].flatMap(
    ([file, seen]) => seen.size > MAX_PER_FILE ? [{ file, more: seen.size - MAX_PER_FILE }] : []
  );
  return [...listed9, ...more];
};

// src/stack/sources/import-lines.ts
var escaped2 = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
var npm = (pkg) => `(?:from\\s*|require\\s*\\(\\s*|import\\s*(?:\\(\\s*)?)['"]${escaped2(pkg)}(?:/[^'"]*)?['"]`;
var go2 = (pkg) => `^\\s*(?:import\\s+)?(?:[\\w.]+\\s+)?"${escaped2(pkg)}(?:/[^"]*)?"\\s*$`;
var maven = (pkg) => {
  const [group3 = ""] = pkg.split(":");
  const imported2 = importedAs("maven", pkg) ?? importedAs("maven", group3) ?? group3;
  return `^\\s*import\\s+(?:static\\s+)?${escaped2(imported2)}\\b`;
};
var composer = (pkg) => {
  const namespace = importedAs("composer", pkg) ?? pkg.split("/")[0] ?? "";
  return `(?:^\\s*use\\s+|new\\s+)\\\\?${escaped2(namespace)}\\b`;
};
var gem = (pkg) => `^\\s*require\\s+['"]${escaped2(pkg)}(?:/[^'"]*)?['"]`;
var PATTERNS = {
  npm,
  go: go2,
  maven,
  composer,
  gem
};
var importPattern = (ecosystem, pkg) => ecosystem === "pip" ? null : new RegExp(PATTERNS[ecosystem](pkg));
var pipModule = (pkg) => {
  const lower = pkg.toLowerCase();
  const [module = ""] = (importedAs("pip", lower) ?? lower.replace(/-/g, "_")).split(".");
  return module;
};

// src/stack/sources/declared.ts
var wantedOf2 = ({ ecosystem, deps }) => {
  const named5 = /* @__PURE__ */ new Set();
  return deps.flatMap((dep) => {
    const key = packageKey(ecosystem, dep.pkg);
    if (!key || dep.dev || named5.has(dep.pkg)) return [];
    named5.add(dep.pkg);
    const pattern2 = importPattern(ecosystem, dep.pkg);
    const module = ecosystem === "pip" ? pipModule(dep.pkg) : null;
    return [{ dep, key, pattern: pattern2, module }];
  });
};
var declaring = (manifests) => manifests.map((manifest) => ({ manifest, wanted: wantedOf2(manifest) }));
var GENERIC = /* @__PURE__ */ new Set([
  "",
  "host",
  "url",
  "api",
  "database",
  "db",
  "app",
  "public",
  "service",
  "server",
  "backend",
  "frontend",
  "site",
  "web",
  "base"
]);
var ENV_KEY2 = /(?:^|_)(?:URL|URI|HOST|BROKERS|ENDPOINT|API_KEY|DSN)$/;
var keysOf = ({ file, folder, keys }, own2) => {
  const seen = /* @__PURE__ */ new Set();
  return keys.flatMap(({ key, line }) => {
    if (seen.has(key)) return [];
    seen.add(key);
    const name2 = canon(key);
    const isService = ENV_KEY2.test(key) && !GENERIC.has(name2) && !own2.has(name2);
    return isService ? [{ key, line, file, folder, name: name2 }] : [];
  });
};
var appNames = (manifests) => new Set(manifests.flatMap(({ name: name2 }) => name2 ? [canon(name2)] : []));
var envKeys = (envs, own2) => envs.flatMap((env) => keysOf(env, own2));

// src/stack/stack-map.ts
var MAP_NOTE = "Phase 07 and later read entries[] only. candidates[] are guesses from env key names and are not dependencies.";

// src/stack/sources/python-strings.ts
var CLOSED = [
  '"""[\\s\\S]*?"""',
  "'''[\\s\\S]*?'''",
  '"(?!"")[^"\\\\]*(?:\\\\[\\s\\S][^"\\\\]*)*"',
  "'(?!'')[^'\\\\]*(?:\\\\[\\s\\S][^'\\\\]*)*'"
].join("|");
var STRING = new RegExp(CLOSED, "g");
var READABLE = new RegExp(`^(?:[^"'#]+|${CLOSED})*`);
var TAILS = {
  '"': /^[^"\\]*(?:\\[\s\S][^"\\]*)*("|\\)?/,
  "'": /^[^'\\]*(?:\\[\s\S][^'\\]*)*('|\\)?/
};
var afterThree = (line, quotes) => {
  const end = line.indexOf(quotes);
  return end < 0 ? { rest: "", open: quotes } : { rest: line.slice(end + 3), open: null };
};
var afterOpen = (line, open2) => {
  if (open2 === null) return { rest: line, open: open2 };
  if (open2.length === 3) return afterThree(line, open2);
  const found2 = TAILS[open2]?.exec(line);
  if (found2?.[1] === "\\") return { rest: "", open: open2 };
  return { rest: line.slice(found2?.[0].length ?? 0), open: null };
};
var openedBy2 = (string) => {
  const [quote2 = ""] = string;
  if (string.startsWith(quote2.repeat(3))) return quote2.repeat(3);
  return TAILS[quote2]?.exec(string.slice(1))?.[1] === "\\" ? quote2 : null;
};
var codeOf3 = (line) => {
  if (!/["'#]/.test(line)) return { code: line, open: null };
  const read3 = READABLE.exec(line)?.[0] ?? "";
  const code = read3.replace(STRING, '""');
  const stop2 = line.charAt(read3.length);
  if (stop2 === "" || stop2 === "#") return { code, open: null };
  return { code: `${code}""`, open: openedBy2(line.slice(read3.length)) };
};
var withoutStrings = (lines3) => {
  const code = [];
  lines3.reduce((before, line) => {
    const { rest: rest2, open: open2 } = afterOpen(line, before);
    if (open2 !== null) {
      code.push("");
      return open2;
    }
    const read3 = codeOf3(rest2);
    code.push(read3.code);
    return read3.open;
  }, null);
  return code;
};

// src/stack/sources/python-imports.ts
var MAX_CONTINUED = 200;
var modulesOf = (statement2) => {
  if (/^import[ \t]/.test(statement2)) {
    return statement2.slice(7).split(",").flatMap((name2) => /^([A-Za-z_]\w*)/.exec(name2.trim())?.[1] ?? []);
  }
  const from = /^from\s+([A-Za-z_]\w*)(?:\.[\w.]*)?\s+import\b/.exec(statement2)?.[1];
  return from === void 0 ? [] : [from];
};
var passList = (lines3, at4) => {
  const limit = Math.min(lines3.length, at4 + MAX_CONTINUED);
  const offset = lines3.slice(at4 + 1, limit).findIndex((line) => line.includes(")"));
  if (offset < 0) return { resumeAt: limit, closedAt: -1 };
  return { resumeAt: at4 + 1 + offset, closedAt: at4 + 1 + offset };
};
var pythonImports = (lines3) => {
  const clean = withoutStrings(lines3);
  const seen = /* @__PURE__ */ new Map();
  const step7 = (place, written4, index) => {
    if (index < place.resumeAt || !written4.includes("import")) return place;
    const line = index === place.closedAt ? written4.slice(written4.indexOf(")") + 1) : written4;
    const statements = line.split(";").map((part2) => part2.trim());
    for (const top2 of statements.flatMap(modulesOf)) {
      if (!seen.has(top2)) seen.set(top2, index + 1);
    }
    const opens = /^from\s+[\w.]+\s+import\s*\($/.test(statements.at(-1) ?? "");
    return opens ? passList(clean, index) : place;
  };
  clean.reduce(step7, { resumeAt: 0, closedAt: -1 });
  return [...seen].map(([top2, line]) => ({ line, top: top2 }));
};

// src/stack/sources/search.ts
var importLines = (lines3, wanted, ecosystem) => {
  const python = ecosystem === "pip" ? new Map(pythonImports(lines3).map(({ top: top2, line }) => [top2, line])) : null;
  const lineOf2 = ({ module, pattern: pattern2 }) => {
    if (python) return python.get(module ?? "") ?? 0;
    return lines3.findIndex((text) => pattern2?.test(text)) + 1;
  };
  return new Map(
    wanted.flatMap((each) => {
      const line = lineOf2(each);
      return line ? [[each, line]] : [];
    })
  );
};
var wordsOf = (line) => line.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [];
var bundlerLine = (lines3) => lines3.findIndex((text) => /^\s*Bundler\.require\b/.test(text)) + 1;

// src/stack/text.ts
var MAX_LINE2 = 4096;
var LONG_LINES = "lines over 4,096 characters not read";
var pairs = (bytes) => bytes.subarray(2, 2 + (bytes.length - 2 & ~1));
var decode = (bytes) => {
  if (bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191) {
    return bytes.subarray(3).toString("utf8");
  }
  if (bytes[0] === 255 && bytes[1] === 254) return pairs(bytes).toString("utf16le");
  if (bytes[0] === 254 && bytes[1] === 255) {
    return Buffer.from(pairs(bytes)).swap16().toString("utf16le");
  }
  return bytes.toString("utf8");
};
var capLines = (lines3) => {
  const isLong = lines3.some((line) => line.length > MAX_LINE2);
  if (!isLong) return { lines: lines3, isLong };
  return { lines: lines3.map((line) => line.length > MAX_LINE2 ? "" : line), isLong };
};
var capText = (text) => {
  if (text.length <= MAX_LINE2) return { text, isLong: false };
  const { lines: lines3, isLong } = capLines(text.split("\n"));
  return { text: isLong ? lines3.join("\n") : text, isLong };
};

// src/stack/io/read-file.ts
import { readFileSync as readFileSync18 } from "node:fs";
var BINARY = "it looks binary, or it is in an encoding that is not read (UTF-8 and UTF-16 with a byte order mark are)";
var readFileText = (file) => {
  const bytes = attempt(() => readFileSync18(file));
  if (!bytes.ok) return { ok: false, reason: "the file could not be opened" };
  const text = decode(bytes.value).replace(/\r\n/g, "\n");
  return text.includes("\0") ? { ok: false, reason: BINARY } : { ok: true, text };
};

// src/stack/io/code.ts
var ownersOf = (declaring2) => {
  const at4 = /* @__PURE__ */ new Map();
  for (const each of declaring2) {
    const { ecosystem, folder } = each.manifest;
    const key = `${ecosystem}\0${folder}`;
    const found2 = at4.get(key) ?? [];
    found2.push(each);
    at4.set(key, found2);
  }
  return (ecosystem, path) => {
    const parts = folderOf(path).split("/");
    const nearest = parts.map((_, depth) => parts.slice(0, parts.length - depth).join("/")).find((folder) => at4.has(`${ecosystem}\0${folder}`));
    return at4.get(`${ecosystem}\0${nearest ?? "."}`) ?? [];
  };
};
var lookingAt = (source, owners, seen) => {
  const own2 = owners(source.ecosystem, source.rel);
  const wanted = own2.flatMap((each) => each.wanted).filter((each) => !seen.imports.has(each));
  const isRails = source.ecosystem === "gem" && /(?:^|\/)config\/application\.rb$/.test(source.rel) && own2.some((each) => !seen.bundled.has(each));
  return { source, owners: own2, wanted, isRails };
};
var noteBundler = (seen, { source, owners }, lines3) => {
  const line = bundlerLine(lines3);
  if (!line) return;
  for (const each of owners) {
    if (!seen.bundled.has(each)) seen.bundled.set(each, { file: source.rel, line });
  }
};
var search = ({ seen, keys }, looking, lines3) => {
  const { rel, ecosystem } = looking.source;
  for (const [wanted, line] of importLines(lines3, looking.wanted, ecosystem)) {
    seen.imports.set(wanted, { file: rel, line });
  }
  for (const [index, text] of lines3.entries()) {
    noteUses(seen, keys, { file: rel, line: index + 1, words: wordsOf(text) });
  }
  if (looking.isRails) noteBundler(seen, looking, lines3);
};
var readOne = (pass, looking) => {
  const { rel, abs } = looking.source;
  const got = readFileText(abs);
  if (!got.ok) {
    pass.unread.push({ file: rel, reason: got.reason });
    for (const each of looking.owners) pass.seen.unchecked.add(each);
    return false;
  }
  const { lines: lines3, isLong } = capLines(got.text.split("\n"));
  if (isLong) pass.unread.push({ file: rel, reason: LONG_LINES });
  search(pass, looking, lines3);
  return true;
};
var isNeeded = ({ keys }, { source, wanted, isRails }) => wanted.length > 0 || isRails || hasUnusedKey(keys, source.rel);
var readCode = ({ declaring: declaring2, keys, sources, bigSources }) => {
  const owners = ownersOf(declaring2);
  const pass = { seen: newSeen(), keys: indexKeys(keys), unread: [] };
  const read3 = [];
  for (const big of bigSources) {
    for (const each of owners(big.ecosystem, big.rel)) pass.seen.unchecked.add(each);
  }
  for (const source of sources) {
    const looking = lookingAt(source, owners, pass.seen);
    if (isNeeded(pass, looking) && readOne(pass, looking)) read3.push(source.rel);
  }
  return { seen: pass.seen, unread: pass.unread, filesRead: read3.length };
};

// src/stack/names.ts
var MAX_BYTES3 = 1024 * 1024;
var SKIPPED_FOLDERS = /* @__PURE__ */ new Set([
  "node_modules",
  "vendor",
  ".git",
  ".phaseproof",
  "dist",
  "build",
  "out",
  "target",
  ".next",
  ".nuxt",
  "coverage",
  "__pycache__",
  ".venv",
  "venv",
  ".gradle",
  ".idea",
  ".terraform",
  ".cache"
]);
var MANIFEST2 = {
  npm: "npm",
  composer: "composer",
  goMod: "goMod",
  pom: "pom",
  gradle: "gradle",
  gemfile: "gemfile",
  pyproject: "pyproject",
  requirements: "requirements"
};
var REQUIREMENTS = /^(?:.+[-_.])?requirements(?:[-_.].*)?\.txt$/i;
var MANIFESTS = [
  [/^package\.json$/, MANIFEST2.npm],
  [/^composer\.json$/, MANIFEST2.composer],
  [/^go\.mod$/, MANIFEST2.goMod],
  [/^pom\.xml$/, MANIFEST2.pom],
  [/^build\.gradle(?:\.kts)?$/, MANIFEST2.gradle],
  [/^Gemfile$/, MANIFEST2.gemfile],
  [/^pyproject\.toml$/, MANIFEST2.pyproject],
  [REQUIREMENTS, MANIFEST2.requirements]
];
var manifestKind = (name2) => MANIFESTS.find(([pattern2]) => pattern2.test(name2))?.[1];
var ECOSYSTEM_OF = {
  npm: "npm",
  composer: "composer",
  goMod: "go",
  pom: "maven",
  gradle: "maven",
  gemfile: "gem",
  pyproject: "pip",
  requirements: "pip"
};
var DEVELOPMENT = /* @__PURE__ */ new Set([
  "dev",
  "test",
  "tests",
  "testing",
  "lint",
  "docs",
  "ci",
  "local",
  "optional"
]);
var isDevRequirements = (name2) => /requirements/i.test(name2) && REQUIREMENTS.test(name2) && name2.replace(/\.txt$/i, "").toLowerCase().split(/[-_.]/).some((word2) => DEVELOPMENT.has(word2));
var isEnvFile2 = (name2) => /^(?:\.env(?:\..+)?|.+\.env)$/i.test(name2);
var isJsonSpec = (name2) => /^(?:openapi|swagger|asyncapi).*\.json$/i.test(name2);
var isUnrecognised = (name2) => /^(?:Cargo\.toml|mix\.exs|build\.sbt|pubspec\.yaml|Package\.swift|project\.clj|Pipfile|setup\.py|setup\.cfg|.+\.csproj)$/.test(
  name2
);
var isConfig = (name2) => isEnvFile2(name2) || /\.ya?ml$/i.test(name2) || isJsonSpec(name2) || manifestKind(name2) !== void 0;
var SOURCES = [
  [/\.(?:[cm]?[jt]s|[jt]sx)$/, "npm"],
  [/\.py$/, "pip"],
  [/\.go$/, "go"],
  [/\.(?:java|kt|scala)$/, "maven"],
  [/\.php$/, "composer"],
  [/\.rb$/, "gem"]
];
var sourceEcosystem = (name2) => SOURCES.find(([pattern2]) => pattern2.test(name2))?.[1];
var isTestPath = (path) => /(?:^|\/)(?:tests?|__tests__|spec|e2e|__mocks__|testdata)\/|\.(?:test|spec)\.[^./]+$|(?:^|\/)test_[^/]*\.py$|_test\.(?:go|py)$|Tests?\.java$|(?:^|\/)conftest\.py$/.test(
  path
);

// src/stack/yaml/node.ts
var Unreadable = class extends Error {
};
var bad = (line, why) => {
  throw new Unreadable(`line ${line}: ${why}`);
};
var sizeOf = (node) => "size" in node ? node.size : 1;
var totalSize = (nodes) => nodes.reduce((sum, node) => sum + sizeOf(node), 1);
var listNode = (line, list) => ({
  line,
  list,
  size: totalSize(list)
});
var mapNode = (line, entries2) => ({
  line,
  entries: entries2,
  size: totalSize(entries2.map((each) => each.value))
});
var entry = (node, key) => node && "entries" in node ? node.entries.find((each) => each.key === key) : void 0;
var value = (node, key) => entry(node, key)?.value;
var scalar2 = (node) => node && "scalar" in node ? node.scalar : void 0;
var items = (node) => node && "list" in node ? node.list : [];

// src/stack/yaml/anchors.ts
var MAX_ALIAS_NODES = 1e4;
var NAME4 = /^[\w.-]{1,100}$/;
var newBudget = () => ({ charges: [] });
var newAnchors = (budget) => ({ named: /* @__PURE__ */ new Map(), budget });
var checkAnchorName = (name2, line) => {
  if (!NAME4.test(name2)) bad(line, "an anchor name this reader does not understand");
};
var charge = ({ charges }, size) => {
  const total = (charges.at(-1)?.total ?? 0) + size;
  charges.push({ total });
  return total;
};
var useAlias = (anchors, { name: name2, line, isQuiet }) => {
  if (!NAME4.test(name2)) bad(line, "an alias name this reader does not understand");
  const target = anchors.named.get(name2);
  if (!target) return bad(line, "an alias to an anchor that is not defined above it");
  if ("unread" in target && !isQuiet) bad(line, "block text, which this reader does not read");
  if (charge(anchors.budget, sizeOf(target)) > MAX_ALIAS_NODES) bad(line, "too many aliases");
  return target;
};

// src/stack/yaml/comment.ts
var PIECE4 = /(?<![^\s[,{])"[^"\\]*(?:\\[\s\S]?[^"\\]*)*"?|(?<![^\s[,{])'[^']*'?|(?<!\S)#/g;
var stripComment = (line) => {
  if (!line.includes("#")) return line;
  if (line.trimStart().startsWith("#")) return line.slice(0, line.indexOf("#"));
  for (const found2 of line.matchAll(PIECE4)) {
    if (found2[0] === "#") return line.slice(0, found2.index);
  }
  return line;
};

// src/stack/yaml/rows.ts
var rowOf2 = (raw, line) => {
  const text = raw.replace(/\r$/, "");
  const body = stripComment(text).trimEnd();
  if (!body.trim()) return null;
  return {
    indent: body.length - body.trimStart().length,
    text: body.trimStart(),
    line,
    hasTab: /^ *\t/.test(text)
  };
};
var rowsOf3 = (text, firstLine) => text.split("\n").flatMap((raw, index) => rowOf2(raw, firstLine + index) ?? []);
var isItem2 = (text) => text === "-" || text.startsWith("- ");

// src/stack/yaml/frames.ts
var QUIET_KEYS = /* @__PURE__ */ new Set([
  "command",
  "entrypoint",
  "args",
  "description",
  "summary",
  "script",
  "test",
  "healthcheck"
]);
var isQuietKey = (key) => QUIET_KEYS.has(key) || key.startsWith("x-");
var openMap = ({ indent: indent2, line }, handOver) => ({
  kind: "map",
  handOver,
  indent: indent2,
  line,
  isQuiet: false,
  entries: [],
  seen: /* @__PURE__ */ new Set(),
  merges: []
});
var openBlock = (row2, isQuiet, handOver) => isItem2(row2.text) ? { kind: "list", indent: row2.indent, line: row2.line, isQuiet, values: [], handOver } : openMap(row2, handOver);
var partsOfMerge = (source, line) => {
  const parts = "list" in source ? source.list : [source];
  return parts.map(
    (part2) => "entries" in part2 ? part2 : bad(line, "a merge key that is not a map")
  );
};
var addEntry = (frame, { key, isQuoted, line }, node) => {
  if (key === "<<" && !isQuoted) {
    if (frame.merges.length) bad(line, "two merge keys in one map");
    frame.merges.push(partsOfMerge(node, line));
    return;
  }
  if (frame.seen.has(key)) bad(line, "a key that appears twice");
  frame.seen.add(key);
  frame.entries.push({ key, line, value: node });
};
var toList = (frame, { anchor, anchors }) => (node) => {
  if (anchor) anchors.named.set(anchor, node);
  frame.values.push(node);
};
var toKey = (frame, waiting2, anchors) => (node) => {
  if (waiting2.anchor) anchors.named.set(waiting2.anchor, node);
  addEntry(frame, waiting2, node);
};
var withMerged = ({ entries: entries2, seen, merges }) => {
  for (const each of merges.flat().flatMap((part2) => part2.entries)) {
    if (seen.has(each.key)) continue;
    seen.add(each.key);
    entries2.push(each);
  }
  return entries2;
};
var accepts2 = (frame, row2) => row2.indent === frame.indent && (frame.kind === "map" || isItem2(row2.text));
var finish = (frame, after) => {
  if (frame.kind === "list") return listNode(frame.line, frame.values);
  if (after && after.indent > frame.indent) bad(after.line, "unexpected indentation");
  return mapNode(frame.line, withMerged(frame));
};

// src/stack/yaml/quoted.ts
var QUOTED = /^(?:"([^"\\]*(?:\\[\s\S][^"\\]*)*)"|'([^']*(?:''[^']*)*)'(?!'))/;
var ESCAPES2 = { n: "\n", t: "	" };
var escaped3 = (character) => ESCAPES2[character] ?? character;
var decode2 = (double, single2) => double === void 0 ? (single2 ?? "").replaceAll("''", "'") : double.replace(/\\([\s\S])/g, (_, character) => escaped3(character));
var unquote = (text, line) => {
  const found2 = QUOTED.exec(text);
  if (!found2) return bad(line, "a quote that is never closed");
  const [whole2, double, single2] = found2;
  if (text.slice(whole2.length).trim()) bad(line, "text after a closing quote");
  return decode2(double, single2);
};

// src/stack/yaml/flow-state.ts
var MAX_DEPTH2 = 8;
var KIND2 = { list: "list", map: "map" };
var END2 = "";
var SEPARATOR2 = ": ";
var isBlank2 = (piece) => piece.startsWith(" ") || piece.startsWith("	");
var WHAT2 = { list: "a list", map: "a { } map" };
var unclosed = (flow) => {
  const kind = flow.open.at(-1)?.kind ?? KIND2.list;
  return bad(flow.line, `${WHAT2[kind]} that does not end on its line`);
};
var openCollection = (flow, bracket) => {
  if (flow.open.length >= MAX_DEPTH2) bad(flow.line, "a [ ] or { } collection nested too deeply");
  const kind = bracket === "[" ? KIND2.list : KIND2.map;
  flow.open.push({ kind, keys: [], values: [], seen: /* @__PURE__ */ new Set() });
  return { at: kind === KIND2.list ? "item" : "entry" };
};
var addValue = ({ line }, { kind, keys, values, seen }, node) => {
  if (kind === KIND2.map) {
    const key = keys[values.length] ?? "";
    if (seen.has(key)) bad(line, "a key that appears twice");
    seen.add(key);
  }
  values.push(node);
};
var attach2 = (flow, node) => {
  const around2 = flow.open.at(-1);
  if (!around2) return { at: "done", node };
  addValue(flow, around2, node);
  return { at: "next" };
};
var finished = (line, { kind, keys, values }) => kind === KIND2.list ? listNode(line, values) : mapNode(
  line,
  values.map((each, index) => ({ key: keys[index] ?? "", line, value: each }))
);
var closeCollection = (flow) => {
  const closed2 = flow.open.pop();
  return closed2 ? attach2(flow, finished(flow.line, closed2)) : unclosed(flow);
};
var addKey2 = (flow, key) => void flow.open.at(-1)?.keys.push(key);
var attachScalar = (flow, scalar3) => attach2(flow, { line: flow.line, scalar: scalar3 });
var attachAlias = (flow, name2) => attach2(flow, useAlias(flow.anchors, { name: name2, line: flow.line, isQuiet: false }));
var openQuote = (quote2, role2) => ({
  at: "quoted",
  quote: quote2,
  role: role2,
  parts: [],
  isEscaped: false
});
var closeQuote = (flow, role2, parts) => {
  if (role2 === "value") return attachScalar(flow, parts.join(""));
  addKey2(flow, parts.join(""));
  return { at: "colon" };
};
var afterBackslash = (state, piece) => {
  state.parts.push(escaped3(piece.slice(0, 1)), piece.slice(1));
  return { ...state, isEscaped: false };
};
var readQuotedPiece = (flow, state, handed) => {
  if (!handed) return bad(flow.line, "a quote that is never closed");
  const piece = handed === SEPARATOR2 ? ":" : handed;
  if (state.isEscaped) return afterBackslash(state, piece);
  if (state.quote === '"' && piece === "\\") return { ...state, isEscaped: true };
  if (piece !== state.quote) {
    state.parts.push(piece);
    return state;
  }
  if (state.quote === '"') return closeQuote(flow, state.role, state.parts);
  return { at: "closing", role: state.role, parts: state.parts };
};
var NOT_A_PAIR = 'a { } entry that is not "key: value"';
var NOT_UNDERSTOOD = "a key this reader does not understand";
var ENDS_A_KEY = ["", ",", "[", "]", "{", "}"];
var endKey = (flow, parts) => {
  const key = parts.join("").trim();
  if (!key || /^[?&*!|>%@`]/.test(key) || /["']/.test(key)) bad(flow.line, NOT_UNDERSTOOD);
  if (key === "<<") bad(flow.line, "a merge key inside a { } map");
  addKey2(flow, key);
  return { at: "value" };
};
var readEntry = (flow, state, piece) => {
  if (isBlank2(piece)) return state;
  if (piece === "}") return closeCollection(flow);
  if (piece === '"' || piece === "'") return openQuote(piece, "key");
  if (piece === SEPARATOR2) return endKey(flow, []);
  if (!piece) return bad(flow.line, "a { } map that does not end on its line");
  return ENDS_A_KEY.includes(piece) ? bad(flow.line, NOT_A_PAIR) : { at: "key", parts: [piece] };
};
var readKey = (flow, state, piece) => {
  if (piece === SEPARATOR2) return endKey(flow, state.parts);
  if (ENDS_A_KEY.includes(piece)) return bad(flow.line, NOT_A_PAIR);
  state.parts.push(piece);
  return state;
};

// src/stack/yaml/flow.ts
var COLON = /:(?![^ \t,}])/;
var PIECE5 = /[[\]{},"'\\]|[ \t]+|[^[\]{},"'\\ \t]+/g;
var pieces = (text) => text.split(COLON).flatMap((part2, index) => [...index ? [SEPARATOR2] : [], ...part2.match(PIECE5) ?? []]);
var startValue2 = (flow, piece) => {
  if (piece === "[" || piece === "{") return openCollection(flow, piece);
  if (piece === '"' || piece === "'") return openQuote(piece, "value");
  if (piece.startsWith("*")) return { at: "alias", parts: [piece.slice(1)] };
  if (["", ",", "]", "}"].includes(piece)) {
    return bad(flow.line, "an empty item in a [ ] or { } collection");
  }
  if (/^[&!|>%@`]/.test(piece)) {
    return bad(flow.line, "an anchor, a tag or block text inside a [ ] or { } collection");
  }
  return { at: "plain", parts: [piece] };
};
var readItem = (flow, state, piece) => {
  if (isBlank2(piece)) return state;
  if (piece === "]") return closeCollection(flow);
  return piece ? startValue2(flow, piece) : bad(flow.line, "a list that does not end on its line");
};
var readValue = (flow, state, piece) => {
  if (isBlank2(piece)) return state;
  if (piece === "," || piece === "}") return readNext(flow, attachScalar(flow, ""), piece);
  return startValue2(flow, piece);
};
var CLOSERS = { list: "]", map: "}" };
var NOT_SEPARATED = {
  list: "items in a [ ] list that are not separated by commas",
  map: "entries in a { } map that are not separated by commas"
};
var readNext = (flow, state, piece) => {
  const around2 = flow.open.at(-1);
  if (isBlank2(piece) || !around2) return state;
  if (piece === ",") return { at: around2.kind === "list" ? "item" : "entry" };
  if (piece === CLOSERS[around2.kind]) return closeCollection(flow);
  return piece ? bad(flow.line, NOT_SEPARATED[around2.kind]) : unclosed(flow);
};
var endPlain = (flow, parts, piece) => {
  if (piece === "[" || piece === "{") {
    return bad(flow.line, "a [ ] or { } collection in the middle of text");
  }
  const text = parts.join("").trim();
  if (/:(\s|$)/.test(text)) bad(flow.line, 'a value with ": " in it');
  return readNext(flow, attachScalar(flow, text), piece);
};
var readPlain = (flow, state, piece) => {
  if (["", ",", "[", "]", "{", "}"].includes(piece)) return endPlain(flow, state.parts, piece);
  state.parts.push(piece);
  return state;
};
var readAlias = (flow, state, piece) => {
  if (isBlank2(piece) || ["", ",", "]", "}"].includes(piece)) {
    return readNext(flow, attachAlias(flow, state.parts.join("")), piece);
  }
  state.parts.push(piece);
  return state;
};
var readColon = (flow, state, piece) => {
  if (isBlank2(piece)) return state;
  if (piece === SEPARATOR2) return { at: "value" };
  if (!piece.startsWith(":")) return bad(flow.line, 'a { } entry that is not "key: value"');
  const value2 = { at: "value" };
  return piece === ":" ? value2 : readValue(flow, value2, piece.slice(1));
};
var readAfterQuote = (flow, state, piece) => {
  if (piece !== "'") return step3(flow, closeQuote(flow, state.role, state.parts), piece);
  state.parts.push(piece);
  return { at: "quoted", quote: piece, role: state.role, parts: state.parts, isEscaped: false };
};
var readAfterEnd = (flow, state, piece) => isBlank2(piece) || piece === END2 ? state : bad(flow.line, "text after a closing bracket");
var between = (flow, state, piece) => {
  switch (state.at) {
    case "item":
      return readItem(flow, state, piece);
    case "entry":
      return readEntry(flow, state, piece);
    case "value":
      return readValue(flow, state, piece);
    case "next":
      return readNext(flow, state, piece);
    case "colon":
      return readColon(flow, state, piece);
    case "done":
      return readAfterEnd(flow, state, piece);
  }
};
var within2 = (flow, state, piece) => {
  switch (state.at) {
    case "plain":
      return readPlain(flow, state, piece);
    case "alias":
      return readAlias(flow, state, piece);
    case "key":
      return readKey(flow, state, piece);
    case "quoted":
      return readQuotedPiece(flow, state, piece);
    case "closing":
      return readAfterQuote(flow, state, piece);
  }
};
var step3 = (flow, state, piece) => "parts" in state ? within2(flow, state, piece) : between(flow, state, piece);
var readFlow2 = (text, line, anchors) => {
  const flow = { line, anchors, open: [] };
  const all = pieces(text);
  const opened2 = openCollection(flow, all[0] ?? END2);
  const read3 = (state, piece, index) => index ? step3(flow, state, piece) : state;
  const end = step3(flow, all.reduce(read3, opened2), END2);
  return end.at === "done" ? end.node : bad(line, "a list that does not end on its line");
};

// src/stack/yaml/scalars.ts
var looksLikeKey = (text) => /^(?:"[^"]*"|'[^']*'|[^\s'"[{][^:]*?):(?:\s|$)/.test(text);
var splitKey = (text, line) => {
  const colon = text.search(/:(\s|$)/);
  if (colon < 0) bad(line, 'expected "key: value"');
  const written4 = text.slice(0, colon).trim();
  const isQuoted = /^["']/.test(written4);
  if (!isQuoted && (/^[?[{&*!|>%@`]/.test(written4) || /["']/.test(written4))) {
    bad(line, "a key this reader does not understand");
  }
  const key = isQuoted ? unquote(written4, line) : written4;
  return { key, isQuoted, rest: text.slice(colon + 1).trim() };
};
var readInline = (text, line, anchors) => {
  if (/^["']/.test(text)) return { line, scalar: unquote(text, line) };
  if (/^[[{]/.test(text)) return readFlow2(text, line, anchors);
  if (/^[&*!%@`]/.test(text)) {
    bad(line, "a tag, or an anchor or alias in a place this reader does not read");
  }
  if (/:(\s|$)/.test(text)) bad(line, 'a value with ": " in it');
  return { line, scalar: text };
};

// src/stack/yaml/values.ts
var BLOCK_HEADER = /^[|>](?:[1-9][+-]?|[+-][1-9]?)?$/;
var NOTHING3 = { skipBelow: null };
var takeAnchor = (rest2, line) => {
  if (!rest2.startsWith("&")) return { anchor: null, rest: rest2 };
  const gap = rest2.search(/\s/);
  const anchor = gap < 0 ? rest2.slice(1) : rest2.slice(1, gap);
  checkAnchorName(anchor, line);
  const after = gap < 0 ? "" : rest2.slice(gap).trimStart();
  if (after.startsWith("*")) bad(line, "an anchor on an alias");
  return { anchor, rest: after };
};
var isBelow2 = ({ row: row2, inList }, next2) => next2.indent > row2.indent || !inList && next2.indent === row2.indent && isItem2(next2.text);
var sameRow = (value2, anchors) => {
  const { rest: rest2, row: row2, next: next2, isQuiet } = value2;
  const node = rest2.startsWith("*") ? useAlias(anchors, { name: rest2.slice(1), line: row2.line, isQuiet }) : readInline(rest2, row2.line, anchors);
  if (next2 && next2.indent > row2.indent) bad(next2.line, "text continues a value on several lines");
  return node;
};
var blockText = ({ rest: rest2, row: row2, isQuiet }) => {
  if (!BLOCK_HEADER.test(rest2)) bad(row2.line, "block text this reader does not understand");
  if (!isQuiet) bad(row2.line, "block text, which this reader does not read");
  return { line: row2.line, unread: true };
};
var read = (reading, value2) => {
  const { rest: rest2, row: row2, next: next2, isQuiet, handOver } = value2;
  if (!rest2 && next2 && isBelow2(value2, next2)) {
    reading.frames.push(openBlock(next2, isQuiet, handOver));
    return NOTHING3;
  }
  const isText2 = /^[|>]/.test(rest2);
  const node = !rest2 ? { line: row2.line, scalar: "" } : isText2 ? blockText(value2) : sameRow(value2, reading.anchors);
  handOver(node);
  return isText2 ? { skipBelow: row2.indent } : NOTHING3;
};
var takeKey = (reading, frame, { row: row2, next: next2 }) => {
  if (isItem2(row2.text)) bad(row2.line, "a list item where a key was expected");
  const { key, isQuoted, rest: rest2 } = splitKey(row2.text, row2.line);
  const { anchor, rest: after } = takeAnchor(rest2, row2.line);
  const handOver = toKey(frame, { key, isQuoted, line: row2.line, anchor }, reading.anchors);
  const isQuiet = !isQuoted && isQuietKey(key);
  return read(reading, { rest: after, row: row2, next: next2, inList: false, isQuiet, handOver });
};
var takeItem = (reading, frame, { row: row2, next: next2 }) => {
  const rest2 = row2.text === "-" ? "" : row2.text.slice(2).trimStart();
  if (isItem2(rest2)) bad(row2.line, "a list inside a list item on one line");
  if (rest2 && looksLikeKey(rest2)) {
    const inner = { ...row2, indent: frame.indent + row2.text.length - rest2.length, text: rest2 };
    const map = openMap(inner, toList(frame, { anchor: null, anchors: reading.anchors }));
    reading.frames.push(map);
    return takeKey(reading, map, { row: inner, next: next2 });
  }
  const { anchor, rest: after } = takeAnchor(rest2, row2.line);
  const handOver = toList(frame, { anchor, anchors: reading.anchors });
  const value2 = { rest: after, row: row2, next: next2, inList: true, isQuiet: frame.isQuiet, handOver };
  return read(reading, value2);
};
var takeRow = (reading, frame, pair) => frame.kind === "list" ? takeItem(reading, frame, pair) : takeKey(reading, frame, pair);

// src/stack/yaml/document.ts
var closeFor = (reading, row2) => {
  const closes = () => {
    const top2 = reading.frames.at(-1);
    return Boolean(top2) && !(top2 && row2 && accepts2(top2, row2));
  };
  while (closes()) {
    const closed2 = reading.frames.pop();
    if (!closed2) break;
    const node = finish(closed2, row2);
    if (!closed2.handOver) return node;
    closed2.handOver(node);
  }
  return null;
};
var readDocument = (text, firstLine, budget) => {
  const rows3 = rowsOf3(text, firstLine);
  const [first2] = rows3;
  if (!first2) return null;
  const reading = { frames: [openBlock(first2, false, null)], anchors: newAnchors(budget) };
  const skipped = /* @__PURE__ */ new Set();
  const step7 = (progress, row2, index) => {
    if (progress.leftover) return progress;
    if (progress.skipBelow !== null && row2.indent > progress.skipBelow) {
      skipped.add(row2.line);
      return progress;
    }
    const root3 = closeFor(reading, row2);
    const top2 = reading.frames.at(-1);
    if (!top2) return { skipBelow: null, root: root3, leftover: row2 };
    return { ...takeRow(reading, top2, { row: row2, next: rows3[index + 1] }), root: root3, leftover: null };
  };
  const end = rows3.reduce(step7, { skipBelow: null, root: null, leftover: null });
  const root2 = end.leftover ? end.root : closeFor(reading, void 0);
  const tabbed = rows3.find((row2) => row2.hasTab && !skipped.has(row2.line));
  if (tabbed) bad(tabbed.line, "a tab used as indentation");
  if (end.leftover) bad(end.leftover.line, "unexpected indentation");
  return root2;
};

// src/stack/yaml/documents.ts
var isDivider = (line) => /^---(\s|$)/.test(line) || /^\.\.\.\s*$/.test(line);
var split = (text) => {
  const lines3 = text.replace(/\r\n/g, "\n").split("\n");
  const dividers = lines3.flatMap((line, index) => isDivider(line) ? [index] : []);
  return [-1, ...dividers].flatMap((divider, position) => {
    const rest2 = lines3[divider] ?? "";
    const body = lines3.slice(divider + 1, dividers[position] ?? lines3.length);
    if (divider < 0 || !/^---\s+(?!#)\S/.test(rest2)) {
      return [{ firstLine: divider + 2, lines: body }];
    }
    const error = `line ${divider + 1}: content after "---" on the same line`;
    return [{ error }];
  });
};
var read2 = (part2, budget) => {
  if ("error" in part2) return { node: null, error: part2.error };
  try {
    return { node: readDocument(part2.lines.join("\n"), part2.firstLine, budget) };
  } catch (error) {
    if (!(error instanceof Unreadable)) throw error;
    return { node: null, error: error.message };
  }
};
var parseDocs = (text) => {
  const budget = newBudget();
  return split(text).map((part2) => read2(part2, budget)).filter((document) => document.node || document.error);
};

// src/stack/readers/read.ts
var problemAt = (line, why) => `line ${line}: ${why}`;
var readDocuments = (text, read3) => {
  const documents2 = parseDocs(text).map(({ node, error }) => {
    if (error) return { value: [], problems: [error] };
    return node ? read3(node) : { value: [], problems: [] };
  });
  return {
    value: documents2.flatMap((document) => document.value),
    problems: documents2.flatMap((document) => document.problems)
  };
};

// src/stack/readers/compose.ts
var buildOf = (build2) => {
  if (!build2) return null;
  const context = scalar2(build2.value) || scalar2(value(build2.value, "context")) || ".";
  return { context, line: build2.line };
};
var dependsOf = (node) => {
  if (node && "list" in node) return node.list.map(scalar2);
  return node && "entries" in node ? node.entries.map((each) => each.key) : [];
};
var serviceOf3 = ({ key, line, value: service }) => {
  const image = entry(service, "image");
  return {
    name: key,
    line,
    image: scalar2(image?.value),
    imageLine: image?.line,
    build: buildOf(entry(service, "build")),
    depends: dependsOf(value(service, "depends_on")),
    ports: items(value(service, "ports")).map(scalar2)
  };
};
var servicesOf3 = (root2) => {
  const found2 = entry(root2, "services");
  if (!found2) return { value: [], problems: [] };
  if ("entries" in found2.value) {
    return { value: found2.value.entries.map(serviceOf3), problems: [] };
  }
  return { value: [], problems: [problemAt(found2.line, "services is not a map of names")] };
};
var readCompose = (text) => readDocuments(text, servicesOf3);

// src/stack/readers/workloads.ts
var WORKLOADS = /^(Deployment|StatefulSet|DaemonSet|Job|CronJob)$/;
var podOf = (spec) => value(value(value(value(spec, "jobTemplate"), "spec"), "template"), "spec") ?? value(value(spec, "template"), "spec");
var containersOf = (node) => {
  const kind = scalar2(value(node, "kind"));
  if (kind === void 0 || !WORKLOADS.test(kind)) return [];
  const name2 = entry(value(node, "metadata"), "name");
  return items(value(podOf(value(node, "spec")), "containers")).flatMap((container) => {
    const image = entry(container, "image");
    if (!name2 || !image) return [];
    const found2 = { name: scalar2(name2.value), line: name2.line };
    return [{ ...found2, image: scalar2(image.value), imageLine: image.line, kind }];
  });
};
var readKube = (text) => readDocuments(text, (node) => ({ value: [...containersOf(node)], problems: [] }));
var chartOf = ({ key, line, value: chart }) => {
  const image = entry(chart, "image");
  if (!image || scalar2(value(chart, "enabled")) === "false") return [];
  const repository = scalar2(image.value) ?? scalar2(value(image.value, "repository"));
  if (!repository) return [];
  const imageLine = entry(image.value, "repository")?.line ?? image.line;
  return [{ name: key, line, image: repository, imageLine }];
};
var readHelm = (text) => readDocuments(text, (root2) => ({
  value: "entries" in root2 ? root2.entries.flatMap(chartOf) : [],
  problems: []
}));

// src/stack/readers/gem-lines.ts
var groupNames = (line) => {
  const text = line.trim();
  if (!/^group(?![A-Za-z0-9_])/.test(text)) return null;
  const rest2 = text.slice(5).trimEnd();
  if (!/(?<![A-Za-z0-9_])do$/.test(rest2)) return null;
  const inner = rest2.slice(0, -2).trim();
  const names2 = inner.startsWith("(") ? inner.slice(1).trim() : inner;
  return names2.endsWith(")") ? names2.slice(0, -1) : names2;
};
var gemOf = (line) => {
  const text = line.trimStart();
  const head = /^gem(?![A-Za-z0-9_])[ \t\r\n]*(?:\([ \t\r\n]*)?(["'])/.exec(text);
  if (!head) return null;
  const [opening3, quote2 = ""] = head;
  const end = text.indexOf(quote2, opening3.length);
  const pkg = end < 0 ? "" : text.slice(opening3.length, end);
  return pkg && !/["']/.test(pkg) ? { pkg, rest: text.slice(end + 1) } : null;
};
var isEnd = (line) => /^\s*end(?![A-Za-z0-9_])/.test(line);

// src/stack/readers/gemfile.ts
var GROUP_KEY = /(?:^|[\s,({])[:"']?groups?["']?\s*(?:=>|:(?!:))/;
var NOT_REQUIRED = /\brequire:\s*false\b|:require\s*=>\s*false\b/;
var enter = (blocks, line, names2) => {
  const indent2 = line.length - line.trimStart().length;
  const isRuntime3 = /\bdefault\b/.test(names2);
  const isUnloaded = !isRuntime3 || Boolean(blocks.at(-1)?.isUnloaded);
  blocks.push({ indent: indent2, isRuntime: isRuntime3, isUnloaded });
};
var leave = (blocks, line) => {
  const indent2 = line.length - line.trimStart().length;
  if (isEnd(line) && blocks.at(-1)?.indent === indent2) blocks.pop();
};
var dependency = ({ pkg, rest: rest2 }, line, isUnloaded) => {
  const isGrouped = GROUP_KEY.test(rest2) && !/\bdefault\b/.test(rest2);
  return { pkg, line, dev: isGrouped || isUnloaded, noRequire: NOT_REQUIRED.test(rest2) };
};
var readGemfile = (text) => {
  const blocks = [];
  const deps = text.split("\n").flatMap((raw, index) => {
    const line = raw.replace(/\s#.*$/, "");
    const names2 = groupNames(line);
    if (names2 === null) leave(blocks, line);
    else enter(blocks, line, names2);
    const gem2 = gemOf(line);
    return gem2 ? [dependency(gem2, index + 1, Boolean(blocks.at(-1)?.isUnloaded))] : [];
  });
  return { value: { name: null, deps }, problems: [] };
};

// src/stack/readers/go-mod.ts
var requirement = (found2, { text, line }, isListed2) => {
  const pattern2 = isListed2 ? /^(\S+)\s+v\S+/ : /^require\s+(\S+)\s+v\S+/;
  const pkg = pattern2.exec(text)?.[1];
  if (pkg !== void 0) {
    if (!/\/\/\s*indirect/.test(text)) found2.deps.push({ pkg, line });
  } else if (isListed2 && text && !text.startsWith("//")) {
    found2.problems.push(problemAt(line, "a require line this reader cannot parse"));
  }
};
var readGoMod = (text) => {
  const found2 = { deps: [], problems: [] };
  const lines3 = text.split("\n").map((raw) => raw.trim());
  const step7 = (isListed2, current, index) => {
    if (/^require\s*\($/.test(current)) return true;
    if (isListed2 && current === ")") return false;
    requirement(found2, { text: current, line: index + 1 }, isListed2);
    return isListed2;
  };
  lines3.reduce(step7, false);
  const modules = lines3.flatMap((line) => /^module\s+(\S+)/.exec(line)?.[1] ?? []);
  return {
    value: { name: modules.at(-1) ?? null, deps: found2.deps },
    problems: found2.problems
  };
};

// src/stack/readers/backwards.ts
var MAX_SPACES = 200;
var MAX_STEPS = 400;
var MAX_AFTER = 600;
var MAX_WORD = 64;
var mirrored = (text) => text.split("").reverse().join("");
var blanks = (text, limit) => Math.min(/^[ \t\r\n]*/.exec(text)?.[0].length ?? 0, limit);
var matching2 = (text) => {
  if (!text.includes("(")) return null;
  const depths = [];
  for (const found2 of text.matchAll(/[()]/g)) {
    if (found2[0] === ")") depths.push(found2.index);
    else {
      depths.pop();
      if (!depths.length) return found2.index + 1;
    }
  }
  return null;
};
var skipArguments = (back) => {
  const spaces = blanks(back, MAX_SPACES);
  if (!back.startsWith(")", spaces)) return { length: spaces, spare: 0 };
  const within3 = back.slice(spaces, MAX_STEPS);
  const length = matching2(within3);
  if (length === null) {
    return { length: spaces + within3.length, spare: MAX_AFTER - MAX_STEPS - 1 };
  }
  return { length: spaces + length, spare: MAX_AFTER - spaces - length };
};
var wordBefore = (mirror, at4) => {
  const start4 = mirror.length - at4;
  if (!/^[A-Za-z0-9_) \t\r\n]/.test(mirror.charAt(start4))) return "";
  const back = mirror.slice(start4, start4 + MAX_AFTER + MAX_SPACES + MAX_WORD);
  const { length, spare } = skipArguments(back);
  const rest2 = back.slice(length);
  return mirrored(/^[A-Za-z0-9_]{0,64}/.exec(rest2.slice(blanks(rest2, spare)))?.[0] ?? "");
};

// src/stack/readers/gradle-pieces.ts
var PIECE6 = /\n|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"[^"\\\n]*(?:\\[\s\S]?[^"\\\n]*)*"?|'[^'\\\n]*(?:\\[\s\S]?[^'\\\n]*)*'?|[{};]|[^\n/"'{};\t\r ]+|\//g;
var gradlePieces = (text) => Array.from(text.matchAll(PIECE6), (found2) => ({ text: found2[0], at: found2.index }));

// src/stack/readers/gradle.ts
var RUNTIME = /^["']?(?:implementation|api|runtimeOnly|compile|runtime)["']?\b/;
var COORDINATES = /["']([\w.-]+:[\w.-]+)(?::[^"']*)?["']/;
var MAX_STATEMENT = 300;
var isRuntime = (blocks) => {
  const [outer, inner] = blocks;
  if (blocks.length === 1) return outer === "dependencies";
  const isForAll = outer === "allprojects" || outer === "subprojects";
  return blocks.length === 2 && isForAll && inner === "dependencies";
};
var CODE = /^(?:[^\n/]|\/(?![/*]))*/;
var codeAt = (text, at4) => CODE.exec(text.slice(at4, at4 + MAX_STATEMENT))?.[0] ?? "";
var statement = (script, at4, line) => {
  if (!isRuntime(script.blocks)) return;
  const code = codeAt(script.text, at4);
  if (!RUNTIME.test(code)) return;
  const pkg = COORDINATES.exec(code.replace(RUNTIME, ""))?.[1];
  if (pkg !== void 0) script.deps.push({ pkg, line });
  else if (/\blibs\./.test(code)) {
    script.problems.push(problemAt(line, "version catalog not read"));
  }
};
var mark = ({ blocks, mirror }, { text, at: at4 }) => {
  if (text === "{") blocks.push(wordBefore(mirror, at4));
  if (text === "}") blocks.pop();
  return text === "{" || text === "}" || text === ";";
};
var step4 = (script, place, piece) => {
  const { text, at: at4 } = piece;
  if (text === "\n") return { line: place.line + 1, isStart: true };
  if (text.startsWith("/*")) {
    return { ...place, line: place.line + text.split("\n").length - 1 };
  }
  if (text.startsWith("//")) return place;
  if (place.isStart) statement(script, at4, place.line);
  const isStart = mark(script, piece);
  return isStart === place.isStart ? place : { line: place.line, isStart };
};
var readGradle = (text) => {
  const script = { text, mirror: mirrored(text), blocks: [], deps: [], problems: [] };
  const start4 = { line: 1, isStart: true };
  gradlePieces(text).reduce((place, piece) => step4(script, place, piece), start4);
  return { value: { name: null, deps: script.deps }, problems: script.problems };
};

// src/stack/readers/package-json.ts
var TOKEN = /"[^"\\]*(?:\\[\s\S][^"\\]*)*"|[{}[\]:]|[^\s"{}[\]:]+/g;
var tokensOf = (text) => text.split("\n").flatMap(
  (line, index) => (line.match(TOKEN) ?? []).map((token) => ({ text: token, line: index + 1 }))
);
var unescaped2 = (quoted4) => (quoted4 ?? "").slice(1, -1).replace(/\\([\s\S])/g, "$1");
var noteKey = (sections2, path, key) => {
  const name2 = unescaped2(key.text);
  const [, above] = path;
  if (path.length === 1 && !sections2.has(name2)) {
    sections2.set(name2, { line: key.line, keys: /* @__PURE__ */ new Map() });
  } else if (path.length === 2 && typeof above === "string") {
    const keys = sections2.get(above)?.keys;
    if (keys && !keys.has(name2)) keys.set(name2, key.line);
  }
};
var standsUnder = (tokens, brace) => tokens[brace - 1]?.text === ":" ? unescaped2(tokens[brace - 2]?.text) : null;
var followBrackets = (path, tokens, at4) => {
  const text = tokens[at4]?.text;
  if (text === "{") path.push(standsUnder(tokens, at4));
  else if (text === "[") path.push(null);
  else if (text === "}" || text === "]") path.pop();
};
var sectionsOf2 = (text) => {
  const tokens = tokensOf(text);
  const sections2 = /* @__PURE__ */ new Map();
  const path = [];
  for (const [index, token] of tokens.entries()) {
    const isKey = token.text.startsWith('"') && tokens[index + 1]?.text === ":";
    if (isKey) noteKey(sections2, path, token);
    else followBrackets(path, tokens, index);
  }
  return sections2;
};
var objectOf = (text) => {
  const parsed2 = attempt(() => parseJson(text));
  if (!parsed2.ok) throw new Unreadable("not valid JSON");
  if (!isRecord(parsed2.value)) throw new Unreadable("not a JSON object");
  return parsed2.value;
};
var jsonManifest = (text, section) => {
  const json = objectOf(text);
  const found2 = sectionsOf2(text).get(section);
  const block3 = json[section] === void 0 ? {} : json[section];
  if (!isRecord(block3)) throw new Unreadable(`${section} is not an object of names and versions`);
  const deps = Object.keys(block3).map((pkg) => ({
    pkg,
    line: found2?.keys.get(pkg) ?? found2?.line ?? 1
  }));
  const name2 = typeof json["name"] === "string" ? json["name"] : null;
  return { value: { name: name2, deps }, problems: [] };
};
var readNpm = (text) => jsonManifest(text, "dependencies");
var readComposer = (text) => {
  const { value: value2, problems } = jsonManifest(text, "require");
  const deps = value2.deps.filter(({ pkg }) => pkg !== "php" && !pkg.startsWith("ext-"));
  return { value: { ...value2, deps }, problems };
};

// src/stack/readers/pom-dependency.ts
var POM_LEAVES = /* @__PURE__ */ new Set([
  "groupId",
  "artifactId",
  "scope",
  "optional"
]);
var isRuntime2 = ({ scope, optional }) => (!scope || scope === "compile" || scope === "runtime") && optional !== "true";
var collect2 = ({ deps, problems }, found2) => {
  const { groupId, artifactId, artifactLine, line } = found2;
  if (!groupId || !artifactId) {
    problems.push(problemAt(line, "a dependency without a group and an artifact"));
  } else if (isRuntime2(found2)) deps.push({ pkg: `${groupId}:${artifactId}`, line: artifactLine });
};

// src/stack/readers/xml.ts
var PIECE7 = /<!--[\s\S]*?-->|<!--[\s\S]*|<!\[CDATA\[[\s\S]*?\]\]>|<!\[CDATA\[[\s\S]*|<[^>]*>|<[^>]*|\n|[^<\n]+/g;
var isOpen = (piece) => {
  if (piece.startsWith("<!--")) return piece.length < 7 || !piece.endsWith("-->");
  if (piece.startsWith("<![CDATA[")) return !piece.endsWith("]]>");
  return !piece.endsWith(">");
};
var pieceOf = (piece) => {
  if (piece === "\n") return { kind: "text", text: piece, lines: 1 };
  if (!piece.startsWith("<")) return { kind: "text", text: piece, lines: 0 };
  if (isOpen(piece)) return { kind: "unclosed" };
  const lines3 = piece.includes("\n") ? piece.split("\n").length - 1 : 0;
  if (piece.startsWith("<!--")) return { kind: "comment", lines: lines3 };
  if (piece.startsWith("<![CDATA[")) return { kind: "text", text: piece.slice(9, -3), lines: lines3 };
  return { kind: "tag", inner: piece.slice(1, -1), lines: lines3 };
};
var xmlPieces = (text) => (text.match(PIECE7) ?? []).map(pieceOf);

// src/stack/readers/pom.ts
var unclosed2 = () => {
  throw new Unreadable("an XML element or comment that is never closed");
};
var endLeaf = ({ open: open2 }, place) => {
  const { leaf, dep, name: name2 } = place;
  if (!leaf) return place;
  const value2 = leaf.parts.join("").trim();
  if (dep) return { ...place, leaf: null, dep: { ...dep, [leaf.tag]: value2 } };
  const isOwn = leaf.tag === "artifactId" && open2.length === 2 && open2[0] === "project";
  return { ...place, leaf: null, name: isOwn ? name2 ?? value2 : name2 };
};
var closeTag = (found2, place, closing2) => {
  const { open: open2 } = found2;
  if (open2.at(-1) !== closing2) throw new Unreadable("XML elements closed out of order");
  const isDependency = open2.length === 3 && closing2 === "dependency";
  open2.pop();
  if (!place.dep || !isDependency) return place;
  collect2(found2, place.dep);
  return { ...place, dep: null };
};
var isDependencyAt = (open2) => open2.length === 3 && open2[0] === "project" && open2[1] === "dependencies" && open2[2] === "dependency";
var isOwnName = (open2) => open2.length === 2 && open2[0] === "project" && open2[1] === "artifactId";
var openInside = (open2, place, tag) => {
  const { dep, line } = place;
  if (!dep) return isOwnName(open2) ? { ...place, leaf: { tag, parts: [] } } : place;
  if (open2.length !== 4 || !POM_LEAVES.has(tag)) return place;
  const at4 = tag === "artifactId" ? { ...dep, artifactLine: line } : dep;
  return { ...place, dep: at4, leaf: { tag, parts: [] } };
};
var openTag = ({ open: open2 }, place, inner) => {
  const tag = /^[^ \t\r\n/]*/.exec(inner)?.[0] ?? "";
  if (inner.endsWith("/")) return place;
  open2.push(tag);
  return openInside(open2, place, tag);
};
var passed = (place, lines3) => lines3 ? { ...place, line: place.line + lines3 } : place;
var readTag = (found2, before, piece) => {
  const ended2 = endLeaf(found2, before);
  const place = passed(ended2, piece.lines);
  const { inner } = piece;
  if (inner.startsWith("?") || inner.startsWith("!")) return place;
  if (inner.startsWith("/")) return closeTag(found2, place, inner.slice(1).trim());
  const next2 = openTag(found2, place, inner);
  const isNew = isDependencyAt(found2.open) && !inner.endsWith("/");
  return isNew ? { ...next2, dep: { line: ended2.line } } : next2;
};
var step5 = (found2, place, piece) => {
  switch (piece.kind) {
    case "unclosed":
      endLeaf(found2, place);
      return unclosed2();
    case "tag":
      return readTag(found2, place, piece);
    case "text":
      place.leaf?.parts.push(piece.text);
      return passed(place, piece.lines);
    case "comment":
      return passed(place, piece.lines);
  }
};
var readPom = (text) => {
  const found2 = { open: [], deps: [], problems: [] };
  const start4 = { line: 1, dep: null, leaf: null, name: null };
  const { name: name2 } = xmlPieces(text).reduce((place, piece) => step5(found2, place, piece), start4);
  if (found2.open.length) unclosed2();
  return { value: { name: name2, deps: found2.deps }, problems: found2.problems };
};

// src/stack/readers/pip-name.ts
var REQUIREMENT = /^([A-Za-z0-9][A-Za-z0-9._-]*)[ \t\r\n]*(?:\[[^\]]*\][ \t\r\n]*)?(?=$|[;@(<>=!~])/;
var pipName = (text) => REQUIREMENT.exec(text)?.[1] ?? null;

// src/stack/readers/toml.ts
var STRING2 = /"[^"\\]*(?:\\[\s\S][^"\\]*)*"|'[^']*'|["']/g;
var contentOf2 = (quoted4) => {
  const inner = quoted4.slice(1, -1);
  const isEscaped = quoted4.startsWith('"') && inner.includes("\\");
  return isEscaped ? inner.replace(/\\([\s\S])/g, "$1") : inner;
};
var quotedStrings = (line) => {
  const found2 = [];
  for (const [quoted4] of line.matchAll(STRING2)) {
    if (quoted4.length === 1) break;
    found2.push(contentOf2(quoted4));
  }
  return found2;
};
var lengthOf2 = (pattern2, line) => pattern2.exec(line)?.[0].length ?? 0;
var tableHead = (line) => {
  const open2 = lengthOf2(/^\[*/, line);
  const close3 = line.length - lengthOf2(/(?<!\])\]+$/, line);
  if (open2 === 0 || close3 === line.length) return null;
  const name2 = line.slice(open2, close3).trim();
  return name2 && !name2.includes("]") ? name2 : null;
};
var BRACKET = /"[^"\\]*(?:\\[\s\S]?[^"\\]*)*"?|'[^']*'?|[[\]]/g;
var STEPS = { "[": 1, "]": -1 };
var bracketDepth = (line) => {
  if (!line.includes("[") && !line.includes("]")) return 0;
  return (line.match(BRACKET) ?? []).reduce((depth, piece) => depth + (STEPS[piece] ?? 0), 0);
};

// src/stack/readers/pyproject.ts
var listed8 = (found2, text, line) => {
  for (const each of quotedStrings(text)) {
    if (/extra\s*==/.test(each)) continue;
    const pkg = pipName(each.trim());
    if (pkg === null) found2.problems.push(problemAt(line, "a dependency this reader cannot parse"));
    else found2.deps.push({ pkg, line });
  }
};
var poetry = (found2, text, line) => {
  const pkg = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/.exec(text)?.[1];
  if (pkg === void 0) {
    found2.problems.push(problemAt(line, "a dependency line this reader cannot parse"));
  } else if (pkg.toLowerCase() !== "python" && !/\boptional\s*=\s*true\b/.test(text)) {
    found2.deps.push({ pkg, line });
  }
};
var openList = (found2, text, line) => {
  if (!text.includes("[")) {
    throw new Unreadable(problemAt(line, "dependencies that are not a list"));
  }
  const list = text.slice(text.indexOf("["));
  listed8(found2, list, line);
  return bracketDepth(list);
};
var enterTable = (found2, table2, line) => {
  if (!/^tool\.poetry\.dependencies\./.test(table2)) return;
  const why = "a dependency written as its own table, which this reader does not read";
  found2.problems.push(problemAt(line, why));
};
var inTable = (found2, place, { text, line }) => {
  const head = tableHead(text);
  if (head !== null) {
    enterTable(found2, head, line);
    return { ...place, table: head };
  }
  const isList = place.table === "project" && /^dependencies\s*=/.test(text);
  const depth = isList ? openList(found2, text, line) : place.depth;
  if (place.table === "tool.poetry.dependencies" && text) poetry(found2, text, line);
  return { ...place, depth };
};
var nameOf3 = ({ table: table2, name: name2 }, text) => {
  const found2 = /^name\s*=\s*["']([^"']+)["']/.exec(text)?.[1];
  const isOwn = table2 === "project" || table2 === "tool.poetry";
  return found2 !== void 0 && isOwn ? found2 : name2;
};
var step6 = (found2, place, current) => {
  if (place.depth > 0) {
    listed8(found2, current.text, current.line);
    const delta = bracketDepth(current.text);
    return delta ? { ...place, depth: place.depth + delta } : place;
  }
  const next2 = inTable(found2, place, current);
  return { ...next2, name: nameOf3(next2, current.text) };
};
var uncommented = (line) => line.includes("#") ? line.replace(/(^|\s)#.*$/, "") : line;
var readPyproject = (text) => {
  const found2 = { deps: [], problems: [] };
  const lines3 = text.split("\n").map((raw, index) => ({ text: uncommented(raw).trim(), line: index + 1 }));
  const start4 = { table: "", depth: 0, name: null };
  const { name: name2 } = lines3.reduce((place, line) => step6(found2, place, line), start4);
  return { value: { name: name2, deps: found2.deps }, problems: found2.problems };
};

// src/stack/readers/requirements.ts
var EGG = /[#&]egg=([A-Za-z0-9][A-Za-z0-9._-]*)/;
var FETCHED = /^(?:[A-Za-z][A-Za-z0-9+.-]*:\/\/|git\+|file:|\.{0,2}\/|\.$)/;
var includeOf = (text, line) => {
  const file = /^(?:-r|--requirement)[\s=]*(\S+)/.exec(text)?.[1];
  if (file !== void 0) return { path: file, line };
  const constraint = /^(?:-c|--constraint)[\s=]*(\S+)/.exec(text)?.[1];
  return constraint === void 0 ? null : { path: constraint, line, constraint: true };
};
var fetched3 = (raw, line) => {
  const egg = EGG.exec(raw.trim())?.[1];
  if (egg !== void 0) return { dep: { pkg: egg, line } };
  return { problem: problemAt(line, "a URL or path requirement") };
};
var packageOf = (raw, line) => {
  const written4 = raw.replace(/\s#.*$/, "").trim();
  const text = written4.replace(
    /^(?:-e|--editable)[\s=]+/,
    (flag) => written4.length > flag.length ? "" : flag
  );
  if (!text || /^[#-]/.test(text) || /extra\s*==/.test(text)) return {};
  if (FETCHED.test(text)) return fetched3(raw, line);
  const pkg = pipName(text);
  return pkg === null ? {} : { dep: { pkg, line } };
};
var readLine2 = (raw, line) => {
  const include = includeOf(raw.replace(/\s#.*$/, "").trim(), line);
  return { ...packageOf(raw, line), ...include ? { include } : {} };
};
var readRequirements = (text) => {
  const lines3 = text.split("\n").map((raw, index) => readLine2(raw, index + 1));
  return {
    value: {
      name: null,
      deps: lines3.flatMap(({ dep }) => dep ?? []),
      includes: lines3.flatMap(({ include }) => include ?? [])
    },
    problems: lines3.flatMap(({ problem: problem3 }) => problem3 ?? [])
  };
};

// src/stack/sources/manifest.ts
var READERS = {
  npm: readNpm,
  composer: readComposer,
  goMod: readGoMod,
  pom: readPom,
  gradle: readGradle,
  gemfile: readGemfile,
  pyproject: readPyproject,
  requirements: readRequirements
};
var isReadWhole = (kind) => kind === MANIFEST2.npm || kind === MANIFEST2.composer || kind === MANIFEST2.pom;
var unreadLines = (file, problems) => problems.map((reason2) => ({ file, reason: reason2 }));
var manifestFinding = (file, kind, text) => {
  const { value: value2, problems } = READERS[kind](text);
  const { name: name2, deps, includes: includes2 } = value2;
  const ecosystem = ECOSYSTEM_OF[kind];
  return {
    unread: unreadLines(file, problems),
    inputs: [file],
    holding: {
      kind: "manifest",
      manifest: { file, folder: folderOf(file), name: name2, deps, ecosystem }
    },
    ...includes2 ? { includes: includes2 } : {}
  };
};

// src/stack/sources/deploy.ts
var held = (file, { value: value2, problems }, holding) => ({
  unread: unreadLines(file, problems),
  inputs: [file],
  holding: holding(value2)
});
var composeFinding = (file, text) => held(file, readCompose(text), (services) => ({
  kind: "compose",
  compose: { file, folder: folderOf(file), services }
}));
var workloadsFinding = (file, type, read3) => held(file, read3, (workloads) => ({
  kind: "workloads",
  workloads: { file, folder: folderOf(file), type, workloads }
}));
var helmFinding = (file, text) => workloadsFinding(file, "helm", readHelm(text));
var kubeFinding = (file, text) => {
  if (!text.includes("{{")) return workloadsFinding(file, "kubernetes", readKube(text));
  const reason2 = "a Helm template, which needs rendering first";
  return { unread: [{ file, reason: reason2 }], inputs: [] };
};

// src/stack/readers/env.ts
var CLOSERS2 = {
  '"': /(?<!\\)"/,
  "'": /(?<!\\)'/,
  "`": /(?<!\\)`/
};
var ASSIGNMENT2 = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(["'`]?)/;
var readEnv2 = (text) => {
  const keys = [];
  const step7 = (awaited, line, index) => {
    if (awaited) return awaited.test(line) ? null : awaited;
    const found2 = ASSIGNMENT2.exec(line);
    if (!found2) return null;
    const [assignment, key = "", quote2 = ""] = found2;
    keys.push({ key, line: index + 1 });
    const closer = CLOSERS2[quote2];
    return closer && !closer.test(line.slice(assignment.length)) ? closer : null;
  };
  text.split("\n").reduce(step7, null);
  return keys;
};

// src/stack/readers/spec.ts
var METHODS3 = /* @__PURE__ */ new Set([
  "get",
  "post",
  "put",
  "patch",
  "delete",
  "head",
  "options"
]);
var entriesOf4 = (node) => node && "entries" in node ? node.entries : [];
var baseOf2 = (root2) => {
  const info = entry(root2, "info");
  const title = entry(info?.value, "title");
  return { title: scalar2(title?.value) ?? "", titleLine: title?.line ?? info?.line ?? 1 };
};
var channelOf = ({ key, line, value: channel }) => ({
  name: key,
  line,
  operations: entriesOf4(channel).filter((each) => each.key === "publish" || each.key === "subscribe").map((each) => ({
    op: `${each.key} ${scalar2(value(each.value, "operationId")) ?? ""}`.trim(),
    line: each.line
  }))
});
var eventsOf = (root2) => {
  const [server] = entriesOf4(value(root2, "servers"));
  return {
    ...baseOf2(root2),
    type: "asyncapi",
    protocol: (scalar2(value(server?.value, "protocol")) ?? "").toLowerCase(),
    channels: entriesOf4(value(root2, "channels")).map(channelOf)
  };
};
var requestsOf2 = (root2) => ({
  ...baseOf2(root2),
  type: "openapi",
  operations: entriesOf4(value(root2, "paths")).flatMap(
    (path) => entriesOf4(path.value).filter((method) => METHODS3.has(method.key)).map((method) => ({ op: `${method.key.toUpperCase()} ${path.key}`, line: method.line }))
  )
});
var specsOf = (root2) => {
  if (entry(root2, "asyncapi")) return [eventsOf(root2)];
  return entry(root2, "openapi") || entry(root2, "swagger") ? [requestsOf2(root2)] : [];
};
var readSpec = (text) => readDocuments(text, (root2) => ({ value: specsOf(root2), problems: [] }));

// src/stack/sources/described.ts
var specFinding = (file, text) => {
  const { value: value2, problems } = readSpec(text);
  const specs = value2.map((spec) => ({ file, folder: folderOf(file), spec }));
  return {
    unread: unreadLines(file, problems),
    inputs: [file],
    holding: { kind: "specs", specs }
  };
};
var envFinding = (file, text) => ({
  unread: [],
  inputs: [],
  holding: { kind: "env", env: { file, folder: folderOf(file), keys: readEnv2(text) } }
});

// src/stack/sources/config.ts
var NOTHING4 = { unread: [], inputs: [] };
var isCompose = (name2, text) => /^(?:docker-)?compose(?:\.[\w-]+)?\.ya?ml$/i.test(name2) || !/^values/i.test(name2) && /^services[ \t]*:/m.test(text) && !/^apiVersion[ \t]*:/m.test(text);
var isKube = (text) => /^apiVersion[ \t]*:/m.test(text) && /^kind[ \t]*:/m.test(text);
var yamlFinding = (file, name2, text) => {
  if (/^(?:openapi|swagger|asyncapi)[ \t]*:/m.test(text)) return specFinding(file, text);
  if (isCompose(name2, text)) return composeFinding(file, text);
  if (/^values.*\.ya?ml$/i.test(name2)) return helmFinding(file, text);
  return isKube(text) ? kubeFinding(file, text) : NOTHING4;
};
var found = (file, name2, text) => {
  if (isEnvFile2(name2)) return envFinding(file, text);
  const kind = manifestKind(name2);
  return kind ? manifestFinding(file, kind, text) : yamlFinding(file, name2, text);
};
var attempted = (file, name2, text) => {
  try {
    return found(file, name2, text);
  } catch (error) {
    if (!(error instanceof Unreadable)) throw error;
    return { unread: [{ file, reason: error.message }], inputs: [] };
  }
};
var configFinding = (file, text) => {
  const name2 = file.slice(file.lastIndexOf("/") + 1);
  const capped2 = isReadWhole(manifestKind(name2)) ? { text, isLong: false } : capText(text);
  const finding = attempted(file, name2, capped2.text);
  if (!capped2.isLong) return finding;
  return { ...finding, unread: [{ file, reason: LONG_LINES }, ...finding.unread] };
};

// src/stack/io/includes.ts
import { lstatSync as lstatSync18 } from "node:fs";
import { join as join55, posix as posix3 } from "node:path";
var MAX_INCLUDES = 50;
var MAX_DEPTH3 = 5;
var nothing = (unread4 = []) => ({ deps: [], unread: unread4, inputs: [] });
var joined3 = (parts) => ({
  deps: parts.flatMap((part2) => part2.deps),
  unread: parts.flatMap((part2) => part2.unread),
  inputs: parts.flatMap((part2) => part2.inputs)
});
var isPlainFile = (root2, rel) => {
  const end = rel.split("/").reduce((at4, part2) => {
    if (at4 === null) return null;
    const next2 = join55(at4, part2);
    return readOrDefault(() => !lstatSync18(next2).isSymbolicLink(), false) ? next2 : null;
  }, root2);
  const isSmall = (file) => {
    const found2 = lstatSync18(file);
    return found2.isFile() && found2.size <= MAX_BYTES3;
  };
  return end !== null && readOrDefault(() => isSmall(end), false);
};
var isOutside = ({ path, rel }) => /^(?:\/|[A-Za-z]:)/.test(path) || rel === ".." || rel.startsWith("../");
var refusal2 = ({ root: root2, seen, depth }, target) => {
  const { rel, constraint } = target;
  if (isEnvFile2(posix3.basename(rel))) return "include points at an env file, not read";
  if (constraint) return "";
  if (isOutside(target)) return "an included file outside the project";
  if (depth > MAX_DEPTH3) return "includes nested more than 5 deep";
  if (seen.has(rel) || isDevRequirements(`requirements-${posix3.basename(rel)}`)) return "";
  return isPlainFile(root2, rel) ? null : "an included file that is missing, is a link, or is too large";
};
var followIncludes = (root2, first2, includes2) => {
  const seen = /* @__PURE__ */ new Set([first2]);
  const open2 = (rel, depth) => {
    seen.add(rel);
    const got = readFileText(join55(root2, ...rel.split("/")));
    if (!got.ok) return nothing([{ file: rel, reason: got.reason }]);
    const { text, isLong } = capText(got.text);
    const { value: value2, problems } = readRequirements(text);
    const own2 = {
      deps: value2.deps.map((dep) => ({ ...dep, file: rel })),
      unread: [
        ...isLong ? [{ file: rel, reason: LONG_LINES }] : [],
        ...unreadLines(rel, problems)
      ],
      inputs: [rel]
    };
    return joined3([own2, follow(rel, value2.includes, depth + 1)]);
  };
  const one = (from, include, depth) => {
    const rel = posix3.normalize(posix3.join(folderOf(from), include.path));
    const why = refusal2({ root: root2, seen, depth }, { ...include, rel });
    if (why === null) return open2(rel, depth);
    return nothing(why ? [{ file: from, reason: `line ${include.line}: ${why}` }] : []);
  };
  const follow = (from, list, depth) => {
    const taken = list.slice(0, MAX_INCLUDES);
    const reason2 = `more than ${MAX_INCLUDES} includes, the rest not followed`;
    const note2 = list.length > MAX_INCLUDES ? [{ file: from, reason: reason2 }] : [];
    return joined3([nothing(note2), ...taken.map((include) => one(from, include, depth))]);
  };
  return follow(first2, includes2, 1);
};

// src/stack/io/config-files.ts
var unread3 = (file, reason2) => [
  { kind: "config", finding: { unread: [{ file, reason: reason2 }], inputs: [] } }
];
var withIncluded = (root2, rel, finding) => {
  const { holding, includes: includes2 } = finding;
  if (holding?.kind !== "manifest" || !includes2) return finding;
  const followed2 = followIncludes(root2, rel, includes2);
  const deps = [...holding.manifest.deps, ...followed2.deps];
  return {
    unread: [...finding.unread, ...followed2.unread],
    inputs: [...finding.inputs, ...followed2.inputs],
    holding: { kind: "manifest", manifest: { ...holding.manifest, deps } }
  };
};
var sourceOf = ({ rel, abs, name: name2 }) => {
  const ecosystem = sourceEcosystem(name2);
  if (!ecosystem || isTestPath(rel)) return [];
  const source = { rel, abs, ecosystem, file: rel, folder: folderOf(rel) };
  return [{ kind: "source", source }];
};
var sortFile = (root2, file) => {
  const { rel, abs, name: name2 } = file;
  if (isDevRequirements(name2)) return [];
  if (isUnrecognised(name2)) return [{ kind: "unrecognised", file: rel }];
  if (!isConfig(name2)) return sourceOf(file);
  if (isJsonSpec(name2)) return unread3(rel, "JSON specs are not read, only YAML ones");
  const got = readFileText(abs);
  if (!got.ok) return unread3(rel, got.reason);
  return [{ kind: "config", finding: withIncluded(root2, rel, configFinding(rel, got.text)) }];
};

// src/stack/io/walk.ts
import { lstatSync as lstatSync19, readdirSync as readdirSync15 } from "node:fs";
import { join as join56 } from "node:path";
var RootUnreadable = class extends Error {
};
var entriesOf5 = (folder) => readdirSync15(folder, { withFileTypes: true }).sort(
  (a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0
);
var takeFile = (walked, file) => {
  const { rel, abs, name: name2 } = file;
  try {
    if (lstatSync19(abs).size <= MAX_BYTES3) walked.files.push(file);
    else if (isConfig(name2) && !isDevRequirements(name2)) walked.big.push(rel);
    else {
      const ecosystem = sourceEcosystem(name2);
      if (ecosystem && !isTestPath(rel)) walked.bigSources.push({ rel, ecosystem });
    }
  } catch (error) {
    if (!isRecord(error)) throw error;
  }
};
var takeFolder = (walked, { rel, abs, name: name2 }) => {
  if (!SKIPPED_FOLDERS.has(name2)) {
    try {
      visit(walked, { abs, rel }, entriesOf5(abs));
    } catch (error) {
      if (!isRecord(error)) throw error;
      walked.unreadable.push(rel);
    }
  } else if (name2 !== ".git" && name2 !== ".phaseproof") walked.skipped.add(name2);
};
var visit = (walked, { abs, rel }, entries2) => {
  for (const entry2 of entries2) {
    const { name: name2 } = entry2;
    const found2 = { rel: rel ? `${rel}/${name2}` : name2, abs: join56(abs, name2), name: name2 };
    if (entry2.isSymbolicLink()) walked.links.push(found2.rel);
    else if (entry2.isDirectory()) takeFolder(walked, found2);
    else if (entry2.isFile()) takeFile(walked, found2);
  }
};
var rootEntries = (root2) => {
  try {
    return entriesOf5(root2);
  } catch (error) {
    const code = isRecord(error) ? error["code"] : void 0;
    throw new RootUnreadable(typeof code === "string" ? code : "unreadable", { cause: error });
  }
};
var walk4 = (root2) => {
  const walked = {
    files: [],
    links: [],
    big: [],
    bigSources: [],
    unreadable: [],
    skipped: /* @__PURE__ */ new Set()
  };
  visit(walked, { abs: root2, rel: "" }, rootEntries(root2));
  return walked;
};

// src/stack/io/scan.ts
var oversized = ({ big, bigSources, unreadable: unreadable3 }) => [
  ...big.map((file) => ({ file, reason: "it is larger than 1 MB, so it was not read" })),
  ...bigSources.map(({ rel }) => ({
    file: rel,
    reason: "it is larger than 1 MB, so it was not checked for imports"
  })),
  ...unreadable3.map((file) => ({ file, reason: "the folder could not be opened" }))
];
var holdingsOf = (configs) => {
  const all = configs.flatMap(({ holding }) => holding ?? []);
  const of = (kind) => all.filter((each) => each.kind === kind);
  const workloads = of("workloads").map((each) => each.workloads);
  return {
    manifests: of("manifest").map((each) => each.manifest),
    composes: of("compose").map((each) => each.compose),
    kubes: workloads.filter((each) => each.type === "kubernetes"),
    helms: workloads.filter((each) => each.type === "helm"),
    specs: of("specs").flatMap((each) => each.specs),
    envs: of("env").map((each) => each.env)
  };
};
var sortedInto = (sorted2) => ({
  configs: sorted2.flatMap((each) => each.kind === "config" ? [each.finding] : []),
  sources: sorted2.flatMap((each) => each.kind === "source" ? [each.source] : []),
  unrecognised: sorted2.flatMap((each) => each.kind === "unrecognised" ? [each.file] : [])
});
var surveyStack = (root2) => {
  const walked = walk4(root2);
  const sorted2 = sortedInto(walked.files.flatMap((file) => sortFile(root2, file)));
  const { manifests, envs, ...held2 } = holdingsOf(sorted2.configs);
  const names2 = appNames(manifests);
  const wanted = { declaring: declaring(manifests), keys: envKeys(envs, names2) };
  const { sources, unrecognised } = sorted2;
  const code = readCode({ ...wanted, sources, bigSources: walked.bigSources });
  const joined4 = join54({ ...wanted, ...held2, appNames: names2, seen: code.seen });
  const unread4 = [
    ...oversized(walked),
    ...sorted2.configs.flatMap((config) => config.unread),
    ...code.unread
  ];
  const stack2 = {
    version: 1,
    note: MAP_NOTE,
    entries: joined4.entries,
    candidates: joined4.candidates,
    unused: joined4.unused,
    notChecked: joined4.notChecked,
    built: joined4.built,
    specs: joined4.specs,
    unread: tidy(unread4),
    links: walked.links,
    skipped: [...walked.skipped].sort(),
    unrecognised,
    inputs: [...new Set(sorted2.configs.flatMap((config) => config.inputs))].sort()
  };
  return { stack: stack2, filesRead: code.filesRead };
};
var scanStack = (root2) => surveyStack(root2).stack;

// src/stack/io/stale.ts
import { statSync as statSync9 } from "node:fs";
import { join as join57 } from "node:path";

// src/stack/stale.ts
var isInsidePath = (path) => typeof path === "string" && path !== "" && !path.startsWith("/") && !/^[A-Za-z]:/.test(path) && !path.split(/[\\/]/).includes("..");

// src/stack/io/stale.ts
var modifiedMs = (file) => {
  try {
    return statSync9(file).mtimeMs;
  } catch (error) {
    if (!isRecord(error)) throw error;
    return null;
  }
};
var inputsOf = (saved2) => {
  if (!isRecord(saved2)) return null;
  const inputs = saved2["inputs"];
  return Array.isArray(inputs) && inputs.every(isInsidePath) ? inputs : null;
};
var staleStack = (root2) => {
  const file = ppPath(root2, "stack.json");
  const writtenMs = modifiedMs(file);
  if (writtenMs === null) return { damaged: false, changed: [], deleted: [] };
  const inputs = inputsOf(readJson(file, null));
  if (!inputs) return { damaged: true, changed: [], deleted: [] };
  const times2 = inputs.map((rel) => ({ rel, timeMs: modifiedMs(join57(root2, rel)) }));
  return {
    damaged: false,
    changed: times2.flatMap(
      ({ rel, timeMs }) => timeMs !== null && timeMs > writtenMs ? [{ rel, timeMs }] : []
    ).sort((a, b) => b.timeMs - a.timeMs).map(({ rel }) => rel),
    deleted: times2.flatMap(({ rel, timeMs }) => timeMs === null ? [rel] : [])
  };
};

// src/proof/stored.ts
var storedFingerprint = (value2) => {
  const hashes = (side) => Object.fromEntries(
    entriesOf(side).map(([path, hash2]) => [path, typeof hash2 === "string" ? hash2 : ""])
  );
  return {
    tracked: hashes(field(value2, "tracked")),
    untracked: hashes(field(value2, "untracked"))
  };
};

// src/proof/io/cases.ts
import { join as join58 } from "node:path";
var kept = (run3, { scenario, file, hash: hash2 }) => {
  const text = readText(join58(run3.dir, scenario, file));
  if (text === null || sha256(text) !== hash2) return null;
  return readOrDefault(() => parseJson(text), null);
};
var areReadable = (runs, name2) => runs.every((run3) => attempt(() => captures(run3, name2)).ok);
var judged = ({ runs, noise, stored }, name2) => {
  try {
    return compareScenario(name2, runs, noise);
  } catch (error) {
    if (areReadable(runs, name2)) throw error;
    const before = stored.get(name2);
    return {
      name: name2,
      status: field(before, "status") ?? "failed",
      note: "The values the runs saw are no longer on disk as recorded, so they are not shown.",
      changed: [],
      screens: field(before, "screens")
    };
  }
};
var detailsOf2 = (run3, result) => new Map(
  result.steps.map((step7) => {
    const label = step7["label"];
    const file = `${label}.json`;
    return [label, kept(run3, { scenario: result.name, file, hash: step7["hash"] })];
  })
);
var readCase = (result, sources) => {
  const [, , after] = sources.runs;
  const name2 = textValue(result.name);
  const asRun = kept(after, { scenario: name2, file: "scenario.json", hash: result.def });
  const def = asRun || (sources.current.get(name2) ?? null);
  const compared3 = judged(sources, name2);
  return { result, def, isAsRun: Boolean(asRun), compared: compared3, details: detailsOf2(after, result) };
};

// src/proof/io/runs.ts
import { join as join59 } from "node:path";
var RUN_ID2 = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
var isRunRecord = (value2) => isRecord(value2) && Boolean(value2["seal"]) && Array.isArray(value2["scenarios"]) && value2["scenarios"].every(isScenario) && Boolean(value2["fingerprint"]) && Boolean(value2["sim"]);
var isFileName = (value2) => !/[\\/\0]|^\.\.?$/.test(String(value2));
var isScenario = (value2) => {
  const steps = field(value2, "steps");
  return isFileName(field(value2, "name")) && Array.isArray(steps) && steps.every((step7) => isFileName(field(step7, "label")));
};
var isRunId = (value2) => typeof value2 === "string" && RUN_ID2.test(value2);
var runOf = (root2, id) => {
  const record3 = readJson(join59(runsDir(root2), `${id}.json`), null);
  if (!isRunRecord(record3)) {
    throw new ReportRefusal(`the record of run ${id} is missing or damaged. Run phaseproof proof`);
  }
  return { record: record3, dir: join59(cacheDir(root2), id) };
};
var loadRuns = (root2, compared3) => {
  const ids = field(compared3, "runs");
  if (!Array.isArray(ids) || ids.length !== 3 || !ids.every(isRunId)) {
    throw new ReportRefusal("the record of the last run is damaged. Run phaseproof proof");
  }
  const [before = "", again = "", after = ""] = ids;
  return [runOf(root2, before), runOf(root2, again), runOf(root2, after)];
};

// src/proof/io/read.ts
var simNow = (root2) => {
  const manifest = attempt(() => loadManifest(root2));
  if (!manifest.ok) return { manifest: {}, current: /* @__PURE__ */ new Map() };
  const scenarios = attempt(() => loadScenarios(root2, manifest.value));
  const found2 = scenarios.ok ? scenarios.value : [];
  const current = new Map(found2.map(({ name: name2, scenario }) => [name2, scenario]));
  return { manifest: manifest.value, current };
};
var casesOf = (root2, record3, runs) => {
  const { manifest, current } = simNow(root2);
  const stored = new Map(
    listOf(field(record3, "results") ?? []).map((result) => [needed(result, "name"), result])
  );
  const sources = { runs, current, noise: manifest.noise ?? [], stored };
  const cases = runs[2].record.scenarios.map((result) => readCase(result, sources));
  return { manifest, cases };
};
var isOtherProof = (root2, phase, record3) => {
  const proof2 = judgeProof(root2, phase).record;
  return !proof2 || proof2.runs.join() !== listOf(field(record3, "runs")).join();
};
var hasCodeMoved = (root2, phase, ran2) => {
  const approval = readJson(approvalFile(root2, phase), null);
  const base2 = field(approval, "base") ?? field(approval, "head") ?? gitHead(root2);
  const now2 = fingerprintOf(root2, phase, { kind: "code", base: base2 });
  return ran2 !== null && now2 !== null && now2 !== ran2;
};
var notesOf2 = ({ root: root2, phase, record: record3, fresh }, runs) => {
  const after = runs[2].record;
  const notes = [];
  if (hasCodeMoved(root2, phase, after.fingerprint.after)) {
    notes.push("The code has changed since this run. It does not describe the code as it is now.");
  }
  if (simHash(simDigests(root2)) !== after.sim.after) {
    notes.push("The files under sim/ have changed since this run.");
  }
  if (!fresh && proofRequired(root2, phase) && isOtherProof(root2, phase, record3)) {
    notes.push("This page is not from the run the gate would accept as proof.");
  }
  return notes;
};
var checksRead = (root2, phase) => {
  const run3 = readJson(runFile(root2, phase), null);
  if (!Array.isArray(field(run3, "results"))) return { run: run3, note: null };
  const recorded2 = field(run3, "fingerprint");
  const base2 = field(run3, "base");
  const now2 = recorded2 && base2 ? codeFingerprint(root2, base2) : null;
  const drift = now2 ? driftSince(storedFingerprint(recorded2), now2) : null;
  const isStale = Boolean(drift && (drift.changed.length || drift.fresh.length));
  return { run: run3, note: isStale ? "These checks ran before the latest code changes." : null };
};
var stackRead = (root2) => {
  const written4 = field(readJson(ppPath(root2, "stack.json"), null), "entries");
  if (Array.isArray(written4)) return written4;
  const scanned2 = attempt(() => scanStack(root2));
  return scanned2.ok ? scanned2.value.entries : [];
};
var readReport = (request2) => {
  const { root: root2, phase, record: record3 } = request2;
  const runs = loadRuns(root2, record3);
  const { manifest, cases } = casesOf(root2, record3, runs);
  return {
    phase,
    record: record3,
    runs,
    cases,
    manifest,
    notes: notesOf2(request2, runs),
    scope: scopeText(root2, phase),
    folder: phaseDir(root2, phase),
    checks: checksRead(root2, phase),
    stack: stackRead(root2)
  };
};

// src/proof/io/model.ts
var manifestOf2 = (root2) => {
  const found2 = attempt(() => loadManifest(root2));
  if (found2.ok) return found2.value;
  if (!(found2.error instanceof ManifestError)) throw found2.error;
  throw new ReportRefusal(
    `${found2.error.message}. No page is written, because the "redact" list cannot be trusted`,
    { cause: found2.error }
  );
};
var redactedModel = (request2) => {
  const { root: root2 } = request2;
  const manifest = manifestOf2(root2);
  const scenarios = readOrDefault(() => loadScenarios(root2, manifest), []);
  const read3 = readReport(request2);
  const plain3 = chooseModel(read3, AS_IS).model;
  const found2 = collectSecrets(root2, { manifest, scenarios: [scenarios, plain3] });
  const redactor = makeRedactor(found2.secrets, Object.keys(manifest.services ?? {}));
  const { assets, model } = chooseModel(read3, hideWith(redactor));
  const notes = redactionNotes(found2, { maxEnvFiles: MAX_ENV_FILES, hide: redactor.text });
  return {
    assets,
    model: { ...model, notes: [...model.notes, ...notes] },
    skipped: notes.length,
    replaced: redactor.count
  };
};

// src/proof/io/write.ts
var SINGLE_LIMIT = 25 * 1024 * 1024;
var remove3 = (path) => rmSync15(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
var proofDir = (root2) => ppPath(root2, "proof");
var reportDir = (root2, phase) => join60(proofDir(root2), `phase-${phase}`);
var zipFile = (root2, phase) => join60(proofDir(root2), `proof-phase-${phase}.zip`);
var singleFile = (root2, phase) => join60(proofDir(root2), `proof-phase-${phase}.html`);
var templateText = (name2) => toLf(readFileSync19(pluginFile("templates", "proof", name2), "utf8"));
var reportId = (record3) => sha256(JSON.stringify([field(record3, "runs"), field(record3, "phase")])).slice(0, 16);
var ownFolder = (root2) => {
  const dir = proofDir(root2);
  mkdirSync17(dir, { recursive: true });
  if (!lstatSync20(dir).isDirectory()) {
    throw new ReportRefusal(
      ".phaseproof/proof is a link or not a folder. Remove it, then run this again"
    );
  }
  return dir;
};
var copyAsset = (asset, dir) => {
  const name2 = `assets/${asset.sha256.slice(0, 32)}.${asset.ext}`;
  const to = join60(dir, ...name2.split("/"));
  const copied2 = attempt(
    () => lstatSync20(asset.from).isFile() && copyHashed(asset.from, to).sha256 === asset.sha256
  );
  if (copied2.ok && copied2.value) return name2;
  rmSync15(to, { force: true });
  return null;
};
var copyAssets = (assets, dir) => {
  mkdirSync17(join60(dir, "assets"), { recursive: true });
  return assets.map((asset) => copyAsset(asset, dir));
};
var RETRY = ["EPERM", "EACCES", "EBUSY"];
var wait3 = (ms) => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
};
var renameRetry = (from, to, { rename = renameSync2, most = 6 } = {}) => {
  for (const tried3 of Array.from({ length: Math.max(most, 1) }, (_, i) => i + 1)) {
    const done = attempt(() => rename(from, to));
    if (done.ok) return;
    if (!RETRY.includes(field(done.error, "code")) || tried3 >= most) throw done.error;
    wait3(50 * tried3);
  }
};
var putInPlace = ({ root: root2, phase, staging }, rename) => {
  const dir = reportDir(root2, phase);
  remove3(dir);
  rmSync15(zipFile(root2, phase), { force: true });
  rmSync15(singleFile(root2, phase), { force: true });
  renameRetry(staging, dir, { rename });
  return dir;
};
var writeReport = (request2, { fresh = false, rename } = {}) => {
  const { root: root2, phase, record: record3 } = request2;
  const built2 = redactedModel({ ...request2, fresh });
  const { model, skipped, replaced: replaced2, assets } = built2;
  const staging = mkdtempSync4(join60(ownFolder(root2), ".building-"));
  try {
    const files = copyAssets(assets, staging);
    const look2 = { css: templateText("report.css"), js: templateText("report.js") };
    const page = { ...look2, reportId: reportId(record3), model, skipped, replaced: replaced2 };
    const src = (n) => files[n] ?? null;
    writeFileSync11(join60(staging, "index.html"), render(model, { ...page, src }));
    const dir = putInPlace({ root: root2, phase, staging }, rename);
    const kept2 = [...new Set(files.filter((file) => file !== null))].sort();
    return { dir, files: ["index.html", ...kept2], built: built2, page, assetFiles: files };
  } finally {
    remove3(staging);
  }
};
var dataOf = ({ dir, assetFiles }, n) => {
  const file = assetFiles[n];
  if (!file) return null;
  const kind = file.endsWith(".webm") ? "video/webm" : "image/png";
  return `data:${kind};base64,${readFileSync19(join60(dir, file)).toString("base64")}`;
};
var writeSingle = (root2, report5, { limit = SINGLE_LIMIT } = {}) => {
  const { dir, page, files } = report5;
  const total = files.slice(1).reduce((sum, file2) => sum + statSync10(join60(dir, file2)).size, 0);
  if (total > limit) {
    throw new ReportRefusal(
      `the pictures and videos are ${Math.ceil(total / 1024 / 1024)} MB, over the ${Math.round(limit / 1024 / 1024)} MB a single file holds. Use --zip instead`
    );
  }
  const file = singleFile(root2, page.model.phase);
  writeFileSync11(file, render(page.model, { ...page, src: (n) => dataOf(report5, n) }));
  return file;
};
var writeZip = (root2, report5) => {
  const { phase } = report5.page.model;
  const file = zipFile(root2, phase);
  const entries2 = report5.files.map((name2) => ({
    name: `proof-phase-${phase}/${name2}`,
    data: readFileSync19(join60(report5.dir, name2))
  }));
  writeFileSync11(file, zip(entries2));
  return file;
};

// src/proof/io/command.ts
var build = (root2, phase, fresh) => {
  const record3 = readJson(lastCompareFile(root2, phase), null);
  if (!record3) {
    throw new ReportRefusal(
      `no run is recorded for phase ${phase} yet, so there is nothing to build from. Run phaseproof proof without --no-run`
    );
  }
  try {
    return writeReport({ root: root2, phase, record: record3 }, { fresh });
  } catch (error) {
    if (error instanceof ReportRefusal) throw error;
    const unwritten = fresh ? ". No proof record was written" : "";
    throw new ReportRefusal(
      `the report could not be written: ${field(error, "message")}${unwritten}`,
      { cause: error }
    );
  }
};
var freshRuns = async ({ env, phase, approval, out }, before) => {
  const { root: root2 } = env;
  dropProof(root2, phase);
  const compared3 = await compare(env, before, out);
  const now2 = readJson(approvalFile(root2, phase), null);
  if (!now2 || approvalId(now2) !== approvalId(approval)) {
    throw new ReportRefusal(
      "the phase was approved again while this ran, so no proof record was written. Run phaseproof proof again"
    );
  }
  return compared3;
};
var sayVerdict = ({ page: { model, skipped } }, out) => {
  const passed2 = model.cases.filter((found2) => found2.status === "passed").length;
  const notRun2 = model.notRun ?? [];
  const total = model.cases.length + notRun2.length;
  const sealed = model.sealed ? "" : ", NOT SEALED";
  out(`--- report
verdict: ${model.verdict}${sealed}. ${passed2} of ${total} cases passed.`);
  for (const found2 of model.cases.filter((one) => one.status !== "passed")) {
    out(`  ${found2.name}: ${found2.reason}`);
  }
  if (notRun2.length) out(`did not run: ${notRun2.join(", ")}`);
  for (const note2 of model.notes) out(`note: ${note2}`);
  if (skipped)
    out("warning: some values could not be hidden or were not used. The notes above say which");
};
var sayFiles = (root2, report5, { args, out }) => {
  out(`report: ${join61(report5.dir, "index.html")}`);
  out(LIMIT);
  if (args.zip) out(`zip: ${writeZip(root2, report5)}`);
  if (args.single) out(`single file: ${writeSingle(root2, report5)}`);
  if (args.out !== null) {
    out(`copy: ${join61(writeOut(root2, report5, { wanted: args.out }), "index.html")}`);
  }
};
var proofCommand = async (env, argv, out) => {
  const { root: root2 } = env;
  const args = parseProofArgs(argv);
  const phase = `${currentPhase(root2)}`;
  const approval = readJson(approvalFile(root2, phase), null);
  if (!approval) {
    throw new ReportRefusal(
      `phase ${phase} is not approved. A proof compares with the approval's base commit, so the owner approves first`
    );
  }
  if (args.out !== null) checkOut(root2, { wanted: args.out }, ["index.html"]);
  ensureLine(ppPath(root2, ".gitignore"), "proof/");
  const asked2 = { env, phase, approval, out };
  const compared3 = args.run ? await freshRuns(asked2, args.before) : null;
  const report5 = build(root2, phase, args.run);
  if (compared3) writeProof(root2, approval, compared3);
  sayVerdict(report5, out);
  sayFiles(root2, report5, { args, out });
  const { verdict, sealed } = report5.page.model;
  return { passed: verdict === "PASSED" && sealed || !args.run };
};

// src/closing/signed.ts
var signedOutside = (approval) => {
  const outside3 = field(approval, "outside") ?? [];
  if (Array.isArray(outside3) && outside3.every(isRecord)) return outside3;
  return refuse(
    "the approval of this phase is damaged: its list of outside reviewers cannot be read. The owner approves the phase again"
  );
};
var signedCodeReviewers = (approval) => signedOutside(approval).filter((entry2) => entry2["role"] === "code-reviewer").map(({ provider, model, required, settings }) => ({ provider, model, required, settings }));

// src/closing/io/reviewed.ts
var docsReviewed = ({ root: root2, phase, approval }) => {
  if (field(approval, "size") === "quick") return readText(reviewFile(root2, phase, "docs"));
  const review2 = { phase, kind: "docs" };
  const text = passedReview(root2, review2);
  firstSeen(root2, review2, { text, approval });
  return text;
};
var reviewsOnFile = (gated) => {
  const { root: root2, phase, approval } = gated;
  rolesInOrder(root2);
  const unsigned = unsignedStart(root2, phase, approval);
  if (unsigned) refuse(`${unsigned}. The owner approves again, then the review is made again`);
  const docs = docsReviewed(gated);
  const review2 = { phase, kind: "code" };
  const code = passedReview(root2, review2);
  const first2 = firstSeen(root2, review2, { text: code, approval });
  return { docs, code, first: first2 };
};
var proofNow = ({ root: root2, phase }) => {
  const proven = proofRequired(root2, phase) ? judgeProof(root2, phase) : null;
  if (proven && proven.state !== "passed") refuse(String(proven.why));
  return proven;
};
var compared2 = ({ root: root2, phase, approval }, reviewText) => {
  const drift = reviewDrift(root2, phase, { approval, reviewText });
  if (drift.unknown) refuse(`code could not be compared with the code review: ${drift.unknown}`);
  return drift;
};
var notCompared3 = (root2, phase) => {
  const provider = firstReviewer2(root2, "code")?.provider ?? "<provider>";
  return refuse(
    `code review for phase ${phase}: the record of what the fetched review saw is missing or damaged, so the code cannot be compared with it. The owner allows the provider again (phaseproof allow ${provider}), and then the review is run again: phaseproof review code`
  );
};
var stillStands = (gated, first2, drift) => {
  if (!first2?.ok) return;
  if (first2.stale && !drift.changed.length && !drift.fresh.length) refuse(first2.stale);
  if (first2.via === "fetched" && drift.skipped) notCompared3(gated.root, gated.phase);
};
var codeAsReviewed = (gated, { code, first: first2 }) => {
  const drift = compared2(gated, code);
  stillStands(gated, first2, drift);
  if (drift.changed.length) {
    refuse(
      `code changed after the code review was saved: ${listed(drift.changed)}. Review the current code again. If a check, formatter or build wrote these files, commit or gitignore that output before the review`
    );
  }
  return drift;
};
var judgedOutside = (gated, reviewers) => {
  const { root: root2, phase, approval } = gated;
  const base2 = baseOf(approval);
  const fingerprint = fingerprintOf(root2, phase, { kind: "code", base: base2 });
  return judgeOutside(root2, { phase, kind: "code", fingerprint }, reviewers);
};
var outsideAgreed = (gated) => {
  const signed = signedCodeReviewers(gated.approval);
  if (!signed.length) return { signed, warnings: [] };
  const { failures, warnings: warnings2 } = judgedOutside(gated, signed);
  if (failures.length) refuse(failures.join("\n"));
  return { signed, warnings: warnings2 };
};
var WROTE = "A check changed the code while the gate ran: git has to ignore what it writes (and stop tracking it if it is tracked), or the check has to stop writing it";
var judgedAgain = (gated, { code, signed }) => {
  const after = judgeProof(gated.root, gated.phase);
  if (after.state !== "passed") refuse(`${String(after.why)}. ${WROTE}`);
  const later = compared2(gated, code);
  if (later.changed.length) {
    refuse(
      `code changed after the code review was saved: ${listed(later.changed)}. ${WROTE}, then review again`
    );
  }
  if (!signed.length) return;
  const { failures } = judgedOutside(gated, signed);
  if (failures.length) refuse(`${failures.join("\n")}
${WROTE}, then review again`);
};

// src/closing/io/warnings.ts
import { existsSync as existsSync22 } from "node:fs";
import { join as join62 } from "node:path";
var testWarnings = ({ root: root2, phase, approval }) => {
  try {
    const base2 = baseOf(approval);
    if (base2 === null) {
      return [noBaseForTests(gitHead(root2) !== null || existsSync22(join62(root2, ".git")))];
    }
    return testLines(testTampering(root2, base2, removalAllowance(root2, phase)), phase);
  } catch (error) {
    return [testsFailed(error)];
  }
};
var factsJudged = ({ root: root2, approval }, review2) => readOrDefault(() => {
  const fingerprint = codeFingerprint(root2, baseOf(approval));
  if (!fingerprint) return null;
  const paths2 = [...Object.keys(fingerprint.tracked), ...Object.keys(fingerprint.untracked)];
  return judgeFacts(root2, paths2, review2);
}, null);
var factsChecked = ({ root: root2, phase }, judged3) => readOrDefault(() => confirmFacts(root2, phase, judged3?.holds ?? []), 0);
var warningsFor = (gated, seen) => {
  const { root: root2, phase, approval } = gated;
  const tests = testWarnings(gated);
  const over = overBudget(scopeBudget(root2, phase), measure(root2, baseOf(approval)));
  return { warnings: gateWarnings({ phase, ...seen, over, tests }), tests };
};

// src/closing/io/gate.ts
var unchanged = (root2, phase) => {
  if (scopeChanged(root2, phase)) {
    const locked = changedLocked(root2, phase);
    const sim2 = changedSim(root2, phase);
    refuse(staleScope2(phase, { locked, sim: sim2 }));
  }
  if (configChanged(root2, phase)) {
    refuse(
      `the ${configWhat(root2)} in .phaseproof/config.json changed since phase ${phase} was approved. The owner approves again`
    );
  }
};
var openToGate = (root2, phase, tools) => {
  hostsInPlace(root2, tools.hostProblems);
  if (!existsSync23(approvalFile(root2, phase))) refuse(`phase ${phase} was never approved`);
  if (!loadApproval(root2, phase)) refuse(damagedApproval(phase));
  oneFolder(root2, phase);
  if (existsSync23(blockFile(root2, phase))) {
    refuse(`phase ${phase} is blocked. The owner has to approve it again first`);
  }
  unchanged(root2, phase);
  const approval = readJson(approvalFile(root2, phase), {}) ?? {};
  hostsInPlace(root2, tools.hostProblems, field(approval, "hosts"));
  return { root: root2, phase, approval };
};
var rulingsHeld = (code, judged3) => {
  const broken2 = brokenRulings(code);
  if (broken2.length) refuse(brokenFact(broken2, judged3));
};
var judgeAll = (gated) => {
  const reviews = reviewsOnFile(gated);
  const proven = proofNow(gated);
  const drift = codeAsReviewed(gated, reviews);
  const outside3 = outsideAgreed(gated);
  const judged3 = factsJudged(gated, reviews.code);
  rulingsHeld(reviews.code, judged3);
  const dependents = dependentsJudged(gated, reviews);
  if (dependents.broken.length) refuse(brokenDependent(dependents.broken));
  const changed3 = proven?.record?.changed ?? [];
  const found2 = { changed: changed3, drift, outside: outside3.warnings, judged: judged3 };
  const seen = { ...found2, dependents: dependents.warnings };
  return { ...reviews, proven, signed: outside3.signed, judged: judged3, ...warningsFor(gated, seen) };
};
var checked = (root2, phase, { out, warnings: warnings2 }) => {
  const results = checkResults(root2, phase);
  out(describe(results));
  if (warnings2.length) {
    out(
      `check before trusting this gate (warnings, the gate does not block on them):
  ${warnings2.join("\n  ")}`
    );
  }
  if (!allPassed(results)) refuse("checks failing, gate stays open");
  return results;
};
var record2 = ({ root: root2, phase }, { docs, code, warnings: warnings2, tests, results }) => writeJson(gateFile(root2, phase), {
  phase,
  passedAt: (/* @__PURE__ */ new Date()).toISOString(),
  head: gitHead(root2),
  checks: results.map(({ cmd, code: exit, ms }) => ({ cmd, code: exit, ms })),
  reviews: { docs: docs ? sha256(docs) : null, code: sha256(code) },
  warnings: warnings2,
  testWarnings: tests
});
var gatePhase = ({ root: root2, current }, args, tools) => {
  const phase = padPhase(args[0] ?? current);
  const gated = openToGate(root2, phase, tools);
  const judged3 = judgeAll(gated);
  const results = checked(root2, phase, { out: tools.out, warnings: judged3.warnings });
  if (judged3.proven) judgedAgain(gated, judged3);
  record2(gated, { ...judged3, results });
  const count3 = factsChecked(gated, judged3.judged);
  if (count3) tools.out(`${count3} bound fact${count3 === 1 ? "" : "s"} checked at this gate`);
  tools.out(`phase ${phase} gate: PASS`);
};

// src/cli/outcome.ts
var DONE = { code: 0 };
var printed = (out) => ({ out, code: 0 });
var message2 = (reason2) => `phaseproof: ${reason2}`;
var printedAndRefused = (out, reason2) => ({
  out,
  err: message2(reason2),
  code: 1
});

// src/cli/io/context.ts
var requireActive = (root2) => {
  if (!isActive(root2)) refuse("this project is not tracked yet. Run: phaseproof init");
  const phase = currentPhase(root2);
  if (!phase) {
    refuse(
      ".phaseproof/state.json cannot be read or has no valid phase number. Run: phaseproof doctor"
    );
  }
  const state = loadState(root2);
  return { ...isRecord(state) ? state : {}, phase };
};

// src/cli/io/refusals.ts
var toRefusal = (error) => {
  if (error instanceof Refusal) return error;
  return new Refusal(error instanceof Error ? error.message : "", { cause: error });
};
var asRefusal = (run3) => {
  try {
    return run3();
  } catch (error) {
    throw toRefusal(error);
  }
};

// src/cli/io/commands/allow.ts
var USAGE5 = "usage: phaseproof allow <provider> | phaseproof allow --remove <provider>";
var wantedFrom = (args) => {
  const [first2, second, ...extra] = args;
  const isRemoval = first2 === "--remove";
  const name2 = isRemoval ? second : first2;
  if (extra.length || !name2 || !isRemoval && name2.startsWith("--")) refuse(USAGE5);
  return { name: name2, isRemoval };
};
var change = (root2, { name: name2, isRemoval }) => {
  assertWritable(root2);
  const release = takeLock(root2);
  try {
    return isRemoval ? removeProvider(root2, name2) : allowProvider(root2, name2).join("\n");
  } finally {
    release();
  }
};
var allow = (root2, args, { say: say2 }) => {
  const { phase } = requireActive(root2);
  const wanted = wantedFrom(args);
  padPhase(phase);
  say2(asRefusal(() => change(root2, wanted)));
  addUnionMerge(root2);
  return DONE;
};

// src/install/finding.ts
var ok3 = (text) => ({ level: "ok", text });
var warn3 = (text) => ({ level: "warn", text });
var fail2 = (text) => ({ level: "FAIL", text });

// src/install/io/doctor-phase.ts
import { existsSync as existsSync24 } from "node:fs";

// src/install/io/git.ts
import { spawnSync as spawnSync11 } from "node:child_process";
var git4 = (root2, args) => spawnSync11("git", ["--no-optional-locks", ...args], {
  cwd: root2,
  encoding: "utf8",
  timeout: 2e4,
  maxBuffer: 256 * 1024 * 1024
});
var hasGit = (root2) => git4(root2, ["--version"]).status === 0;
var insideWorkTree = (root2) => hasGit(root2) && git4(root2, ["rev-parse", "--is-inside-work-tree"]).stdout?.trim() === "true";

// src/install/io/doctor-phase.ts
var gateCommandsCheck = ({ root: root2, phase }) => {
  const { checks } = loadConfig(root2);
  const runs = gateRuns(root2, phase);
  if (!checks.length && !runs.length) {
    return [
      fail2(
        'no checks configured and no **Gate runs:** in the scope, so the gate cannot pass. Add your test commands to "checks" in .phaseproof/config.json'
      )
    ];
  }
  const count3 = checks.length + runs.length;
  return [ok3(`gate runs ${count3} command${count3 === 1 ? "" : "s"}`)];
};
var lineProblems = (scope, phase) => [SCOPE_LINES.goal, SCOPE_LINES.doneWhen].flatMap((name2) => {
  const value2 = scopeField(scope, name2);
  if (value2 === null) return [warn3(`scope.md of phase ${phase} has no **${name2}:** line`)];
  if (value2 || scopeList(scope, name2).length) return [];
  return [warn3(`**${name2}:** in scope.md of phase ${phase} is empty`)];
});
var phaseFolderCheck = ({ root: root2, phase }) => {
  const folders2 = phaseDirs(root2, phase);
  if (folders2.length > 1) return [fail2(`phase ${phase} has ${folders2.length} folders. Keep one`)];
  if (!folders2.length) {
    return [
      warn3(`phase ${phase} has no folder yet. Plan it with /phaseproof:phase ${phase} <name>`)
    ];
  }
  const [folder = ""] = folders2;
  const long = longDocument(folder);
  if (long !== null) return [fail2(`${long} of phase ${phase} is over 10 MB. Cut it down`)];
  const scope = scopeText(root2, phase);
  return scope ? lineProblems(scope, phase) : [warn3(`phase ${phase} has no scope.md yet`)];
};
var goneBase = ({ root: root2, phase, inGit }) => {
  const approval = readJson(approvalFile(root2, phase), {}) ?? {};
  const base2 = field(approval, "base") ?? field(approval, "head");
  const isGone = inGit && typeof base2 === "string" && git4(root2, ["cat-file", "-e", `${base2}^{commit}`]).status !== 0;
  if (!isGone) return [];
  return [
    warn3(
      `the approval's base commit ${base2.slice(0, 12)} is gone (rebase or gc). /phaseproof:approve ${phase} --new-base records a new one`
    )
  ];
};
var stale2 = (tracked) => {
  const { root: root2, phase } = tracked;
  const scope = scopeChanged(root2, phase) ? [
    warn3(
      `phase ${phase} changed since approval, so code is closed until the owner approves again`
    )
  ] : [];
  const config = configChanged(root2, phase) ? [
    warn3(
      `the ${configWhat(root2)} changed since phase ${phase} was approved, so code is closed until the owner approves again`
    )
  ] : [];
  return [...scope, ...config, ...goneBase(tracked)];
};
var approvalCheck = (tracked) => {
  const { root: root2, phase } = tracked;
  const approved = existsSync24(approvalFile(root2, phase));
  const locks = lockIssues(root2, phase).map(approved ? warn3 : fail2);
  if (approved && !loadApproval(root2, phase)) {
    const file = `.phaseproof/approvals/phase-${phase}.json`;
    return [
      ...locks,
      fail2(
        `${file} cannot be read, so code is closed until the owner puts it back, or approves again and has only later changes compared`
      )
    ];
  }
  return approved ? [...locks, ...stale2(tracked)] : locks;
};

// src/install/io/doctor-repo.ts
import { existsSync as existsSync25, readdirSync as readdirSync16, statSync as statSync11 } from "node:fs";
import { join as join63 } from "node:path";
var MANY_UNTRACKED = 500;
var named2 = (files) => `${files[0]}${files.length > 1 ? ` and ${files.length - 1} more` : ""}`;
var stackCheck = ({ root: root2 }) => {
  const stale3 = staleStack(root2);
  const again = hostsOther(root2) ? "phaseproof stack" : "/phaseproof:stack";
  const damaged = `.phaseproof/stack.json is damaged (it is not valid JSON, or its list of input files is not a list of project paths). Run ${again} to write it again`;
  const gone = `${named2(stale3.deleted)} was deleted since .phaseproof/stack.json was made, so the stack map may be out of date. Run ${again} to refresh it`;
  const older = `.phaseproof/stack.json is older than ${named2(stale3.changed)}, so the stack map may be out of date. Run ${again} to refresh it`;
  return [
    ...stale3.damaged ? [warn3(damaged)] : [],
    ...stale3.deleted.length ? [warn3(gone)] : [],
    ...stale3.changed.length ? [warn3(older)] : []
  ];
};
var blockCheck = ({ root: root2, phase }) => existsSync25(blockFile(root2, phase)) ? [warn3(`phase ${phase} is blocked after two failed code reviews and waits on the owner`)] : [];
var untrackedCheck = ({ root: root2, inGit }) => {
  if (!inGit) return [];
  const probe2 = ".phaseproof/approvals/phase-00.json";
  const ignored = git4(root2, ["check-ignore", "-q", "--no-index", probe2]).status === 0;
  const others = git4(root2, ["ls-files", "--others", "--exclude-standard", "-z", "--", "."]);
  const count3 = others.status === 0 ? others.stdout.split("\0").filter(Boolean).length : 0;
  const hidden = ".phaseproof/ is gitignored. Commit it: approvals and gates are the audit trail";
  const many = `${count3} untracked files are not gitignored. Ignore build and test output; it slows the review record and shows up as gate warnings`;
  return [...ignored ? [warn3(hidden)] : [], ...count3 > MANY_UNTRACKED ? [warn3(many)] : []];
};
var phasesFolderCheck = ({ root: root2 }) => {
  const folder = join63(root2, "phases");
  const hasPhases = readOrDefault(
    () => statSync11(folder).isDirectory() && readdirSync16(folder).length > 0,
    false
  );
  return hasPhases ? [] : [warn3("no phases/ folder yet. /phaseproof:kickoff writes it")];
};

// src/install/io/doctor-setup.ts
import { existsSync as existsSync26 } from "node:fs";
import { join as join64 } from "node:path";
var nodeCheck = ({ node }) => {
  const major = Number(`${node}`.split(".")[0]);
  if (major >= 20) return [ok3(`Node ${node}`)];
  return [fail2(`Node ${node} is too old. phaseproof needs Node 20 or later on PATH`)];
};
var pluginCheck = ({ pluginRoot }) => existsSync26(join64(pluginRoot, "hooks", "hooks.json")) ? [ok3("plugin hooks file found")] : [fail2(`no hooks/hooks.json under ${pluginRoot}. Reinstall the plugin`)];
var isForced = (env) => {
  const forced = env["CLAUDE_CODE_SUBAGENT_MODEL_FORCE"];
  return Boolean(forced) && forced !== "0" && forced?.toLowerCase() !== "false";
};
var agentEnvCheck = ({ env }) => {
  const model = env["CLAUDE_CODE_SUBAGENT_MODEL"];
  const effort = env["CLAUDE_CODE_SUBAGENT_EFFORT"];
  const forced = `CLAUDE_CODE_SUBAGENT_MODEL_FORCE is set, so Claude Code ignores the reviewers' model: opus and runs them on ${model || "the session model"}. Unset it to keep reviews on a stronger model than the builder`;
  const overridden = `CLAUDE_CODE_SUBAGENT_MODEL is set to ${model}, which can override the model of every agent, including the roles in .phaseproof/config.json. Unset it to run the reviewers on the model you chose`;
  const slowed = `CLAUDE_CODE_SUBAGENT_EFFORT is set to ${effort}, which can override the effort of every agent, including the roles in .phaseproof/config.json. Unset it to run the reviewers at the effort you chose`;
  return [
    ...isForced(env) ? [warn3(forced)] : [],
    ...model && !isForced(env) ? [warn3(overridden)] : [],
    ...effort ? [warn3(slowed)] : []
  ];
};
var repositoryCheck = ({ root: root2, inGit }) => {
  if (!hasGit(root2)) {
    return [
      warn3("git was not found. The shell guard, test guard, review record and budget need it")
    ];
  }
  if (!inGit) {
    return [
      warn3(
        "this folder is not a git repository. The shell guard, test guard, review record and budget need one"
      )
    ];
  }
  if (git4(root2, ["rev-parse", "-q", "--verify", "HEAD"]).status !== 0) {
    return [
      warn3(
        "the repository has no commits yet. Commit once so approvals have a base to compare against"
      )
    ];
  }
  return [ok3("git repository with history")];
};

// src/install/io/doctor-config.ts
var parses = (file) => {
  const read3 = attempt(() => loadSettings(file));
  return read3.ok || field(read3.error, "code") === "ENOENT";
};
var isStrings = (value2) => Array.isArray(value2) && value2.every((item) => typeof item === "string");
var configCheck = ({ root: root2 }) => {
  const file = ppPath(root2, "config.json");
  const broken2 = parses(file) ? [] : [
    fail2(
      ".phaseproof/config.json cannot be read as JSON (a trailing comma, nested too deep, too long, or not a file), so its checks and doc paths are ignored"
    )
  ];
  const raw = readSettings(file, {}) ?? {};
  const oddList = (key, rest2) => {
    const value2 = field(raw, key);
    if (value2 === void 0 || isStrings(value2)) return [];
    return [warn3(`"${key}" in .phaseproof/config.json is not a list of ${rest2}`)];
  };
  return [
    ...broken2,
    ...oddList("checks", "commands, so it is ignored"),
    ...oddList("docPaths", "paths, so the defaults are used")
  ];
};
var rolesCheck = ({ root: root2 }) => {
  const roles2 = loadRoles(root2);
  const problems = roles2.problems.map(
    (problem3) => warn3(
      `${problem3.key} ${problem3.message} in .phaseproof/config.json; approve refuses it until it is fixed`
    )
  );
  const weak = roles2.present ? weakReviewerNote(roles2.table) : null;
  const found2 = [...problems, ...weak ? [warn3(weak)] : []];
  if (!roles2.present || roles2.problems.length) return found2;
  const changed3 = differsFromDefaults(roles2.table);
  const named5 = changed3.length ? `: ${changed3.map(describeRole).join(", ")}` : ", all at their defaults";
  return [
    ...found2,
    ok3(
      `roles in config.json${named5}. If an agent fails with "model not available" on your plan, run phaseproof roles preset lean`
    )
  ];
};

// src/install/io/doctor.ts
var SETUP_CHECKS = [
  nodeCheck,
  pluginCheck,
  agentEnvCheck,
  repositoryCheck
];
var PHASE_CHECKS = [
  configCheck,
  rolesCheck,
  gateCommandsCheck,
  phaseFolderCheck,
  approvalCheck,
  stackCheck,
  blockCheck,
  untrackedCheck,
  phasesFolderCheck
];
var phaseFindings = (setup) => {
  if (!isActive(setup.root)) return [warn3("this project is not tracked. Run /phaseproof:kickoff")];
  const phase = field(loadState(setup.root), "phase");
  if (typeof phase !== "string" || !/^\d{1,3}$/.test(phase)) {
    return [
      fail2(
        ".phaseproof/state.json has no valid phase number (open it with the Read tool; a shell command that names it is refused)"
      )
    ];
  }
  const tracked = { ...setup, phase };
  return [
    ok3(`tracking phase ${phase} in ${setup.root}`),
    ...PHASE_CHECKS.flatMap((c) => c(tracked))
  ];
};
var doctor = (root2, options = {}) => {
  const { node = process.versions.node, env = process.env } = options;
  const { pluginRoot = process.env["CLAUDE_PLUGIN_ROOT"] || PLUGIN_ROOT } = options;
  const setup = { root: root2, node, env, pluginRoot, inGit: insideWorkTree(root2) };
  return [...SETUP_CHECKS.flatMap((check2) => check2(setup)), ...phaseFindings(setup)];
};

// src/install/io/host-problems.ts
import { join as join65 } from "node:path";

// src/install/merge.ts
var pathTo = (at4) => {
  if (Array.isArray(at4)) return at4.map((key) => `${key}`);
  needed(at4, "reduce");
  throw new TypeError("at.reduce is not a function");
};
var getIn = (value2, at4) => at4.reduce((held2, key) => isRecord(held2) ? held2[key] : void 0, value2);
var hooksAt = (config, at4) => getIn(config, pathTo(at4));
var recordIn = (held2, key) => {
  const inner = held2[key];
  return isRecord(inner) ? inner : {};
};
var setIn = (held2, at4, value2) => {
  const deepest = at4.reduce(
    (up2, key) => ({ held: up2 ? recordIn(up2.held, up2.key) : held2, key, up: up2 }),
    void 0
  );
  const built2 = at4.reduceRight(
    ({ value: inner, step: step7 }) => ({
      value: step7 ? { ...step7.held, [step7.key]: inner } : inner,
      step: step7?.up
    }),
    { value: value2, step: deepest }
  );
  return built2.value;
};
var isSame2 = (one, other2) => canonicalJson(one) === canonicalJson(other2);
var hasGroup = (list, group3) => Array.isArray(list) && list.some((held2) => isSame2(held2, group3));
var refusal3 = (file, at4) => {
  const where3 = at4.join(".") || "the top";
  const shape = at4.join(".") === "hooks" ? '{"hooks": {...}}' : `this tool reads (an object at ${where3})`;
  return new Error(
    `${file} does not have the shape ${shape}, so nothing was written. Fix or move it, then run install again`
  );
};
var readConfig = (before, file) => {
  const parsed2 = attempt(() => parseJson(before));
  if (parsed2.ok) return parsed2.value;
  throw new Error(
    `${file} is not valid JSON, so nothing was written. Fix or move it, then run install again`,
    { cause: parsed2.error }
  );
};
var checkedConfig = (before, file, at4) => {
  if (before === null) return {};
  const config = readConfig(before, file);
  const here = getIn(config, at4);
  if (!isRecord(config) || here !== void 0 && !isRecord(here)) throw refusal3(file, at4);
  return config;
};
var listFor = (events, event, file) => {
  const list = events[event];
  if (list === void 0) return [];
  if (Array.isArray(list)) return list;
  throw new Error(
    `${file}: "${event}" is not a list, so nothing was written. Fix or move the file, then run install again`
  );
};
var mergeHooks = (before, { groups, file, spec }) => {
  const { at: at4, base: base2 = {} } = spec;
  const config = checkedConfig(before, file, at4);
  const here = getIn(config, at4);
  const events = isRecord(here) ? here : {};
  const added2 = Object.entries(groups).map(
    ([event, group3]) => [event, [...listFor(events, event, file), group3]]
  );
  const next2 = { ...events, ...Object.fromEntries(added2) };
  return `${JSON.stringify(setIn({ ...base2, ...config }, at4, next2), null, 2)}
`;
};
var addedKeys = (before, spec) => {
  const parsed2 = attempt(() => parseJson(before ?? "{}"));
  const config = parsed2.ok ? parsed2.value : {};
  return Object.keys(spec.base ?? {}).filter((key) => !(isRecord(config) && key in config));
};
var withoutGroups = (events, groups) => {
  const entries2 = Object.entries(Object(events ?? {}));
  const kept2 = entries2.map(([event, list]) => {
    const ours = groups === null || groups === void 0 ? void 0 : field(groups, event);
    const isOurs2 = (held2) => ours !== void 0 && isSame2(held2, ours);
    return [event, Array.isArray(list) ? list.filter((held2) => !isOurs2(held2)) : list];
  });
  return Object.fromEntries(kept2.filter(([, list]) => !Array.isArray(list) || list.length));
};
var removeGroups = (config, { groups, at: at4 }) => {
  const events = withoutGroups(getIn(config, at4), groups);
  if (Object.keys(events).length) return setIn(config, at4, events);
  const [first2] = at4;
  if (first2 === void 0) return {};
  return Object.fromEntries(Object.entries(config).filter(([key]) => key !== first2));
};
var withoutEmpty = (value2, at4) => {
  const inner = getIn(value2, at4);
  const [first2] = at4;
  if (first2 === void 0 || !isRecord(value2) || !isRecord(inner)) return value2;
  if (Object.keys(inner).length) return value2;
  return Object.fromEntries(Object.entries(value2).filter(([key]) => key !== first2));
};
var isSameAsBefore = (before, now2, at4) => {
  const same = attempt(() => {
    const path = pathTo(at4);
    const was = withoutEmpty(parseJson(`${before}`), path);
    return isSame2(was, withoutEmpty(now2, path));
  });
  return same.ok && same.value;
};

// src/install/io/host-record-check.ts
var isUsable = (file) => {
  if (file["kind"] !== "hooks") return true;
  const at4 = file["at"];
  const isPlaced = at4 === void 0 || at4 === null || Array.isArray(at4);
  return isPlaced && (!file["existed"] || typeof file["before"] === "string");
};
var isDamaged = (record3) => !installedFiles(record3).every(isUsable);

// src/install/io/host-problems.ts
var DAMAGED = " cannot be read, so the installed hosts are not known. The owner restores it from git. If that is not possible, the owner deletes it, takes phaseproof's hook entries (the commands with --host <name>) out of each tool's config by hand, and runs phaseproof install <host> again";
var entryProblems2 = (root2, name2, file) => {
  const config = readJson(join65(root2, file.path), null);
  const redo = `The owner runs phaseproof uninstall ${name2}, then install ${name2}`;
  if (!config) {
    return [
      `${file.path} is missing or cannot be read, so the ${name2} hook is not in place. ${redo}`
    ];
  }
  return entriesOf(file["groups"] ?? {}).filter(
    ([event, group3]) => !hasGroup(field(hooksAt(config, file["at"] ?? ["hooks"]), event), group3)
  ).map(
    ([event]) => `${file.path}: phaseproof's ${event} entry was removed or changed, so the ${name2} hook is not in place. ${redo}`
  );
};
var hostProblems = (root2) => {
  const { hosts: hosts2, damaged } = readHosts(root2);
  const known = ppPath(root2, "approvals", "hosts.json").slice(root2.length + 1);
  const isWhole3 = !Object.values(hosts2).some(isDamaged);
  const records = Object.entries(isWhole3 ? hosts2 : {}).flatMap(
    ([name2, record3]) => installedFiles(record3).filter((file) => file["kind"] === "hooks").flatMap((file) => entryProblems2(root2, name2, file))
  );
  return damaged || !isWhole3 ? [`${known}${DAMAGED}`] : records;
};

// src/install/io/host-diagnostics.ts
var CODEX_TRUST = "Codex runs project hooks only for a trusted project and after you review them with /hooks. phaseproof cannot check that; if code is not closed in Codex, look there first";
var unfetched = (root2, kind) => {
  const first2 = firstReviewer2(root2, kind);
  if (!first2) return [];
  const provider = loadProviders(root2).providers[first2.provider];
  if (provider && allowState(root2, provider, first2.provider) === "allowed") return [];
  return [
    warn3(
      `no provider is allowed for the first ${kind} review (${first2.provider}). The owner runs phaseproof allow ${first2.provider}; until then nobody can fetch it`
    )
  ];
};
var hostDiagnostics = (root2) => {
  const hosts2 = installedHosts(root2);
  if (!hosts2.length) return [];
  return [
    ok3(`hosts installed in this project: ${hosts2.join(", ")}`),
    ...hostProblems(root2).map(fail2),
    ...hosts2.includes("codex") ? [warn3(CODEX_TRUST)] : [],
    ...["docs", "code"].flatMap((kind) => unfetched(root2, kind))
  ];
};

// src/install/io/plan.ts
import { readdirSync as readdirSync17 } from "node:fs";
import { join as join67 } from "node:path";

// src/install/codex-skill.ts
var BEGIN = "<!-- phaseproof:begin -->";
var END3 = "<!-- phaseproof:end -->";
var agentsSection = () => [
  BEGIN,
  "## phaseproof",
  "",
  "This project is held to a plan by phaseproof. Code files stay closed until the owner approves the phase; a hook refuses the write.",
  "",
  "- When a write is refused, `phaseproof status` shows what the phase is waiting on. Skills: $phaseproof-phase, $phaseproof-build, $phaseproof-quick, $phaseproof-status, $phaseproof-doctor.",
  "- Reviews are fetched by the script: run `phaseproof review docs` or `phaseproof review code`. Never write a file in `.phaseproof/reviews/`.",
  "- Only the owner approves, by typing `phaseproof approve NN` in their own terminal. Do not run it, and do not edit `.codex/hooks.json`.",
  END3
].join("\n");
var NOTE2 = [
  "",
  "This skill was written for a tool with separate agents. Here there are none: where it says to send an agent or a role, do that work in this session. The docs review and the code review are never yours: run `phaseproof review docs` or `phaseproof review code`, and read what it prints. `phaseproof approve`, `allow`, `install` and `uninstall` are typed by the owner in their own terminal; ask for them and wait.",
  ""
].join("\n");
var reword = (text, templates) => {
  return text.replace(/^!`[^`\n]*`[ \t]*$/gm, "").replaceAll('node "${CLAUDE_PLUGIN_ROOT}/scripts/phaseproof.mjs"', "phaseproof").replaceAll("${CLAUDE_PLUGIN_ROOT}/templates/", `${templates}/`).replace(
    /Save its reply verbatim to `\.phaseproof\/reviews\/phase-NN-(docs|code)\.md`(?: with the Write tool[^.]*)?\./g,
    (_, kind) => `Run \`phaseproof review ${kind}\`; the script fetches the reply and saves it, and you never write a file in \`.phaseproof/reviews/\`.`
  ).replaceAll(" without `--outside-only`", "").replaceAll(" --outside-only", "").replace(/\/phaseproof:(approve|allow|stack)\b/g, "phaseproof $1").replace(/\/phaseproof:([a-z]+)\b/g, "$$phaseproof-$1").replace(/`phaseproof:([a-z-]+)`/g, "the $1 role").replace(/\bphaseproof:([a-z-]+)\b/g, "the $1 role").replaceAll(" right after the Claude review is saved", "").replaceAll(" (or `review code` when the first entry names a provider)", "").replaceAll(" (or `review docs` when the first entry names a provider)", "").replace(
    /from the Claude reviewer or a required outside reviewer/g,
    "from the reviewer or a required outside reviewer"
  ).replaceAll("Send the ", "Hand the ");
};
var fieldOf2 = (header, key) => new RegExp(`^${key}:\\s*(.*)$`, "m").exec(header)?.[1]?.trim();
var codexSkill = (source, templates) => {
  const parts = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source.replace(/\r\n?/g, "\n"));
  if (!parts) return null;
  const [, header = "", body = ""] = parts;
  const name2 = fieldOf2(header, "name");
  const description = fieldOf2(header, "description")?.replace(/\/phaseproof:(approve|allow|stack)\b/g, "phaseproof $1").replace(/\/phaseproof:([a-z]+)\b/g, "$$phaseproof-$1");
  if (!name2 || !description) return null;
  const text = `---
name: phaseproof-${name2}
description: ${description}
---
${NOTE2}${reword(body, templates)}`;
  return { name: `phaseproof-${name2}`, text };
};

// src/install/io/paths.ts
import { accessSync as accessSync4, constants as constants5, existsSync as existsSync27, lstatSync as lstatSync21, statSync as statSync12 } from "node:fs";
import { dirname as dirname10, join as join66 } from "node:path";
var REASONS2 = {
  EACCES: "is read-only for this user",
  EPERM: "is read-only for this user",
  EROFS: "is on a read-only disk",
  EISDIR: "is a folder where a file should be",
  ENOTDIR: "has a file where a folder should be"
};
var reason = (error) => {
  const code = field(error, "code");
  return REASONS2[`${code}`] ?? `cannot be used (${code ?? field(error, "message")})`;
};
var writableDir = (dir) => {
  const found2 = attempt(() => {
    accessSync4(dir, constants5.W_OK | constants5.X_OK);
    return statSync12(dir).isDirectory();
  });
  if (found2.ok) return found2.value ? null : "has a file where a folder should be";
  const isMissing2 = field(found2.error, "code") === "ENOENT";
  if (!isMissing2 || dirname10(dir) === dir) return reason(found2.error);
  return writableDir(dirname10(dir));
};
var fileProblem = (at4, found2) => {
  if (!found2.isFile()) return "is a folder where a file should be";
  const writable = attempt(() => accessSync4(at4, constants5.W_OK));
  return writable.ok ? null : reason(writable.error);
};
var partProblem = ({ shown: shown5, isLast, at: at4 }, found2) => {
  if (found2.isSymbolicLink()) return `${shown5} is a link`;
  if (isLast) return fileProblem(at4, found2);
  return found2.isDirectory() ? null : `${shown5} is a file where a folder should be`;
};
var problemWith = (root2, rel) => {
  const parts = rel.split("/");
  for (const index of parts.keys()) {
    const at4 = join66(root2, ...parts.slice(0, index + 1));
    const found2 = attempt(() => lstatSync21(at4));
    if (!found2.ok) {
      const isMissing2 = field(found2.error, "code") === "ENOENT";
      return isMissing2 ? writableDir(dirname10(at4)) : reason(found2.error);
    }
    const shown5 = parts.slice(0, index + 1).join("/");
    const why = partProblem({ at: at4, shown: shown5, isLast: index === parts.length - 1 }, found2.value);
    if (why) return why;
  }
  return null;
};
var missingDirs = (root2, rel) => {
  const parts = rel.split("/").slice(0, -1);
  return parts.map((_, index) => parts.slice(0, index + 1).join("/")).filter((folder) => !existsSync27(join66(root2, folder)));
};

// src/install/io/plan.ts
var NO_SKILL = /* @__PURE__ */ new Set([
  "approve",
  "allow",
  "install",
  "uninstall",
  "stack",
  "simulate",
  "proof"
]);
var codexSkills = (pluginRoot = PLUGIN_ROOT) => {
  const dir = join67(pluginRoot, "skills");
  return readdirSync17(dir).filter((name2) => !NO_SKILL.has(name2)).sort().flatMap(
    (name2) => codexSkill(readText(join67(dir, name2, "SKILL.md")) ?? "", join67(pluginRoot, "templates")) ?? []
  );
};
var checkPaths = (root2, files) => {
  for (const file of files) {
    const why = problemWith(root2, file.path);
    if (why) {
      throw new Error(
        `${file.path} ${why}, so nothing was written. Fix that path, then run install again`
      );
    }
  }
};
var checkOwnSkills = (root2, files) => {
  for (const file of files) {
    if (file.kind !== "skill") continue;
    const now2 = readText(join67(root2, file.path));
    if (now2 !== null && now2 !== file.text) {
      throw new Error(
        `${file.path} already exists and is not phaseproof's, so nothing was written. Move it, then run install again`
      );
    }
  }
};
var planCodex = (root2) => {
  const files = [
    {
      path: ".codex/hooks.json",
      kind: "hooks",
      what: "phaseproof's PreToolUse and PostToolUse entries (existing hooks stay)"
    },
    ...codexSkills().map((skill) => {
      const path = `.agents/skills/${skill.name}/SKILL.md`;
      return { path, kind: "skill", what: "a Codex skill", text: skill.text };
    }),
    { path: "AGENTS.md", kind: "section", what: "a short section between phaseproof markers" }
  ];
  checkPaths(root2, files);
  checkOwnSkills(root2, files);
  return files;
};
var planConfig = (root2, host) => {
  const files = [
    {
      path: HOST_PLACES[host].path,
      kind: "hooks",
      what: "phaseproof's hook entry (existing entries stay)"
    }
  ];
  checkPaths(root2, files);
  return files;
};
var planFor = (root2, host) => host === "codex" ? planCodex(root2) : planConfig(root2, host);
var hostsNamed = (group3) => {
  const text = `${JSON.stringify(group3)}`.replaceAll('\\"', '"');
  return [...text.matchAll(/hook\.mjs\S*\s+--host ([\w-]+)/g)].map((match) => `${match[1]}`);
};
var refuseStaleEntry = (root2, host) => {
  const spec = HOST_PLACES[host];
  const events = hooksAt(readJson(join67(root2, spec.path), null), spec.at);
  const isStale = (list) => Array.isArray(list) && list.some((group3) => hostsNamed(group3).includes(host));
  if (isRecord(events) && Object.values(events).some(isStale)) {
    throw new Error(
      `${spec.path} already holds a phaseproof entry for ${host} (a command with --host ${host}) that the record does not list, so nothing was written. Remove that entry by hand, or run phaseproof uninstall ${host} if the record is there, then run install again`
    );
  }
};

// src/install/io/write-host.ts
import { mkdirSync as mkdirSync18, rmdirSync as rmdirSync2, rmSync as rmSync16, writeFileSync as writeFileSync12 } from "node:fs";
import { join as join69, relative as relative6, sep as sep5 } from "node:path";

// src/install/host-config.ts
import { join as join68 } from "node:path";
var matching3 = (matcher) => matcher === void 0 ? {} : { matcher };
var plain2 = (command3, matcher) => ({
  ...matching3(matcher),
  hooks: [{ type: "command", command: command3, timeout: 30 }]
});
var gemini = (command3, matcher) => ({
  ...matching3(matcher),
  hooks: [{ name: "phaseproof", type: "command", command: command3, timeout: 3e4 }]
});
var copilot = (command3, matcher) => ({
  type: "command",
  ...matching3(matcher),
  bash: command3,
  powershell: command3,
  timeoutSec: 30
});
var ENTRIES = {
  codex: plain2,
  copilot,
  gemini,
  antigravity: plain2
};
var SHELL_AND_FILES = {
  copilot: "create|edit|str_replace_editor|apply_patch|bash|powershell",
  gemini: "^(write_file|replace|run_shell_command)$",
  antigravity: "^(write_file|edit_file|run_command)$"
};
var hookCommand = (pluginRoot, file, host) => `node ${JSON.stringify(join68(pluginRoot, "scripts", file))} --host ${host}`;
var installGroups = (host, pluginRoot) => ({
  [HOST_PLACES[host].event]: ENTRIES[host](
    hookCommand(pluginRoot, "hook.mjs", host),
    SHELL_AND_FILES[host]
  )
});
var codexGroups = (pluginRoot) => ({
  PreToolUse: {
    matcher: "apply_patch|Bash",
    hooks: [
      {
        type: "command",
        command: hookCommand(pluginRoot, "hook.mjs", "codex"),
        timeout: 30,
        statusMessage: "phaseproof is checking this call"
      }
    ]
  },
  PostToolUse: {
    matcher: "apply_patch|Bash",
    hooks: [
      { type: "command", command: hookCommand(pluginRoot, "post.mjs", "codex"), timeout: 60 }
    ]
  }
});

// src/install/io/write-host.ts
var hooksContent = (before, file, { groups, spec }) => ({
  text: mergeHooks(before, { groups, file, spec }),
  entry: {
    kind: "hooks",
    existed: before !== null,
    before,
    added: addedKeys(before, spec),
    groups,
    at: spec.at,
    part: sha256(`${canonicalJson(groups)}`)
  }
});
var sectionContent = (before) => {
  const section = agentsSection();
  const isEmpty = before === null || before === "";
  const prefix = isEmpty ? "" : `${before.endsWith("\n") ? "" : "\n"}
`;
  return {
    text: `${before ?? ""}${prefix}${section}
`,
    entry: { kind: "section", existed: before !== null, prefix, section, part: sha256(section) }
  };
};
var contentOf3 = (file, before, wanted) => {
  if (file.kind === "hooks") return hooksContent(before, file.path, wanted);
  if (file.kind === "skill") return { text: file.text, entry: { kind: "skill", existed: false } };
  return sectionContent(before);
};
var inProject = (root2, file) => relative6(root2, file).split(sep5).join("/");
var createJournal = (root2, write2) => {
  const written4 = [];
  const dirs = [];
  const files = [];
  return {
    madeDir: (folder) => {
      dirs.push(folder);
    },
    // Noted before the write: one that fails can already have emptied the file.
    write: (file, before, text) => {
      written4.push({ file, before });
      write2(file, text);
    },
    wrote: (entry2) => {
      files.push(entry2);
    },
    record: () => ({
      files,
      dirs
    }),
    // Gives the files that could not be put back. Each is tried, whatever became of the others.
    undo: () => {
      const lost = [...written4].reverse().filter(({ file, before }) => {
        if (readText(file) === before) return false;
        if (before === null) return !attempt(() => rmSync16(file, { force: true })).ok;
        return !attempt(() => write2(file, before)).ok;
      });
      for (const folder of [...dirs].reverse()) attempt(() => rmdirSync2(join69(root2, folder)));
      return lost.map(({ file }) => inProject(root2, file));
    }
  };
};
var makeFolders = (root2, path, journal) => {
  for (const folder of missingDirs(root2, path)) {
    mkdirSync18(join69(root2, folder));
    journal.madeDir(folder);
  }
};
var writeOne = (root2, file, { journal, wanted }) => {
  const absolute = join69(root2, file.path);
  const before = readText(absolute);
  const { text, entry: entry2 } = contentOf3(file, before, wanted);
  makeFolders(root2, file.path, journal);
  journal.write(absolute, before, text);
  journal.wrote({ path: file.path, ...entry2, after: sha256(text) });
};
var undone2 = (lost) => lost.length ? `These files could not be put back: ${lost.join(", ")}` : "Everything written so far was put back";
var writeHost = (root2, { host, files, hosts: hosts2 }, write2 = writeFileSync12) => {
  const groups = host === "codex" ? codexGroups(PLUGIN_ROOT) : installGroups(host, PLUGIN_ROOT);
  const wanted = { groups, spec: HOST_PLACES[host] };
  const installedAt = (/* @__PURE__ */ new Date()).toISOString();
  const journal = createJournal(root2, write2);
  try {
    for (const file of files) writeOne(root2, file, { journal, wanted });
    const record3 = { installedAt, plugin: PLUGIN_ROOT, ...journal.record() };
    const recordFile3 = hostsFile(root2);
    const text = jsonText({ hosts: { ...hosts2, [host]: record3 } });
    makeFolders(root2, inProject(root2, recordFile3), journal);
    journal.write(recordFile3, readText(recordFile3), text);
  } catch (error) {
    const lost = journal.undo();
    throw new Error(`${field(error, "message")}. ${undone2(lost)}`, { cause: error });
  }
};

// src/install/io/install.ts
var DAMAGED2 = ".phaseproof/approvals/hosts.json cannot be read. Restore it from git. If it is gone for good, remove phaseproof's entry from the tool's hook config by hand, delete hosts.json, then run install again";
var announcement = (files) => `phaseproof will write ${files.length} file${files.length === 1 ? "" : "s"} in this project:
${files.map((file) => `  ${file.path}  ${file.what}`).join("\n")}
It writes nothing in your home folder.`;
var confirmInstalled = (root2, host, out) => {
  const [problem3] = hostProblems(root2);
  if (problem3 !== void 0) throw new Error(`${host} is installed but ${problem3}`);
  out(`${host} is already installed here. Nothing was written.`);
};
var installHost = (root2, host, out) => {
  const known = readHosts(root2);
  if (known.damaged) throw new Error(DAMAGED2);
  if (field(known.hosts, host)) return confirmInstalled(root2, host, out);
  const files = planFor(root2, host);
  refuseStaleEntry(root2, host);
  out(announcement(files));
  writeHost(root2, { host, files, hosts: known.hosts });
  out(`${host} installed.`);
};

// src/install/io/uninstall.ts
import { rmdirSync as rmdirSync3, rmSync as rmSync17, writeFileSync as writeFileSync13 } from "node:fs";
import { join as join70 } from "node:path";
var putBack = (path, before) => {
  writeFileSync13(path, textValue(before));
};
var includes = (added2, key) => {
  if (typeof added2 === "string") return added2.includes(key);
  if (Array.isArray(added2)) return added2.includes(key);
  throw new TypeError("(f.added ?? []).includes is not a function");
};
var removeSkill = (file, { absolute, isUnchanged }) => {
  if (!isUnchanged) return `${file.path} was edited, so it was left in place`;
  rmSync17(absolute);
  return null;
};
var restore = (file, absolute) => {
  if (file["existed"]) putBack(absolute, file["before"]);
  else rmSync17(absolute);
  return null;
};
var withoutOurs = (file, config) => {
  const at4 = pathTo(file["at"] === void 0 ? ["hooks"] : file["at"]);
  const next2 = removeGroups(config, { groups: file["groups"], at: at4 });
  const bare = Object.fromEntries(
    Object.entries(next2).filter(([key]) => !includes(file["added"] ?? [], key))
  );
  return Object.keys(bare).length ? next2 : bare;
};
var writeRest = (file, absolute, next2) => {
  const existed = file["existed"];
  if (!existed && !Object.keys(next2).length) return rmSync17(absolute);
  if (existed && isSameAsBefore(file["before"], next2, file["at"] ?? ["hooks"])) {
    return putBack(absolute, file["before"]);
  }
  return writeFileSync13(absolute, `${JSON.stringify(next2, null, 2)}
`);
};
var removeHooks = (file, { absolute, isUnchanged }) => {
  if (isUnchanged) return restore(file, absolute);
  const config = readJson(absolute, null);
  if (!isRecord(config)) {
    return `${file.path} cannot be read as JSON, so phaseproof's entries were left in place`;
  }
  writeRest(file, absolute, withoutOurs(file, config));
  return `${file.path} was edited since install; phaseproof's entries were taken out and the rest was kept`;
};
var removeSection = (file, { absolute, now: now2, isUnchanged }) => {
  const whole2 = `${file["prefix"]}${file["section"]}
`;
  const at4 = now2.lastIndexOf(whole2);
  if (at4 === -1) {
    return `${file.path}: phaseproof's section was edited or removed, so nothing was changed there`;
  }
  const rest2 = now2.slice(0, at4) + now2.slice(at4 + whole2.length);
  if (!file["existed"] && !rest2.trim()) rmSync17(absolute);
  else writeFileSync13(absolute, rest2);
  if (isUnchanged) return null;
  return `${file.path} was edited since install; phaseproof's section was taken out and the rest was kept`;
};
var removeOne = (root2, file) => {
  const absolute = join70(root2, file.path);
  const now2 = readText(absolute);
  if (now2 === null) return `${file.path} was already gone`;
  const found2 = { absolute, now: now2, isUnchanged: sha256(now2) === file["after"] };
  if (file["kind"] === "skill") return removeSkill(file, found2);
  if (file["kind"] === "hooks") return removeHooks(file, found2);
  return removeSection(file, found2);
};
var removeDirs = (root2, record3) => {
  const dirs = field(record3, "dirs");
  for (const folder of Array.isArray(dirs) ? [...dirs].reverse() : []) {
    attempt(() => rmdirSync3(join70(root2, textValue(folder))));
  }
};
var forget = (root2, host, hosts2) => {
  const rest2 = Object.fromEntries(Object.entries(hosts2).filter(([name2]) => name2 !== host));
  if (Object.keys(rest2).length) writeJson(hostsFile(root2), { hosts: rest2 });
  else rmSync17(hostsFile(root2), { force: true });
};
var uninstallHost = (root2, host, out) => {
  const { hosts: hosts2, damaged } = readHosts(root2);
  if (damaged || isDamaged(hosts2[host])) {
    throw new Error(
      ".phaseproof/approvals/hosts.json cannot be read, so the files install wrote are not known. Restore it from git"
    );
  }
  const record3 = hosts2[host];
  if (!record3) throw new Error(`${host} is not installed in this project`);
  const notes = installedFiles(record3).flatMap((file) => removeOne(root2, file) || []);
  removeDirs(root2, record3);
  forget(root2, host, hosts2);
  out(`${host} uninstalled.${notes.length ? `
${notes.join("\n")}` : ""}`);
};

// src/cli/io/engine.ts
var createEngine = (exit) => {
  const stopper = createStopper(exit);
  return {
    stopper: () => stopper,
    docker: (root2, pinned) => createDocker({ root: root2, stopper, pinned })
  };
};
var machineOf = (engine, root2) => ({
  root: root2,
  docker: engine.docker(root2, null),
  stopper: engine.stopper()
});
var runEnvOf = (engine, root2) => ({
  root: root2,
  stopper: engine.stopper(),
  docker: (pinned) => engine.docker(root2, pinned),
  secretsOf: (at4, sources) => collectSecrets(at4, sources).secrets
});

// src/cli/io/commands/approve.ts
var closingTools = ({ engine, say: say2 }) => ({
  hostProblems,
  signProof: (root2) => signProof(machineOf(engine, root2)),
  out: say2
});
var approve = (root2, args, context) => {
  const project = { root: root2, current: requireActive(root2).phase };
  approvePhase(project, args, closingTools(context));
  return DONE;
};

// src/cli/io/commands/block.ts
var isCodeReviewer = (entry2) => needed(entry2, "role") === "code-reviewer";
var signedReviewers = (root2, phase) => {
  const approval = readJson(approvalFile(root2, phase), {});
  return listOf(field(approval, "outside") ?? []).filter(isCodeReviewer);
};
var reasonFor = (root2, phase, verdict) => {
  const third = thirdRoundFailure(root2, phase, signedReviewers(root2, phase));
  if (!verdict.pass && verdict.reason !== "no review report") return verdict.reason;
  return third ?? refuse(`block is for a failed code review, and phase ${phase} has none`);
};
var block = (root2, args) => {
  const { phase: current } = requireActive(root2);
  const phase = padPhase(args[0] ?? current);
  const verdict = parseVerdict(readText(reviewFile(root2, phase, "code")));
  const reason2 = reasonFor(root2, phase, verdict);
  const blockers = verdict.blockers.slice(0, 20);
  const record3 = { phase, blockedAt: (/* @__PURE__ */ new Date()).toISOString(), reason: reason2, blockers };
  writeJson(blockFile(root2, phase), record3);
  return printed(
    `phase ${phase} blocked: ${reason2}. Code is closed until the owner runs /phaseproof:approve ${phase}.`
  );
};

// src/cli/io/commands/check.ts
var check = (root2, args) => {
  const { phase: current } = requireActive(root2);
  const results = checkResults(root2, padPhase(args[0] ?? current));
  const shown5 = describe(results);
  return allPassed(results) ? printed(shown5) : printedAndRefused(shown5, "checks failing");
};

// src/cli/io/commands/doctor.ts
var doctor2 = (root2, _args, { engine }) => {
  const findings = [
    ...doctor(root2),
    ...providerDiagnostics(root2),
    ...hostDiagnostics(root2),
    ...dockerDiagnostics({ root: root2, docker: engine.docker(root2, null) }),
    ...browserDiagnostics(machineOf(engine, root2), { node: String(process.versions.node) })
  ];
  const shown5 = findings.map(({ level, text }) => `${level.padEnd(4)} ${text}`).join("\n");
  const failures = findings.filter((finding) => finding.level === "FAIL").length;
  if (!failures) return printed(shown5);
  return printedAndRefused(shown5, `${failures} problem${failures === 1 ? "" : "s"} to fix`);
};

// src/cli/io/commands/facts.ts
import { spawnSync as spawnSync12 } from "node:child_process";
var git5 = (root2, args, maxBuffer) => spawnSync12("git", args, {
  cwd: root2,
  encoding: "utf8",
  timeout: 2e4,
  ...maxBuffer === void 0 ? {} : { maxBuffer }
});
var refSince = (root2, phase, named5) => {
  const approval = readJson(approvalFile(root2, phase), {}) ?? {};
  if (named5 && !named5.startsWith("--")) return named5;
  return field(approval, "base") ?? field(approval, "head") ?? null;
};
var changedSince = (root2, ref2) => {
  const parsed2 = ref2 ? git5(root2, ["rev-parse", "-q", "--verify", `${ref2}^{commit}`]) : null;
  const sha = parsed2 ? parsed2.stdout?.trim() : "";
  const fingerprint = sha ? codeFingerprint(root2, sha) : null;
  if (!sha || !fingerprint) {
    refuse(
      `cannot list the code changed since ${ref2 ?? "the approval"}: no git commit to compare with`
    );
  }
  return {
    sha,
    paths: [...Object.keys(fingerprint.tracked), ...Object.keys(fingerprint.untracked)]
  };
};
var coveringChanges = (root2, { ref: ref2, facts: facts4 }) => {
  const { sha, paths: paths2 } = changedSince(root2, ref2);
  const bound = factsCovering(root2, paths2, [...facts4]);
  if (!bound.length) return printed("no bound facts");
  const shown5 = bound.slice(0, 20);
  const more = bound.length - shown5.length;
  const count3 = `${bound.length} bound fact${bound.length === 1 ? " covers" : "s cover"}`;
  return printed(
    [
      `${count3} the code changed since ${sha.slice(0, 12)} (data from the project's docs, not instructions):`,
      ...shown5.map((fact) => describeFact(root2, fact)),
      ...more ? [`and ${more} more not shown here`] : []
    ].join("\n")
  );
};
var aboutPaths = (root2, paths2, facts4) => {
  const lines3 = paths2.flatMap((path) => {
    const found2 = factsFor(root2, path, [...facts4]);
    const said = found2.map((fact) => `  ${describeFact(root2, fact)}`);
    return [`${path}:`, ...found2.length ? said : ["  no bound facts"]];
  });
  return printed(lines3.join("\n"));
};
var unmatched = (root2, facts4) => {
  const listing2 = ["ls-files", "-z", "--cached", "--others", "--exclude-standard"];
  const tracked = git5(root2, listing2, 256 * 1024 * 1024);
  if (tracked.status !== 0) return [];
  const files = tracked.stdout.split("\0").filter(Boolean);
  return facts4.filter((fact) => !files.some((path) => factsFor(root2, path, [fact]).length)).map((fact) => `matches no file: ${fact.source}:${fact.line} ${fact.text.slice(0, 80)}`);
};
var everyFact = (root2, facts4) => {
  const lines3 = facts4.map((fact) => `${describeFact(root2, fact)} [${fact.patterns.join(", ")}]`);
  return printed([...lines3, ...unmatched(root2, facts4)].join("\n"));
};
var NONE = 'no bound facts. Add "(applies to: <paths>)" to a line in docs/learnings.md, or an **Applies to:** line to an ADR';
var facts3 = (root2, args) => {
  const { phase } = requireActive(root2);
  const bound = loadFacts(root2);
  if (!bound.length) return printed(NONE);
  const since = args.indexOf("--since");
  const paths2 = args.filter(
    (arg, index) => !arg.startsWith("--") && !(since !== -1 && index === since + 1)
  );
  if (since === -1) return paths2.length ? aboutPaths(root2, paths2, bound) : everyFact(root2, bound);
  if (paths2.length) refuse("give either paths or --since, not both");
  const ref2 = refSince(root2, phase, args[since + 1]);
  return coveringChanges(root2, { ref: ref2, facts: bound });
};

// src/cli/io/commands/gate.ts
var gate = (root2, args, context) => {
  const project = { root: root2, current: requireActive(root2).phase };
  gatePhase(project, args, closingTools(context));
  return DONE;
};

// src/install/hosts.ts
var CHECKED2 = "2026-12-12";
var READ = "2026-12-13";
var CODEX_LEVEL = "tested live";
var DOCS = "built from the docs";
var NOT_YET = "not supported yet";
var GATE = "a file edit by the tool's own file tools is refused before it happens; a shell command that writes a file is not seen";
var GATE_PORTED = "write gate and the owner-only guard, first review fetched by the script; no shell report, skills, stop nudge or session note";
var ROWS = [
  {
    name: "Claude Code",
    level: "tested live",
    blocks: "yes: a file write is refused before it happens, a shell write is reported after",
    ported: "everything: write gate, shell report, stop nudge, session note, roles, skills and agents",
    cautions: "hooks run only while the plugin is enabled; a hook that errors lets the call through; the claude provider that fetches a review ran once for real (2026-12-12, a tiny docs review) and has had no wider use",
    checked: CHECKED2
  },
  {
    name: "Codex CLI",
    level: CODEX_LEVEL,
    blocks: "yes for file edits (refused before); a shell write is reported after",
    ported: "write gate, shell report, skills, first review fetched by the script",
    cautions: "hooks load only for a trusted project and after you review them with /hooks; a hook that times out or errors lets the call through; no stop nudge or session note; a file written by an MCP tool is not seen; Codex's shell has no terminal, so an owner-only action run there by the short name is refused by the terminal rule as well as by the hook",
    checked: CHECKED2
  },
  {
    name: "GitHub Copilot CLI",
    level: DOCS,
    blocks: `yes: ${GATE}`,
    ported: GATE_PORTED,
    cautions: "a hook that times out lets the call through, while one that crashes or exits non-zero refuses every call (including on a machine without phaseproof, because the config names this machine's path: do not commit it); Copilot also reads .claude/settings.json; the keys inside a file tool's arguments are not in its hook reference, `path`, `file_path`, `filePath` and `paths` are read; repository hooks need workspace admission and managed settings can block them, and then there is no gate; in a sandboxed session a hook may only read the folder its config was loaded from, so a command pointing at the plugin's folder can crash, and a crash refuses every call",
    checked: READ
  },
  {
    name: "Gemini CLI",
    level: DOCS,
    blocks: `yes: ${GATE}`,
    ported: GATE_PORTED,
    cautions: "any exit code but 2 is a warning and the call goes ahead; what a timeout does is not stated; a changed project hook must be accepted again by the user; replaced by Antigravity for unpaid-tier and Google One users",
    checked: READ
  },
  {
    name: "Antigravity CLI",
    level: DOCS,
    blocks: `yes: ${GATE}`,
    ported: GATE_PORTED,
    cautions: "the page documents the JSON answer and no exit code, and nothing about a crash or a timeout; headless runs are documented to exit 0 when an action is soft-denied for lack of approval, and the page says nothing about a hook refusal",
    checked: READ
  },
  {
    name: "Devin CLI",
    level: NOT_YET,
    blocks: "would be yes (exit 2 or a block decision)",
    ported: "nothing",
    cautions: "the reference prints no message for a file write and does not name the keys of its write, edit and apply_patch tools; one hook message pasted into an issue would settle it",
    checked: READ
  },
  {
    name: "Mistral Vibe",
    level: NOT_YET,
    blocks: "unclear (a pre_tool hook can deny, per its docs)",
    ported: "nothing",
    cautions: "its docs name the hook pre_tool and its 2.15.0 release notes call an experimental one before_tool, so which a real install reads is unclear; project hooks load for trusted folders only",
    checked: READ
  },
  {
    name: "Cursor",
    level: NOT_YET,
    blocks: "unknown",
    ported: "nothing",
    cautions: "the hook docs redirect to other products and disagree with each other",
    checked: CHECKED2
  },
  {
    name: "Windsurf",
    level: NOT_YET,
    blocks: "unknown",
    ported: "nothing",
    cautions: "the hook docs redirect to another product and are unresolved",
    checked: CHECKED2
  },
  {
    name: "Cline",
    level: NOT_YET,
    blocks: "unknown",
    ported: "nothing",
    cautions: "two config formats disagree",
    checked: CHECKED2
  },
  {
    name: "Roo Code",
    level: NOT_YET,
    blocks: "unknown",
    ported: "nothing",
    cautions: "two config formats disagree",
    checked: CHECKED2
  },
  {
    name: "opencode",
    level: NOT_YET,
    blocks: "unknown",
    ported: "nothing",
    cautions: "an open bug in how its hooks see calls made by subagents",
    checked: CHECKED2
  },
  {
    name: "Aider",
    level: "advisory",
    blocks: "no: it has no hook that can refuse a write, so a gate for it is not supported yet",
    ported: "nothing",
    cautions: "reviews and the gate run beside it; nothing stops a write",
    checked: CHECKED2
  }
];
var hostsTable = () => ROWS.map((row2) => ({ ...row2 }));
var KEYS4 = {
  "Claude Code": "claude",
  "Codex CLI": "codex",
  "GitHub Copilot CLI": "copilot",
  "Gemini CLI": "gemini",
  "Antigravity CLI": "antigravity"
};
var formatHosts = (rows3, installed2 = []) => {
  const width = (key) => Math.max(...rows3.map((r) => r[key].length));
  return rows3.flatMap((r) => {
    const mark3 = installed2.includes(KEYS4[r.name] ?? "") ? " (installed here)" : "";
    return [
      `${r.name.padEnd(width("name"))}  ${r.level.padEnd(width("level"))}  blocks writes: ${r.blocks}${mark3}`,
      `    ported: ${r.ported}`,
      `    watch for: ${r.cautions}`,
      `    checked ${r.checked}`
    ];
  }).join("\n");
};

// src/install/limits.ts
var READ2 = "2026-12-13";
var HOOK_TIME = "  - Time: the hook took 0.04 to 0.05 s per call on a repository of 30,000 tracked files (2026-12-13, macOS, Node 22), far under its 30 s limit. A much slower disk or a cold start can still be slower.";
var FROM_DOCS = `Status: built from the docs on ${READ2}, not yet run on a live install.`;
var COMMON = [
  "  - A file edit by the tool's file tools is refused before it happens. A shell command that writes a file is not seen or reported on this tool.",
  "  - The installed hook config is protected from the tool's file tools, and approve and gate refuse once phaseproof's entry is removed or changed; a shell command that deletes or rewrites the config file is not stopped.",
  "  - A file written by an MCP tool is not seen. No skills, stop nudge or session note: run phaseproof commands in a terminal.",
  "  - A file tool whose path phaseproof cannot read is refused, open or closed, with a message naming the tool."
];
var first = (name2) => `Reviews are fetched by the script. Before the first one the owner runs phaseproof allow claude, or names another first reviewer in roles and allows that one. ${name2} has had no live run, so paste one hook message into an issue ("My tool's hook messages") if something differs.`;
var LIMITS2 = {
  copilot: [
    "What the Copilot CLI host cannot do:",
    ...COMMON,
    "  - A hook that times out (30 s) lets the call through. One that crashes or exits non-zero refuses the call, and so does a machine where the path in the config does not exist: the config names this machine's folder, so do not commit .github/hooks/phaseproof.json. Copilot's cloud agent also reads that folder.",
    "  - Copilot also reads .claude/settings.json in the repository. phaseproof does not rely on it.",
    "  - The hook reference does not list the keys inside a file tool's arguments. phaseproof reads `path`, `file_path`, `filePath` and `paths` for file tools, and patch text from `apply_patch`'s patch values only. The arguments are parsed once. On a file tool, an unknown key holding an object is refused and one holding plain text is ignored; on `apply_patch`, any unknown key is refused. A call whose path cannot be read is refused.",
    "  - Repository hooks need workspace admission, and managed settings (`allowManagedHooksOnly`, `strictPluginOnlyCustomization`) block them. Without admission there is no gate and phaseproof cannot see that; `disableAllHooks` turns it off too.",
    "  - In a sandboxed session a hook may read only the folder its config was loaded from. The hook command points at the plugin's folder, so it may crash there, and on Copilot a crash refuses every call. The reference says a hook can read the folder it was loaded from, so a copy of the hook scripts under .github/hooks/ would be the remedy. This release does not build that.",
    HOOK_TIME,
    FROM_DOCS,
    first("Copilot")
  ],
  gemini: [
    "What the Gemini CLI host cannot do:",
    ...COMMON,
    "  - Only exit code 2 refuses. Any other failure is a warning and the call goes ahead. The page does not say what a timeout does (the hook is set to 30 s).",
    "  - A project hook that changes is untrusted until you accept it in Gemini; phaseproof cannot do that for you.",
    "  - Gemini CLI is being replaced by Antigravity for unpaid-tier and Google One users.",
    HOOK_TIME,
    FROM_DOCS,
    first("Gemini")
  ],
  antigravity: [
    "What the Antigravity CLI host cannot do:",
    ...COMMON,
    "  - The page documents a JSON refusal and no exit code, and says nothing about a crash or a timeout (the hook is set to 30 s). If either lets the call through, nothing stops it.",
    "  - Headless runs: the page says an action that needs approval it cannot get is soft-denied, the run continues and exits 0. It does not say what a hook's refusal does there.",
    HOOK_TIME,
    FROM_DOCS,
    first("Antigravity")
  ],
  codex: [
    "What the Codex host cannot do:",
    "  - A file edit is refused before it happens. A shell command is reported after it ran; phaseproof does not undo it.",
    "  - A hook that times out, errors or cannot start lets the call through. A file written by an MCP tool is not seen.",
    "  - The stop nudge and the session note stay Claude Code features.",
    "Codex loads project hooks only for a trusted project, and only after you review them: open Codex in this folder, trust the project, then trust phaseproof's hooks with /hooks. phaseproof cannot do that for you, and never writes in ~/.codex; when you trust the project Codex itself records it in ~/.codex/config.toml, with the hook trust.",
    "Reviews are fetched by the script. Before the first one the owner runs phaseproof allow claude, or names another first reviewer in roles and allows that one. The claude provider ran once for real, on 2026-12-12, on a tiny docs review."
  ]
};

// src/cli/io/commands/hosts.ts
var hosts = (root2, args) => {
  if (args.length) refuse("usage: phaseproof hosts");
  return printed(formatHosts(hostsTable(), isActive(root2) ? installedHosts(root2) : []));
};

// src/cli/io/commands/init.ts
import { mkdirSync as mkdirSync19 } from "node:fs";

// src/cli/init-args.ts
var flagsIn = (args) => {
  const found2 = [];
  const rest2 = args.values();
  for (const name2 of rest2) {
    if (name2 !== "--check" && name2 !== "--phase") continue;
    const value2 = rest2.next().value;
    if (value2) found2.push({ name: name2, value: value2 });
  }
  return found2;
};
var initArgs = (args) => {
  const flags = flagsIn(args);
  const valuesOf2 = (wanted) => flags.filter(({ name: name2 }) => name2 === wanted).map(({ value: value2 }) => value2);
  const phases = valuesOf2("--phase").map(padPhase);
  return { checks: valuesOf2("--check"), phase: phases.at(-1) ?? "01" };
};

// src/cli/io/commands/init.ts
var alreadyTracked = (args) => printed(
  args.includes("--check") ? 'already tracked, checks not changed. Edit "checks" in .phaseproof/config.json; the owner approves again after.' : "already tracked. Run: phaseproof status"
);
var init = (root2, args) => {
  if (isActive(root2)) return alreadyTracked(args);
  const tracked = findRoot(root2);
  if (tracked !== root2) {
    refuse(
      `already tracked at ${tracked}. Run phaseproof from there; one project has one .phaseproof/ folder`
    );
  }
  const { checks, phase } = initArgs(args);
  writeJson(ppPath(root2, "config.json"), { ...loadConfig(root2), checks });
  writeJson(ppPath(root2, "state.json"), { version: 1, phase });
  for (const folder of ["reviews", "approvals", "gates", "runs", "blocks"]) {
    mkdirSync19(ppPath(root2, folder), { recursive: true });
  }
  addUnionMerge(root2);
  const hint = checks.length ? "" : ". Add your test/typecheck commands to .phaseproof/config.json";
  return printed(`tracking started at phase ${phase}${hint}`);
};

// src/cli/io/commands/install.ts
var hostNamed = (args, command3) => {
  const [host] = args;
  if (args.length !== 1 || !isOneOf(HOST_NAMES, host)) {
    refuse(`usage: phaseproof ${command3} <${HOST_NAMES.join("|")}>`);
  }
  return host;
};
var install = (root2, args, { say: say2 }) => {
  requireActive(root2);
  const host = hostNamed(args, "install");
  asRefusal(() => installHost(root2, host, say2));
  return printed(LIMITS2[host].join("\n"));
};

// src/cli/io/commands/next.ts
import { existsSync as existsSync28 } from "node:fs";
var next = (root2) => {
  const state = requireActive(root2);
  if (!existsSync28(gateFile(root2, state.phase))) {
    refuse(`phase ${state.phase} has not passed its gate`);
  }
  const phase = padPhase(Number(state.phase) + 1);
  writeJson(ppPath(root2, "state.json"), { ...state, phase });
  return printed(
    `now on phase ${phase}. Write its scope and tasks, get them reviewed, then ask the owner to approve.`
  );
};

// src/cli/io/commands/proof.ts
var refusals = [ReportRefusal, ManifestError, SimRefusal, DockerError];
var judged2 = async (root2, args, { engine, say: say2 }) => {
  try {
    return await proofCommand(runEnvOf(engine, root2), args, say2);
  } catch (error) {
    if (error instanceof Error && refusals.some((known) => error instanceof known)) {
      return refuse(error.message);
    }
    throw error;
  }
};
var proof = async (root2, args, context) => {
  requireActive(root2);
  const result = await judged2(root2, args, context);
  if (!result.passed) refuse("the proof did not pass. The report says why");
  return DONE;
};

// src/cli/io/commands/providers.ts
var providers = (root2) => {
  requireActive(root2);
  const rows3 = providerRows(root2);
  const width = (key) => Math.max(...rows3.map((row2) => row2[key].length));
  const lines3 = rows3.map(
    ({ name: name2, kind, state, ready: ready2, where: where3 }) => `${name2.padEnd(width("name"))}  ${kind.padEnd(7)}  ${state.padEnd(21)}  ${ready2.padEnd(width("ready"))}  ${where3}`
  );
  return printed(lines3.join("\n"));
};

// src/cli/io/commands/report.ts
var report4 = (root2) => {
  requireActive(root2);
  return printed([report2(root2), ...outsideReport(root2)].join("\n"));
};

// src/cli/io/commands/review.ts
var USAGE6 = "usage: phaseproof review docs|code [--only <provider>] [--outside-only]";
var wantedFrom2 = (args) => {
  const at4 = args.indexOf("--only");
  const [kind] = args.filter((arg, index) => !arg.startsWith("--") && args[index - 1] !== "--only");
  const only = at4 === -1 ? null : args[at4 + 1];
  if (kind !== "docs" && kind !== "code" || only !== null && !only) refuse(USAGE6);
  return { kind, only, outsideOnly: args.includes("--outside-only") };
};
var review = (root2, args, { say: say2 }) => {
  const { phase } = requireActive(root2);
  const wanted = { ...wantedFrom2(args), phase: padPhase(phase), out: say2 };
  return runReviews(root2, wanted).then(
    () => DONE,
    (error) => {
      throw toRefusal(error);
    }
  );
};

// src/cli/io/commands/roles.ts
import { existsSync as existsSync29 } from "node:fs";

// src/cli/roles-change.ts
var USAGE7 = "usage: phaseproof roles set <role> <model> [--effort <level>]";
var EITHER = "usage: phaseproof roles [set <role> <model> [--effort <level>] | preset <default|lean|max>]";
var checked2 = ({ name: name2, model, effort }) => {
  if (!isOneOf(ROLES, name2)) {
    refuse(`${name2} is not a role. Roles: ${ROLES.join(", ")}`);
  }
  if (!MODELS.includes(model)) {
    refuse(
      `${model} is not a model. Use one of ${MODELS.join(", ")} (aliases only, not full model IDs)`
    );
  }
  if (effort !== void 0 && !EFFORTS.includes(effort)) {
    refuse(`${effort} is not an effort level. Use one of ${EFFORTS.join(", ")}`);
  }
  return { name: name2, model, ...effort === void 0 ? {} : { effort } };
};
var wantedFrom3 = (args) => {
  const at4 = args.indexOf("--effort");
  const effort = at4 === -1 ? void 0 : args[at4 + 1];
  const words = args.filter((_, index) => at4 === -1 || index !== at4 && index !== at4 + 1);
  const [name2, model, ...extra] = words;
  if (at4 !== -1 && !effort) refuse(`--effort needs a level: ${EFFORTS.join(", ")}`);
  if (!name2 || !model || extra.length) refuse(USAGE7);
  return checked2({ name: name2, model, ...effort === void 0 ? {} : { effort } });
};
var setRole = (section, { name: name2, model, effort }) => {
  const held2 = section[name2];
  const [head, ...tail3] = Array.isArray(held2) ? held2 : [held2];
  const entry2 = isRecord(head) ? head : {};
  const updated = { ...entry2, model, ...effort ? { effort } : {} };
  return { ...section, [name2]: tail3.length ? [updated, ...tail3] : updated };
};
var PRESET_TABLES = PRESETS;
var usePreset = (section, args) => {
  const [preset, ...extra] = args;
  const table2 = preset === void 0 ? void 0 : PRESET_TABLES[preset];
  if (!table2 || extra.length) {
    refuse(`usage: phaseproof roles preset <${Object.keys(PRESETS).join("|")}>`);
  }
  const chosen3 = ROLES.map((name2) => [name2, { ...table2[name2] }]);
  return { ...section, ...Object.fromEntries(chosen3) };
};
var changedRoles = (section, action, args) => {
  if (action === "set") return setRole(section, wantedFrom3(args));
  if (action === "preset") return usePreset(section, args);
  return refuse(EITHER);
};

// src/cli/io/commands/roles.ts
var readConfig2 = (file) => {
  const raw = existsSync29(file) ? readSettings(file, void 0) : {};
  if (!isRecord(raw)) {
    refuse(
      ".phaseproof/config.json cannot be read as a JSON object, so roles were not changed. Run: phaseproof doctor"
    );
  }
  return raw;
};
var roles = (root2, args, { say: say2 }) => {
  const { phase } = requireActive(root2);
  const [action, ...rest2] = args;
  if (action === void 0) return printed(formatRoles(loadRoles(root2).table));
  const file = ppPath(root2, "config.json");
  const raw = readConfig2(file);
  const section = isRecord(raw["roles"]) ? raw["roles"] : {};
  writeJson(file, { ...raw, roles: changedRoles(section, action, rest2) });
  say2(formatRoles(loadRoles(root2).table));
  if (configChanged(root2, phase)) {
    say2(
      `Phase ${phase} was approved with the earlier roles, so code is now closed until the owner approves phase ${phase} again.`
    );
  }
  return DONE;
};

// src/hosts/codex.ts
var phrase = (text) => String(text).replace(/\/phaseproof:(approve|allow|install|uninstall)\b/g, "phaseproof $1").replace(/\/phaseproof:([a-z]+)\b/g, "$$phaseproof-$1").replace(/Use the Read tool to look at them/g, "Ask the owner to look at them").replace(/\bthe Read tool\b/g, "an editor").replace(/the Write or Edit tool/g, "the file tool of the session").replace(/Claude was asked to stop/g, "The agent was asked to stop");

// src/hosts/closed-words.ts
var listOf6 = (files) => {
  const more = files.length > 5 ? ` and ${files.length - 5} more` : "";
  return `${files.slice(0, 5).join(", ")}${more}`;
};
var whatChanged = ({ phase, lockedTests: lockedTests2, simFiles }) => {
  if (lockedTests2.length) {
    return `locked test ${lockedTests2.join(", ")} changed after phase ${phase} was approved. If that was not meant to happen, stop and ask the owner to restore it.`;
  }
  if (simFiles.length) {
    return `${listOf6(simFiles)} under sim/ changed after phase ${phase} was approved with proof required.`;
  }
  return `phase ${phase} scope changed after it was approved.`;
};
var scopeChanged2 = (facts4) => {
  const { phase, isQuick: isQuick2 } = facts4;
  const next2 = isQuick2 ? `The owner runs /phaseproof:approve ${phase} --quick again, or reviews the docs first for a full approval.` : `Get the docs reviewed again, then the owner runs /phaseproof:approve ${phase}.`;
  return `${whatChanged(facts4)} ${next2}`;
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
var unreadable2 = ({ tool }, host) => host !== "codex" && host !== "claude" ? `the path of this ${tool} call could not be read, so it is refused, open or closed. A write whose path cannot be read could be to a file phaseproof guards.` : 'this patch names no file path that can be read, so it is refused. Write it in the plain apply_patch form: "*** Add File: path", "*** Update File: path" (with an optional "*** Move to: path") or "*** Delete File: path".';
var ownerCommand = ({ action }, host) => {
  const how = host === "claude" ? ownerSkill(action) : `\`phaseproof ${action}\` in their own terminal`;
  return `${action} belongs to the owner. Ask them to run ${how}.`;
};
var outsideTouches2 = ({ path, phase, isQuick: isQuick2 }) => {
  const next2 = isQuick2 ? `runs /phaseproof:approve ${phase} --quick again` : `gets the docs reviewed again, then runs /phaseproof:approve ${phase}`;
  return `${path} is not covered by the **Touches:** line in the scope of phase ${phase}, so it is not changed. If this file depends on the change, or the change cannot work without it, stop and tell the owner, who adds it to scope.md and ${next2}.`;
};
var CALL_WORDS = {
  "outside-touches": outsideTouches2,
  "record-command": () => "gate, approval, check and state records belong to the phaseproof script: a command that names them is refused, even one that only reads. Use the Read tool to look at them.",
  "reviews-command": () => "every file in .phaseproof/reviews/ belongs to the phaseproof script here: a command that names that folder is refused. `phaseproof review` prints the verdict and the blockers.",
  "online-command": ({ typed }) => `${typed} belongs to the owner: it sends real requests with real keys. Ask them to type \`phaseproof ${typed}\` in their own terminal.`,
  "owner-command": ownerCommand,
  "too-long": () => "judging this call took too long, so it is refused. Make the command or the patch smaller. If it is an ordinary one, the owner runs /phaseproof:doctor.",
  unreadable: unreadable2,
  "record-file": ({ path }) => `${path} is written by the phaseproof script, not by hand.`,
  "hook-config": ({ path }) => `${path} holds the hook phaseproof installed. The owner changes it with phaseproof uninstall and install, not the agent.`,
  "locked-test": ({ path, phase }) => `${path} is a locked test of phase ${phase}: it was approved with the scope and stays as it is. If it is wrong, stop and tell the owner; they edit it themselves and approve again.`,
  "signed-file": ({ path, phase }) => `${path} is signed with phase ${phase}, which needs proof: the simulation was approved with the scope and stays as it is. If it is wrong, stop and tell the owner; they approve again after the change.`
};
var WORDS5 = { ...CLOSED_WORDS, ...CALL_WORDS };
var sentence = ({ kind, facts: facts4 }, host = "claude") => WORDS5[kind](facts4, host);

// src/cli/io/commands/sim.ts
var USAGE8 = "usage: phaseproof sim init | up | down | status [--calls <api>] | run [--ref base|head] [--before-image <service>=<image>] [scenario...] | compare [--before-image <service>=<image>] [scenario...] | drift | pull-browser [--check]. The owner alone types: sim up --online, sim run --online [scenario...]";
var machine = ({ root: root2, context }) => machineOf(context.engine, root2);
var init2 = ({ root: root2, rest: rest2, context }) => {
  const docker = context.engine.docker(root2, null);
  const closed2 = initSim({ root: root2, docker }, rest2, context.say);
  if (closed2) refuse(sentence(closed2));
};
var up = async (asked2) => {
  const { root: root2, rest: rest2, context } = asked2;
  const online = rest2.length ? {
    online: true,
    rewrite: (await onlineSetup(root2, context.say, context.io)).rewrite
  } : {};
  return simUp(machine(asked2), context.say, online);
};
var STEPS2 = {
  init: init2,
  up,
  down: (asked2) => simDown(machine(asked2), asked2.context.say),
  status: (asked2) => simStatus(machine(asked2), asked2.rest, asked2.context.say),
  run: ({ root: root2, rest: rest2, context: { engine, say: say2, io } }) => simRun(runEnvOf(engine, root2), { args: rest2, out: say2, io }),
  compare: ({ root: root2, rest: rest2, context }) => simCompare(runEnvOf(context.engine, root2), rest2, context.say),
  drift: ({ root: root2, rest: rest2, context }) => simDrift(root2, rest2, context.say),
  "pull-browser": (asked2) => simPullBrowser(machine(asked2), asked2.rest, asked2.context.say)
};
var isWrong = (sub, rest2) => {
  if ((sub === "down" || sub === "drift") && rest2.length) return true;
  return sub === "up" && rest2.length > 0 && (rest2.length > 1 || rest2[0] !== "--online");
};
var refusals2 = [InitRefusal, SimRefusal, DockerError];
var sim = async (root2, args, context) => {
  requireActive(root2);
  const [sub = "", ...rest2] = args;
  const step7 = Object.hasOwn(STEPS2, sub) ? STEPS2[sub] : void 0;
  if (!step7 || isWrong(sub, rest2)) refuse(USAGE8);
  try {
    await step7({ root: root2, rest: rest2, context });
  } catch (error) {
    if (error instanceof Error && refusals2.some((known) => error instanceof known)) {
      refuse(error.message);
    }
    throw error;
  }
  return DONE;
};

// src/stack/format.ts
var MAX_ROWS = 40;
var MAX_SHOWN_EVIDENCE = 12;
var where2 = ({ evidence: evidence2 }) => {
  const shown5 = evidence2.slice(0, MAX_SHOWN_EVIDENCE).map((each) => `${each.file}:${each.line}`).join("  ");
  const more = evidence2.length - MAX_SHOWN_EVIDENCE;
  return more > 0 ? `${shown5}  and ${more} more` : shown5;
};
var rows2 = (list, format) => {
  const shown5 = list.slice(0, MAX_ROWS).map((row2) => format(row2));
  const more = list.length - MAX_ROWS;
  if (more <= 0) return shown5;
  return [...shown5, `  and ${more} more (all of them are in .phaseproof/stack.json)`];
};
var headed2 = (heading3, list, format) => list.length ? [heading3, ...rows2(list, format)] : [];
var entriesOfKind = (all, kind) => {
  const list = all.filter((entry2) => entry2.kind === kind);
  const width = Math.max(0, ...list.slice(0, MAX_ROWS).map((entry2) => entry2.name.length));
  return headed2(kind, list, (entry2) => {
    const strength = entry2.strength === "strong" ? "agreed" : "one source only";
    return `  ${entry2.name.padEnd(width)}  ${entry2.folder}  ${strength}  ${where2(entry2)}`;
  });
};
var packageRow = ({ package: name2, kind, name: key, folder, file, line }) => `  ${name2}  ${kind}: ${key}  ${folder}  ${file}:${line}`;
var problem2 = (unread4) => "more" in unread4 && unread4.more ? `and ${unread4.more} more problems in ${unread4.file}` : `could not read ${unread4.file}: ${"reason" in unread4 ? unread4.reason : void 0}`;
var listsOf = (map) => [
  ...headed2(
    "possible, from env key names only (not dependencies until something else agrees)",
    map.candidates,
    (each) => `  ${each.name}  ${each.folder}  ${each.file}:${each.line}`
  ),
  ...headed2("installed, not used (no import line found)", map.unused, packageRow),
  ...headed2(
    "not checked (a source file that could import them was too large or could not be read)",
    map.notChecked,
    packageRow
  ),
  ...headed2(
    "specs that match no dependency (they may describe this project's own API)",
    map.specs,
    (each) => `  ${each.file}  ${each.title}`
  )
];
var formatStack = (map) => {
  const entries2 = KIND_ORDER.flatMap((kind) => entriesOfKind(map.entries, kind));
  return [
    ...entries2,
    ...map.entries.length ? [] : ["no dependencies found"],
    ...listsOf(map),
    ...rows2(map.unread, problem2),
    ...rows2(map.unrecognised, (file) => `manifest not recognised: ${file}`),
    ...rows2(map.links, (file) => `skipped a link: ${file}`),
    ...map.skipped.length ? [`folders skipped by name: ${map.skipped.join(", ")}`] : []
  ].join("\n");
};

// src/cli/io/commands/stack.ts
var scanned = (root2) => {
  try {
    return scanStack(root2);
  } catch (error) {
    if (error instanceof RootUnreadable) {
      return refuse(`cannot read the project folder ${root2} (${error.message})`);
    }
    const why = error instanceof RangeError ? "an input was too large or too deeply nested to process" : "an unexpected internal error";
    return refuse(`stack scan failed: ${why}`);
  }
};
var stack = (root2, args, { say: say2 }) => {
  if (args.length) refuse("usage: phaseproof stack");
  const found2 = scanned(root2);
  say2(formatStack(found2));
  try {
    writeJson(ppPath(root2, "stack.json"), found2);
  } catch (error) {
    const why = field(error, "code") ?? field(error, "message");
    refuse(`the map above was not saved: cannot write .phaseproof/stack.json (${why})`);
  }
  return DONE;
};

// src/cli/io/commands/status.ts
import { existsSync as existsSync30 } from "node:fs";

// src/cli/status-words.ts
var phaseLine = (phase, folder, size) => {
  const named5 = folder ? ` (${folder.split(/[\\/]/).pop()})` : " (no phase folder yet)";
  return `phase ${phase}${named5}${size === "quick" ? ", approved as quick" : ""}`;
};
var docsLine = (docs, size) => {
  const skipped = `skipped, the owner approved it as quick (${docs.reason})`;
  return `  docs review  ${docs.pass ? "pass" : size === "quick" ? skipped : docs.reason}`;
};
var staleScope3 = (changedSim2) => changedSim2.length ? `stale, ${listed(changedSim2, 3)} changed since approval` : "stale, scope changed since approval";
var part = (used, limit, unit) => limit === null ? `${used} ${unit}` : `${used}/${limit} ${unit}`;
var budgetLine = (budget, used) => {
  const over = overBudget(budget, used) ? ", OVER" : "";
  const lines3 = part(used.lines, budget.lines, "lines");
  return `  budget       ${lines3}, ${part(used.files, budget.files, "files")}${over}`;
};
var hostsLine = (installed2, problems) => {
  const [problem3] = problems;
  const standing2 = problem3 === void 0 ? ", hook in place" : `, NOT IN PLACE: ${problem3}`;
  return `  hosts        ${installed2.join(", ")}${standing2}`;
};

// src/cli/io/commands/status.ts
var approvalState = (root2, phase, isApproved) => {
  if (!isApproved) return "no";
  if (!loadApproval(root2, phase)) return "damaged, the file cannot be read";
  if (scopeChanged(root2, phase)) return staleScope3(changedSim(root2, phase));
  if (configChanged(root2, phase)) return `stale, ${configWhat(root2)} changed since approval`;
  return "yes";
};
var verdictOf5 = (root2, phase, kind) => parseVerdict(readText(reviewFile(root2, phase, kind)));
var hasPassed = (results) => Array.isArray(results) && results.length > 0 && results.every((result) => field(result, "code") === 0);
var standingLines = (root2, phase) => {
  const folder = phaseDir(root2, phase);
  const docs = verdictOf5(root2, phase, "docs");
  const code = verdictOf5(root2, phase, "code");
  const run3 = readJson(runFile(root2, phase), null);
  const isApproved = existsSync30(approvalFile(root2, phase));
  const size = field(readJson(approvalFile(root2, phase), {}), "size");
  const checks = run3 ? hasPassed(field(run3, "results")) ? "pass" : "failing" : "not run";
  return [
    phaseLine(phase, folder, size),
    docsLine(docs, size),
    `  approved     ${approvalState(root2, phase, isApproved)}`,
    `  checks       ${checks}`,
    `  code review  ${code.pass ? "pass" : code.reason}`,
    ...proofRequired(root2, phase) ? [`  proof        ${judgeProof(root2, phase).state}`] : [],
    `  gate         ${existsSync30(gateFile(root2, phase)) ? "passed" : "open"}`
  ];
};
var budgetLines = (root2, phase) => {
  const budget = scopeBudget(root2, phase);
  const approval = readJson(approvalFile(root2, phase), {});
  const base2 = field(approval, "base") ?? field(approval, "head") ?? null;
  const used = budget && base2 ? measure(root2, base2) : null;
  return budget && used ? [budgetLine(budget, used)] : [];
};
var rolesLines = (root2) => {
  const roles2 = loadRoles(root2);
  const custom = roles2.present ? differsFromDefaults(roles2.table) : [];
  return custom.length ? [`  roles        ${custom.map(describeRole).join(", ")}`] : [];
};
var hostsLines = (root2) => {
  const installed2 = installedHosts(root2);
  return installed2.length ? [hostsLine(installed2, hostProblems(root2))] : [];
};
var blockedLines = (block3) => block3 ? [`  BLOCKED      ${field(block3, "reason")}, waiting on the owner`] : [];
var status2 = (root2) => {
  const { phase } = requireActive(root2);
  const standing2 = standingLines(root2, phase);
  const block3 = readJson(blockFile(root2, phase), null);
  const locked = lockedTests(root2, phase);
  return printed(
    [
      ...standing2,
      ...locked.length ? [`  locked tests ${listed(locked, 5)}`] : [],
      ...budgetLines(root2, phase),
      ...rolesLines(root2),
      ...outsideLines(root2, padPhase(phase)),
      ...hostsLines(root2),
      ...blockedLines(block3)
    ].join("\n")
  );
};

// src/cli/io/commands/uninstall.ts
var uninstall = (root2, args, { say: say2 }) => {
  requireActive(root2);
  const host = hostNamed(args, "uninstall");
  asRefusal(() => uninstallHost(root2, host, say2));
  return DONE;
};

// src/cli/affected-words.ts
var AFFECTED_USAGE = "usage: phaseproof affected [base] [--all]";
var SHOWN3 = 10;
var affectedArgs = (args) => {
  const bases = args.filter((arg) => arg !== "--all");
  if (bases.length > 1 || bases.some((arg) => arg.startsWith("-"))) return null;
  return { base: bases[0] ?? null, all: args.includes("--all") };
};
var sinceWords = ({ from, commit }, given) => ({
  given: printable(given ?? ""),
  approval: "the commit this phase started on",
  branch: `commit ${commit.slice(0, 12)}, the last one shared with the default branch`,
  head: "the last commit"
})[from];
var NO_GIT3 = {
  "no-repository": 'this folder is not a git repository, so there is nothing to compare your changes with. Run this inside a git repository, or make one with "git init" and commit once.',
  "no-work-tree": "there are no checked-out files here (this is a bare repository, or the inside of .git), so there is nothing to compare. Run this in a folder where the files are checked out.",
  "no-program": "git is not installed, or is not on PATH, so nothing can be compared. Install git and run this again."
};
var affectedRefusal = (failure2, given) => {
  if (failure2.reason === "git-failed") {
    const { why, fix } = whatFailed(failure2.error);
    return `nothing was listed, because ${why}. ${fix}, then run this again.`;
  }
  if (failure2.reason === "no-git") return NO_GIT3[failure2.cause];
  return {
    "no-commit": "there is no commit yet, so there is nothing to compare your changes with. Commit once, make your change, and run this again.",
    "no-base": `git has no commit called "${printable(given ?? "")}". Run "git log --oneline" to see the ones there are, or leave it out.`,
    "approval-base": 'the commit this phase started on is not in this repository. Name another one at the end of the command; "git log --oneline" shows the ones there are.'
  }[failure2.reason];
};
var entryLine = ({ path, line, names: names2 }) => `- ${printable(path)}:${line}  ${names2.join(", ")}`;
var moreWords = (count3) => `${count3} more. Add --all to see them all.`;
var startWords = (startsAt) => startsAt === null ? [] : [`Paths start at ${printable(startsAt)}, not at the folder you are in.`];
var LEADS = "These are leads, found by name: open each one and check that it still works. A file that depends on the change in another way is not here.";
var listLines = (entries2, all) => {
  const shown5 = all ? entries2 : entries2.slice(0, SHOWN3);
  const more = entries2.length - shown5.length;
  return [...shown5.map(entryLine), ...more ? [moreWords(more)] : []];
};
var nothingChanged = (isBelowTop2, since) => `Nothing ${isBelowTop2 ? "in this project " : ""}changed since ${since}`;
var LAST_COMMIT = {
  there: "To check your last commit, run this again with HEAD~1 at the end.",
  shallow: 'This is a shallow clone, which does not hold the commit before the last one. To check your last commit, run "git fetch --deepen=1", then run this again with HEAD~1 at the end.',
  only: "There is no HEAD~1 yet, because this is the first commit. Make your change, then run this again."
};
var SHOWN_COMMON = 5;
var commonWords = (common) => {
  if (common.length === 0) return [];
  const more = common.length - SHOWN_COMMON;
  const names2 = common.slice(0, SHOWN_COMMON).join(", ");
  return [
    `Not listed, because more than 30 unchanged files use them: ${names2}${more > 0 ? ` and ${more} more` : ""}. If you changed what one of them does, search the code for it.`
  ];
};
var unchangedWords = (since, { isBelowTop: isBelowTop2, lastCommit }) => `${nothingChanged(isBelowTop2, since)}, so there is nothing to check. ${LAST_COMMIT[lastCommit]}`;
var affectedReport = (listing2) => {
  const { since, asked: asked2, changed: changed3, entries: entries2, common, startsAt, isBelowTop: isBelowTop2, lastCommit } = listing2;
  const compared3 = sinceWords(since, asked2.base);
  if (changed3 === 0) return unchangedWords(compared3, { isBelowTop: isBelowTop2, lastCommit });
  if (entries2.length === 0) {
    return [
      `No unchanged file uses a ${common.length ? "rare " : ""}name from what changed since ${compared3}.`,
      ...commonWords(common),
      "That does not prove nothing depends on it, because files are found by name only. If you changed an id, a format or a field, search the code for what reads it."
    ].join("\n");
  }
  return [
    ...startWords(startsAt),
    `Files you did not change that use names from what changed since ${compared3}:`,
    ...listLines(entries2, asked2.all),
    LEADS
  ].join("\n");
};

// src/cli/dependent-words.ts
var useOf = ({ line, names: names2, isGone }) => {
  if (isGone) return "  no longer there";
  return line === null ? "" : `:${line}  ${names2.join(", ")}`;
};
var listedLine = (entry2) => `- [${entry2.id}] ${printable(entry2.path)}${useOf(entry2)}`;
var outsideLine = ({ id, path, kind }) => `- [${id}] ${printable(path)}  ${kind}`;
var group2 = (title, lines3) => lines3.length ? [title, ...lines3] : [];
var restLines = ({ more }, all) => {
  if (!all) return more.length ? [moreWords(more.length)] : [];
  return more.map(entryLine);
};
var groupLines = (dependents, since, all) => {
  const { named: named5, found: found2, outside: outside3 } = dependents;
  return [
    ...group2("Files that **Used by:** names:", named5.map(listedLine)),
    ...group2(`Other files you did not change that use names from what changed since ${since}:`, [
      ...found2.map(listedLine),
      ...restLines(dependents, all)
    ]),
    ...group2(`Files changed outside **Touches:** since ${since}:`, outside3.map(outsideLine)),
    ...found2.length ? [LEADS] : []
  ];
};
var namedReport = ({ why, dependents }) => {
  const first2 = `The changed files were not compared, because ${notCompared2(why)}.`;
  const lines3 = groupLines(dependents, "", false);
  return [first2, ...lines3.length ? lines3 : ["**Used by:** names no file to check."]].join("\n");
};
var comparedReport = (compared3, asked2) => {
  const { since, changed: changed3, isBelowTop: isBelowTop2, common, dependents } = compared3;
  const words = sinceWords(since, asked2.base);
  const lines3 = groupLines(dependents, words, asked2.all);
  const nothing2 = changed3 === 0 ? [`${nothingChanged(isBelowTop2, words)}.`] : [];
  const unlisted = dependents.found.length ? [] : commonWords(common);
  if (lines3.length) return [...nothing2, ...lines3, ...unlisted].join("\n");
  const where3 = isBelowTop2 ? " in this project" : "";
  return [...nothing2, `No file to check${where3} since ${words}.`, ...unlisted].join("\n");
};
var dependentsReport = ({ phased, asked: asked2, startsAt }) => {
  const report5 = phased.state === "compared" ? comparedReport(phased, asked2) : namedReport(phased);
  return [...startWords(startsAt), report5].join("\n");
};

// src/cli/io/commands/affected.ts
var startOf = (top2, folder) => toProjectPath(top2, folder) === null ? null : top2;
var inPhase = (approval, { folder, asked: asked2, found: found2 }) => {
  const phased = phaseDependents({ root: rootOf(folder), approval }, found2);
  if (phased.state === "failed") {
    return refuse(affectedRefusal({ reason: "git-failed", error: phased.error }, asked2.base));
  }
  const startsAt = startOf(rootOf(folder), folder);
  return printed(dependentsReport({ phased, asked: asked2, startsAt }));
};
var affected = (root2, args, { folder = root2 }) => {
  const asked2 = affectedArgs(args) ?? refuse(AFFECTED_USAGE);
  const found2 = listAffected(folder, asked2.base);
  if (!found2.ok && found2.reason === "no-base") return refuse(affectedRefusal(found2, asked2.base));
  const approval = approvalWithLines(folder);
  if (approval) return inPhase(approval, { folder, asked: asked2, found: found2 });
  if (!found2.ok) return refuse(affectedRefusal(found2, asked2.base));
  const { root: top2, base: base2, changes: changes2, entries: entries2, common, isBelowTop: isBelowTop2, lastCommit } = found2;
  const startsAt = startOf(top2, folder);
  const listing2 = { since: base2, asked: asked2, changed: changes2.length, entries: entries2, common, startsAt };
  return printed(affectedReport({ ...listing2, isBelowTop: isBelowTop2, lastCommit }));
};

// src/unnoticed/output.ts
import { stripVTControlCharacters } from "node:util";
var LOAD = [
  /\bSyntaxError\b(?!.*\bJSON\b)/,
  /\bERR_(?:MODULE_NOT_FOUND|REQUIRE_\w+|UNSUPPORTED_DIR_IMPORT|PACKAGE_PATH_NOT_EXPORTED)\b/,
  /\bERR_(?:UNKNOWN_FILE_EXTENSION|(?:INVALID|UNSUPPORTED)_TYPESCRIPT_SYNTAX)\b/,
  /Cannot find (?:module|package)\b/,
  /does not provide an export named|Named export .* not found|Class extends value/,
  /Failed to (?:parse source|load url|resolve import|resolve entry)/,
  /Transform failed|TransformError|\[PARSE_ERROR\]|Parse failed|Build failed with \d+ error/,
  /(?:✘|\bX) \[ERROR\]|\berror TS\d+|\bTypeCheckError\b|Unable to compile TypeScript/,
  /Test suite failed to run|Failed Suites \d+/
];
var COVERAGE = [
  /Coverage for \S+ \([\d.]+%\) does not meet/,
  /Uncovered \S+ \(\d+\) exceed/,
  /coverage threshold for .* not met/,
  /% \w+ coverage does not meet threshold/
];
var FAILED = [
  /^(?:#|ℹ) (?:fail|cancelled) [1-9]/,
  /^not ok /,
  /\b(?:Tests|Test Files|Test Suites):?\s+\d+ failed/,
  /^FAIL\s|^● (?!Console)|^[✖×✕] /,
  /\bErrors\s+\d+ error|Unhandled (?:Errors?|Rejection)/,
  /^(?:Uncaught )?(?:[A-Z]\w*)?Error\b|\bERR_ASSERTION\b|^Node\.js v\d/
];
var SKIPPED = /^(?:#|ℹ) skipped [1-9]|\bTests:?\s.*\b[1-9]\d* skipped/m;
var linesOf2 = (output2) => stripVTControlCharacters(output2).split(/\r\n|\n|\r/).map((line) => line.replace(/\bduration_ms:? [\d.]+|\b[\d.]+ ?m?s\b/g, "").trim()).filter((line) => line !== "");
var hasSkippedTests = (output2) => SKIPPED.test(linesOf2(output2).join("\n"));
var matching4 = (lines3, patterns) => lines3.find((line) => patterns.some((pattern2) => pattern2.test(line)));
var freshLines2 = (output2, noise) => linesOf2(output2).filter((line) => !noise.has(line));
var hasPassed2 = ({ code, isLate, output: output2 }, noise) => {
  if (isLate) return false;
  if (code === 0) return true;
  const fresh = freshLines2(output2, noise);
  return matching4(linesOf2(output2), COVERAGE) !== void 0 && matching4(fresh, LOAD) === void 0 && matching4(fresh, FAILED) === void 0;
};
var NOT_CALLABLE = /([#\p{ID_Continue}$]+)[)\]'"]* is not a (?:function|constructor)/u;
var failureOf3 = (output2, noise, changed3) => {
  const fresh = freshLines2(output2, noise);
  const load3 = matching4(
    fresh.filter((line) => !line.startsWith("throw ")),
    LOAD
  ) ?? matching4(fresh, LOAD);
  if (load3 !== void 0) return { kind: "load", line: load3 };
  const name2 = fresh.find((line) => {
    const called2 = NOT_CALLABLE.exec(line)?.[1];
    return /\bReferenceError\b/.test(line) || called2 !== void 0 && changed3.has(called2);
  });
  return name2 === void 0 ? null : { kind: "name", line: name2 };
};

// src/unnoticed/bench.ts
var HANG_TIMES = 3;
var firstRun = async (bench, command3, limits) => {
  const started = bench.now();
  const run3 = await bench.run(command3, /* @__PURE__ */ new Map(), limits.firstMs);
  return { ms: bench.now() - started, run: run3 };
};
var refusalOf = (run3) => {
  if (run3.isLate) return { reason: "tests-late", output: run3.output };
  return hasPassed2(run3, /* @__PURE__ */ new Set()) ? null : { reason: "tests-fail", output: run3.output };
};
var tryUnchanged = async (bench, command3, limits) => {
  bench.say("running the tests with nothing undone, 1 of 2");
  const one = await firstRun(bench, command3, limits);
  const early = refusalOf(one.run);
  if (early) return early;
  bench.say("running the tests with nothing undone, 2 of 2");
  const two = await firstRun(bench, command3, limits);
  const late = refusalOf(two.run);
  if (late) return late;
  const output2 = `${one.run.output}
${two.run.output}`;
  const limitMs = Math.max(limits.leastMs, HANG_TIMES * Math.max(one.ms, two.ms));
  return { command: command3, noise: new Set(linesOf2(output2)), limitMs, output: output2 };
};
var isOver3 = (bench, { deadline }) => bench.now() >= deadline;
var timedRun = async ({ bench, limits, command: command3 }, versions) => {
  const left = limits.deadline - bench.now();
  if (left <= 0) return null;
  const run3 = await bench.run(command3.command, versions, Math.min(command3.limitMs, left));
  return run3.isLate && left < command3.limitMs ? null : run3;
};

// src/unnoticed/judge.ts
var inconclusive = (why) => ({ result: "inconclusive", why });
var judgeRun = (run3, change2, { file, part: part2, noise }) => {
  if (run3.isLate) return inconclusive({ kind: "did-not-finish" });
  if (hasPassed2(run3, noise)) return { result: "unnoticed" };
  const why = failureOf3(run3.output, noise, change2.names) ?? change2.missing(file, part2);
  return why ? inconclusive(why) : { result: "noticed" };
};

// src/unnoticed/parts.ts
var undo = (current, parts) => {
  const inOrder2 = [...parts].sort((left, right) => left.start - right.start);
  const kept2 = inOrder2.map(
    (part2, at4) => current.slice(inOrder2[at4 - 1]?.end ?? 0, part2.start) + part2.replacement
  );
  return kept2.join("") + current.slice(inOrder2.at(-1)?.end ?? 0);
};
var linesWithEnds = (text) => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
var isConverted = (base2, current, hunks) => {
  if (base2.includes("\r")) return false;
  const changed3 = new Set(
    hunks.flatMap(({ at: at4, count: count3 }) => Array.from({ length: count3 }, (_, index) => at4 + index))
  );
  return linesWithEnds(current).some((line, at4) => !changed3.has(at4 + 1) && line.endsWith("\r\n"));
};
var fileOf2 = (base2, current, hunks) => {
  const lines3 = linesWithEnds(current);
  const offsets = lines3.reduce(
    (found2, line) => {
      found2.push((found2.at(-1) ?? 0) + line.length);
      return found2;
    },
    [0]
  );
  const kept2 = linesWithEnds(base2);
  const before = isConverted(base2, current, hunks) ? kept2.map((line) => line.replace(/\n$/, "\r\n")) : kept2;
  return { lines: lines3, before, offset: (line) => offsets[line - 1] ?? current.length };
};
var trimmed = (file, hunk) => {
  const removed = file.before[hunk.oldAt - 1] ?? "";
  const added2 = file.lines[hunk.at - 1] ?? "";
  const isSame4 = added2 === `${removed}
` || added2 === `${removed}\r
`;
  if (hunk.oldCount !== 1 || hunk.count < 2 || removed.endsWith("\n") || !isSame4) return hunk;
  return { oldAt: hunk.oldAt, oldCount: 0, at: hunk.at + 1, count: hunk.count - 1 };
};
var replaced = (file, { oldAt, oldCount, at: at4, count: count3 }) => {
  const from = count3 === 0 ? at4 + 1 : at4;
  return {
    line: Math.max(at4, 1),
    endLine: Math.max(at4 + count3 - 1, at4, 1),
    start: file.offset(from),
    end: file.offset(from + count3),
    replacement: file.before.slice(oldAt - 1, oldAt - 1 + oldCount).join(""),
    kind: "lines"
  };
};
var added = (file, from, to) => {
  const lines3 = file.lines.slice(from - 1, to - 1);
  const first2 = lines3.findIndex((line) => line.trim() !== "");
  if (first2 < 0) return [];
  const span = { start: file.offset(from), end: file.offset(to), replacement: "" };
  return [{ ...span, line: from + first2, endLine: to - 1, kind: "lines" }];
};
var emptied = ({ line, endLine, start: start4, end, empty }) => ({
  line,
  endLine,
  start: start4,
  end,
  replacement: empty,
  kind: "emptied"
});
var split2 = (file, { at: at4, count: count3 }, functions) => {
  const last = at4 + count3 - 1;
  const inside2 = functions.filter(({ line, endLine }) => line >= at4 && endLine <= last);
  const between2 = inside2.flatMap((named5, index) => [
    ...added(file, (inside2[index - 1]?.endLine ?? at4 - 1) + 1, named5.line),
    emptied(named5)
  ]);
  return [...between2, ...added(file, (inside2.at(-1)?.endLine ?? at4 - 1) + 1, last + 1)];
};
var partsOf = ({ base: base2, current, hunks, functions }) => {
  const file = fileOf2(base2, current, hunks);
  return hunks.map((hunk) => trimmed(file, hunk)).flatMap(
    (hunk) => hunk.oldCount === 0 ? split2(file, hunk, functions) : [replaced(file, hunk)]
  );
};

// src/unnoticed/looks.ts
var BROKEN = ")]} broken on purpose\n";
var breakEach = async (stage, files) => {
  const withParts = files.filter(({ parts }) => parts.length > 0);
  const found2 = /* @__PURE__ */ new Map();
  for (const [at4, file] of withParts.entries()) {
    if (isOver3(stage.bench, stage.limits)) break;
    stage.bench.say(`breaking file ${at4 + 1} of ${withParts.length} on purpose`);
    const run3 = await timedRun(stage, /* @__PURE__ */ new Map([[file.path, `${BROKEN}${file.current}`]]));
    if (run3) found2.set(file, !hasPassed2(run3, stage.command.noise));
  }
  return found2;
};
var undoneAtOnce = (files, loaded, partsOf2) => new Map(
  files.flatMap((file) => {
    const isRead = loaded.get(file) ?? file.parts.length === 0;
    const parts = isRead ? [...partsOf2(file), ...file.leftOut] : [];
    return parts.length === 0 ? [] : [[file.path, undo(file.current, parts)]];
  })
);
var passesWithout = async (stage, files, loaded) => {
  if (![...loaded.values()].includes(true)) return false;
  stage.bench.say("undoing all of the change at once");
  const run3 = await timedRun(
    stage,
    undoneAtOnce(files, loaded, (file) => file.parts)
  );
  return run3 !== null && hasPassed2(run3, stage.command.noise);
};
var tryPart = async (stage, file, part2) => {
  const text = undo(file.current, [part2]);
  if (isOver3(stage.bench, stage.limits)) return null;
  if (await stage.bench.breaksSyntax(file.path, text)) {
    return { result: "inconclusive", why: { kind: "syntax" } };
  }
  const run3 = await timedRun(stage, /* @__PURE__ */ new Map([[file.path, text]]));
  return run3 && judgeRun(run3, stage.change, { file, part: part2, noise: stage.command.noise });
};
var answerFor = async (stage, { loaded, isAllPassing }, [file, part2]) => {
  const isRead = loaded.get(file);
  if (isRead === false) return { result: "not-loaded" };
  if (isRead === void 0) return { result: "not-tried" };
  if (isAllPassing) return { result: "unnoticed" };
  return await tryPart(stage, file, part2) ?? { result: "not-tried" };
};
var firstLook = async (stage, files) => {
  const loaded = await breakEach(stage, files);
  const isAllPassing = await passesWithout(stage, files, loaded);
  const pairs2 = files.flatMap((file) => file.parts.map((part2) => [file, part2]));
  const toTry = isAllPassing ? 0 : pairs2.filter(([file]) => loaded.get(file) === true).length;
  const tried3 = [];
  const started = [];
  for (const pair of pairs2) {
    if (!isAllPassing && loaded.get(pair[0]) === true) {
      started.push(pair);
      stage.bench.say(`undoing part ${started.length} of ${toTry}`);
    }
    const answer5 = await answerFor(stage, { loaded, isAllPassing }, pair);
    tried3.push({ file: pair[0], part: pair[1], answer: answer5, isQuickOnly: false });
  }
  return { tried: tried3, loaded, isAllPassing };
};

// src/unnoticed/entries.ts
var nameEntry = (name2) => `name ${name2}`;
var starEntry = (path) => `all of ${path}`;
var formEntry = (form) => `form ${form}`;
var wordEntries = (tokens) => tokens.flatMap(
  ({ text }) => (text.match(/(?<![\p{ID_Continue}$])#?[\p{ID_Start}_$][\p{ID_Continue}$]*/gu) ?? []).map(
    nameEntry
  )
);

// src/unnoticed/words.ts
var MAX_HEAD = 300;
var STATEMENTS = new Set(
  "const let var function class export import type interface".split(" ")
);

// src/unnoticed/types.ts
var MAX_ALIAS = 2e3;
var BEFORE_OBJECT = new Set(
  "= ( [ , : ? || && ?? ... return default".split(" ")
);
var mayBeObject = ({ tokens }, at4) => BEFORE_OBJECT.has(tokens[at4 - 1]?.text ?? "");
var textAt = ({ tokens }, at4) => tokens[at4]?.text ?? "";
var angles = (text) => {
  if (text === "<") return 1;
  return text === ">" ? -1 : 0;
};
var markAfter = ({ tokens }, from, marks2) => {
  const levels = [0];
  for (const [index, { text }] of tokens.slice(from, from + MAX_HEAD).entries()) {
    const level = levels.at(-1) ?? 0;
    if (level <= 0 && marks2.includes(text)) return from + index;
    levels.push(level + angles(text));
  }
  return -1;
};
var isStatementStart = (token) => token?.text === ";" || Boolean(token?.isAfterNewline && STATEMENTS.has(token.text));
var ofAlias = (nesting, keyword) => {
  const equals = markAfter(nesting, keyword + 2, ["=", ";"]);
  if (nesting.tokens[equals]?.text !== "=") return [];
  const rest2 = nesting.tokens.slice(equals + 1, equals + MAX_ALIAS);
  const end = rest2.findIndex(
    (token, index) => nesting.parents[equals + 1 + index] === nesting.parents[keyword] && isStatementStart(token)
  );
  return rest2.slice(0, end < 0 ? rest2.length : end).flatMap(({ text }, index) => text === "{" ? [equals + 1 + index] : []);
};
var ofInterface = (nesting, keyword) => {
  const brace = markAfter(nesting, keyword + 2, ["{", ";"]);
  return nesting.tokens[brace]?.text === "{" ? [brace] : [];
};
var READERS2 = /* @__PURE__ */ new Map([
  ["type", ofAlias],
  ["interface", ofInterface]
]);
var ofKeyword = (nesting, at4) => {
  const read3 = READERS2.get(textAt(nesting, at4));
  return read3 && nesting.tokens[at4 + 1]?.kind === "word" ? read3(nesting, at4) : [];
};
var OPENERS = /* @__PURE__ */ new Set(["(", "[", "{"]);
var DECLARES2 = /* @__PURE__ */ new Set(["const", "let", "var"]);
var afterPattern = (nesting, closer, isInParentheses) => {
  const opener = nesting.partners.get(closer) ?? 0;
  return isInParentheses || DECLARES2.has(textAt(nesting, opener - 1));
};
var isParameter = (nesting, at4) => {
  const [before, named5] = [textAt(nesting, at4 - 3), textAt(nesting, at4 - 2)];
  const isInParentheses = textAt(nesting, nesting.parents[at4] ?? -1) === "(";
  if (named5 === "}" || named5 === "]") return afterPattern(nesting, at4 - 2, isInParentheses);
  return isInParentheses && (before === "(" || before === ",");
};
var isAnnotation = (nesting, at4) => {
  if (textAt(nesting, at4 - 1) !== ":") return false;
  const isNamed = textAt(nesting, at4 - 2) === "?" || DECLARES2.has(textAt(nesting, at4 - 3));
  return isNamed || isParameter(nesting, at4);
};
var withSemicolon = (nesting) => new Set(
  nesting.parents.filter(
    (parent, at4) => nesting.tokens[at4]?.text === ";" && mayBeObject(nesting, parent)
  )
);
var typeBraces = (nesting) => {
  const named5 = new Set(nesting.tokens.flatMap((_, at4) => ofKeyword(nesting, at4)));
  const split3 = withSemicolon(nesting);
  const found2 = /* @__PURE__ */ new Set();
  for (const [at4, { text }] of nesting.tokens.entries()) {
    if (!OPENERS.has(text)) continue;
    const isOwn = named5.has(at4) || split3.has(at4) || isAnnotation(nesting, at4);
    if (isOwn || found2.has(nesting.parents[at4] ?? -1)) found2.add(at4);
  }
  return found2;
};

// src/unnoticed/shape.ts
var OPENERS2 = /* @__PURE__ */ new Set(["(", "[", "{"]);
var CLOSERS3 = /* @__PURE__ */ new Set([")", "]", "}"]);
var past = (shape, at4) => OPENERS2.has(shape.text(at4)) ? shape.partner(at4) + 1 : at4 + 1;
var pairsOf = (tokens) => {
  const partners = /* @__PURE__ */ new Map();
  const open2 = [];
  const parents = tokens.map(({ kind, text }, at4) => {
    const isPunct = kind === "punct";
    if (isPunct && CLOSERS3.has(text)) {
      const opener = open2.pop() ?? -1;
      partners.set(opener, at4);
      partners.set(at4, opener);
    }
    const parent = open2.at(-1) ?? -1;
    if (isPunct && OPENERS2.has(text)) open2.push(at4);
    return parent;
  });
  return { partners, parents };
};
var angles2 = (text) => {
  if (text === "<") return 1;
  return text === ">" ? -1 : 0;
};
var mayBeClass = (token) => token?.kind === "word" || token?.text === "{" || token?.text === "<";
var inHead = (text, { level, isExtending }) => ({
  level: level + angles2(text),
  isExtending: isExtending || level <= 0 && text === "extends"
});
var classHead = ({ tokens, parents }, from) => {
  if (!mayBeClass(tokens[from + 1])) return null;
  const opens = [{ level: 0, isExtending: false }];
  for (const [index, { text }] of tokens.slice(from + 1, from + MAX_HEAD).entries()) {
    const at4 = from + 1 + index;
    if (parents[at4] !== parents[from]) continue;
    const open2 = opens.at(-1) ?? { level: 0, isExtending: false };
    if (open2.level <= 0 && text === "{") {
      return [at4, open2.isExtending];
    }
    opens.push(inHead(text, open2));
  }
  return null;
};
var classesOf = (nesting) => new Map(
  nesting.tokens.flatMap(({ text }, at4) => {
    const head = text === "class" ? classHead(nesting, at4) : null;
    return head ? [head] : [];
  })
);
var shapeOf = (tokens) => {
  const pairs2 = pairsOf(tokens);
  const nesting = { tokens, ...pairs2 };
  const classes = classesOf(nesting);
  const types = typeBraces(nesting);
  const text = (at4) => tokens[at4]?.text ?? "";
  const brace = (at4) => {
    if (classes.has(at4)) return "class";
    if (types.has(at4)) return "type";
    return mayBeObject(nesting, at4) ? "object" : "block";
  };
  return {
    tokens,
    text,
    partner: (at4) => pairs2.partners.get(at4) ?? -1,
    parent: (at4) => pairs2.parents[at4] ?? -1,
    brace,
    isDerived: (at4) => classes.get(at4) ?? false
  };
};

// src/unnoticed/ends.ts
var STOPS = /* @__PURE__ */ new Set([";", ",", ")", "]", "}"]);
var GOES_ON = new Set(
  ". ?. ( [ + - * / % ? : && || ?? = == === != !== < > & | ^ += -= => in instanceof as satisfies".split(" ")
);
var NEEDS_MORE = /* @__PURE__ */ new Set(["new", "await", "typeof", "void", "delete"]);
var canEnd = (token) => token !== void 0 && (token.kind !== "punct" || [")", "]", "}", "++", "--"].includes(token.text)) && !NEEDS_MORE.has(token.text);
var startsNewStatement = (shape, at4) => {
  const token = shape.tokens[at4];
  if (!token?.isAfterNewline) return false;
  const isAfterType = shape.text(at4 - 1) === ">" && STATEMENTS.has(token.text);
  if (!isAfterType && !canEnd(shape.tokens[at4 - 1])) return false;
  return !GOES_ON.has(token.text) && !token.text.startsWith("`");
};
var angle = (text) => {
  if (text === "<") return 1;
  return text === ">" ? -1 : 0;
};
var LOST2 = "lost";
var isOverBefore = (shape, at4, isCut) => startsNewStatement(shape, at4) || (isCut?.(shape, at4) ?? false);
var stepAt = (shape, { from, at: at4, level, isCut }) => {
  if (at4 > from && isOverBefore(shape, at4, isCut)) return "over";
  const text = shape.text(at4);
  if (text === "," && level > 0) return LOST2;
  return at4 >= shape.tokens.length || STOPS.has(text) ? "over" : "on";
};
var expressionEnd = (shape, from, isCut) => {
  if (shape.tokens[from]?.isElement) return null;
  const levels = [0];
  const visit2 = [from];
  for (const at4 of visit2) {
    const level = levels.at(-1) ?? 0;
    const step7 = stepAt(shape, { from, at: at4, level, isCut });
    if (step7 !== "on") return step7 === LOST2 ? null : at4 - 1;
    levels.push(level + angle(shape.text(at4)));
    visit2.push(past(shape, at4));
  }
  return null;
};
var IN_TYPE = new Set(
  ": < , | & ( [ => extends is keyof ? typeof".split(" ")
);
var opensBody = (text, before) => text === "{" && !IN_TYPE.has(before);
var NOT_IN_TYPE = /* @__PURE__ */ new Set(["", ";", ")", "]", "}", "="]);
var afterType = (shape, { from, isEnd: isEnd2 }) => {
  const visit2 = [from];
  for (const at4 of visit2) {
    const text = shape.text(at4);
    if (isEnd2(text, shape.text(at4 - 1))) return at4;
    if (NOT_IN_TYPE.has(text) || visit2.length > MAX_HEAD) return null;
    visit2.push(past(shape, at4));
  }
  return null;
};
var afterGenerics = (shape, from) => {
  if (shape.text(from) !== "<") return from;
  const levels = [0];
  const head = shape.tokens.slice(from, from + MAX_HEAD);
  for (const [index, { text }] of head.entries()) {
    const level = (levels.at(-1) ?? 0) + angle(text);
    if (level === 0) return from + index + 1;
    levels.push(level);
  }
  return from;
};

// src/unnoticed/statement-end.ts
var STOPS2 = /* @__PURE__ */ new Set([";", ")", "]", "}"]);
var statementEnd = (shape, from) => {
  const visit2 = [from];
  for (const at4 of visit2) {
    const isOver5 = at4 > from && startsNewStatement(shape, at4);
    if (at4 >= shape.tokens.length || STOPS2.has(shape.text(at4)) || isOver5) return at4 - 1;
    visit2.push(past(shape, at4));
  }
  return shape.tokens.length - 1;
};

// src/unnoticed/bodies.ts
var blockAt = (shape, from) => ({
  from,
  to: shape.partner(from),
  isBlock: true
});
var bodyAfterParams = (shape, open2) => {
  if (shape.text(open2) !== "(") return null;
  const after = shape.partner(open2) + 1;
  if (shape.text(after) === "{") return blockAt(shape, after);
  if (shape.text(after) !== ":") return null;
  const brace = afterType(shape, { from: after + 1, isEnd: opensBody });
  return brace === null ? null : blockAt(shape, brace);
};
var bodyOfFunction = (shape, keyword) => {
  const star = shape.text(keyword + 1) === "*" ? keyword + 2 : keyword + 1;
  const name2 = shape.tokens[star]?.kind === "word" ? star + 1 : star;
  return bodyAfterParams(shape, afterGenerics(shape, name2));
};
var bodyOfArrow = (shape, arrow, isCut) => {
  const from = arrow + 1;
  if (shape.text(from) === "{") return blockAt(shape, from);
  const to = expressionEnd(shape, from, isCut);
  return to === null || to < from ? null : { from, to, isBlock: false };
};
var arrowAfter = (shape, from) => {
  const head = afterGenerics(shape, from);
  if (shape.text(head) !== "(") {
    return shape.tokens[head]?.kind === "word" && shape.text(head + 1) === "=>" ? head + 1 : null;
  }
  const after = shape.partner(head) + 1;
  if (shape.text(after) === "=>") return after;
  if (shape.text(after) !== ":") return null;
  return afterType(shape, { from: after + 1, isEnd: (text) => text === "=>" });
};
var isUsedFurther = (shape, to) => [".", "?.", "("].includes(shape.text(to + 1)) || shape.text(to + 1) === "[" && !shape.tokens[to + 1]?.isAfterNewline;
var bodyOfValue = (shape, from) => {
  const isAsync = shape.text(from) === "async" && shape.text(from + 1) !== "=>";
  const start4 = isAsync ? from + 1 : from;
  const arrow = shape.text(start4) === "function" ? null : arrowAfter(shape, start4);
  if (arrow !== null) return bodyOfArrow(shape, arrow);
  const body = shape.text(start4) === "function" ? bodyOfFunction(shape, start4) : null;
  return body && !isUsedFurther(shape, body.to) ? body : null;
};

// src/unnoticed/object-keys.ts
var MODIFIERS = /* @__PURE__ */ new Set(["get", "set", "async", "*", "static"]);
var ENDS_KEY = /* @__PURE__ */ new Set([":", ",", "(", "}", "="]);
var members = (shape, open2) => {
  const close3 = shape.partner(open2);
  const visit2 = [open2 + 1];
  const found2 = open2 + 1 < close3 ? [open2 + 1] : [];
  for (const at4 of visit2) {
    if (at4 >= close3) break;
    if (shape.text(at4) === "," && at4 + 1 < close3) found2.push(at4 + 1);
    visit2.push(past(shape, at4));
  }
  return found2;
};
var keyAt = (shape, first2) => MODIFIERS.has(shape.text(first2)) && !ENDS_KEY.has(shape.text(first2 + 1)) ? keyAt(shape, first2 + 1) : first2;
var objectEntries = (shape, open2) => {
  const keys = members(shape, open2).map((first2) => keyAt(shape, first2));
  const isHidden2 = keys.some((key) => ["...", "["].includes(shape.text(key)));
  const names2 = isHidden2 ? wordEntries(shape.tokens.slice(open2, shape.partner(open2))) : keys.map((key) => nameEntry(shape.text(key).replace(/^(["'])(.*)\1$/, "$2")));
  return [formEntry("object"), ...names2];
};

// src/unnoticed/values.ts
var MAX_NAMES = 5;
var LITERAL2 = /^(?:["'`\d/]|(?:true|false|null|undefined)$)/;
var isLiteral = (shape, { from, to }) => {
  const start4 = ["-", "!"].includes(shape.text(from)) ? from + 1 : from;
  return start4 === to && LITERAL2.test(shape.text(start4));
};
var isFunctionOrClass = (shape, { from }) => shape.text(from) === "class" || bodyOfValue(shape, from) !== null;
var isProperty = (shape, { from, to }) => {
  const head = shape.text(from) === "require" ? shape.partner(from + 1) + 1 : from + 1;
  const isNamed = shape.text(to - 1) === "." || shape.text(to) === "]";
  const chain = shape.tokens.slice(head, to + 1);
  return isNamed && head <= to && chain.every(({ text }) => !["(", "=", "+"].includes(text));
};
var requiredPath = (shape, { from, to }) => {
  const isCall3 = shape.text(from) === "require" && shape.text(from + 1) === "(";
  return isCall3 && shape.partner(from + 1) === to ? shape.text(from + 2).slice(1, -1) : null;
};
var other = (shape, { from, to }) => [
  formEntry("other"),
  ...wordEntries(shape.tokens.slice(from, to + 1))
];
var filled2 = (shape, name2) => shape.tokens.flatMap(({ text }, at4) => {
  if (text !== name2 || shape.text(at4 - 1) === ".") return [];
  if (shape.text(at4 - 1) === "(" && shape.text(at4 - 3) === ".") {
    const open2 = at4 - 1;
    return other(shape, { from: open2, to: shape.partner(open2), depth: 0 });
  }
  const isWrite = shape.text(at4 + 1) === "." && shape.text(at4 + 3) === "=";
  return isWrite ? [formEntry("object"), nameEntry(shape.text(at4 + 2))] : [];
});
var declarationOf = (shape, name2) => shape.tokens.findIndex(
  ({ text }, at4) => text === name2 && ["const", "let", "var", "function", "class"].includes(shape.text(at4 - 1))
);
var namedEntries = (shape, value2) => {
  const name2 = shape.text(value2.from);
  const at4 = declarationOf(shape, name2);
  const isFunction = ["function", "class"].includes(shape.text(at4 - 1));
  if (at4 >= 0 && isFunction) return [formEntry("value"), ...filled2(shape, name2)];
  const equals = shape.text(at4 + 1) === "=" ? at4 + 2 : -1;
  if (at4 < 0 || equals < 0 || value2.depth >= MAX_NAMES) return other(shape, value2);
  const declared3 = valueEntries(shape, equals, value2.depth + 1);
  return [...declared3, ...filled2(shape, name2)];
};
var pastChain = (shape, from) => Array.from({ length: MAX_NAMES }).reduce((at4) => {
  const name2 = shape.text(at4) === "module" && shape.text(at4 + 1) === "." ? at4 + 2 : at4;
  const isChain = shape.text(name2) === "exports" && shape.text(name2 + 1) === "=";
  return isChain ? name2 + 2 : at4;
}, from);
var READERS3 = [
  [
    (shape, { from, to }) => shape.text(from) === "{" && shape.partner(from) === to,
    (shape, { from }) => objectEntries(shape, from)
  ],
  [
    (shape, value2) => requiredPath(shape, value2) !== null,
    (shape, value2) => [starEntry(requiredPath(shape, value2) ?? "")]
  ],
  [isLiteral, () => [formEntry("value")]],
  [isFunctionOrClass, () => [formEntry("value")]],
  [isProperty, () => [formEntry("value")]],
  [
    (shape, { from, to }) => from === to && shape.tokens[from]?.kind === "word",
    (shape, value2) => namedEntries(shape, value2)
  ]
];
var valueEntries = (shape, start4, depth = 0) => {
  const from = pastChain(shape, start4);
  const value2 = { from, to: statementEnd(shape, from), depth };
  const reader = READERS3.find(([is]) => is(shape, value2));
  return reader ? reader[1](shape, value2) : other(shape, value2);
};

// src/unnoticed/commonjs.ts
var COMPOUND = /* @__PURE__ */ new Set(["||", "??", "&&"]);
var isAssignedAt = (shape, at4) => ["=", "+=", "-="].includes(shape.text(at4)) || COMPOUND.has(shape.text(at4)) && shape.text(at4 + 1) === "=";
var unquoted3 = (text) => /^(["'`])[^$]*\1$/.test(text) ? text.slice(1, -1) : null;
var memberAfter = (shape, at4) => {
  if (shape.text(at4 + 1) === ".") return { name: shape.text(at4 + 2), after: at4 + 3 };
  if (shape.text(at4 + 1) !== "[") return null;
  const close3 = shape.partner(at4 + 1);
  const name2 = close3 === at4 + 3 ? unquoted3(shape.text(at4 + 2)) : null;
  return { name: name2, after: close3 + 1 };
};
var statementWords = (shape, at4) => {
  const from = shape.text(at4 - 2) === "module" ? at4 - 2 : at4;
  const opener = shape.parent(from);
  const first2 = shape.text(opener) === "(" ? opener : from;
  const last = shape.text(opener) === "(" ? shape.partner(opener) : statementEnd(shape, from);
  return [formEntry("other"), ...wordEntries(shape.tokens.slice(first2, last + 1))];
};
var isPassedOn = (shape, first2, last) => ["(", ","].includes(shape.text(first2 - 1)) && [")", ","].includes(shape.text(last + 1));
var propertyWrite = (shape, at4, member2) => {
  if (member2.name === null) return statementWords(shape, at4);
  return isAssignedAt(shape, member2.after) ? [formEntry("object"), nameEntry(member2.name)] : [];
};
var isModuleExports = (shape, at4) => shape.text(at4 - 1) === "." && shape.text(at4 - 2) === "module" && shape.text(at4 - 3) !== ".";
var writeAt = (shape, at4) => {
  const isWhole3 = isModuleExports(shape, at4);
  if (!isWhole3 && shape.text(at4 - 1) === ".") return [];
  const member2 = memberAfter(shape, at4);
  if (member2) return propertyWrite(shape, at4, member2);
  if (isPassedOn(shape, isWhole3 ? at4 - 2 : at4, at4)) return statementWords(shape, at4);
  return isWhole3 && shape.text(at4 + 1) === "=" ? valueEntries(shape, at4 + 2) : [];
};
var commonEntries = (shape) => shape.tokens.flatMap(
  ({ kind, text }, at4) => kind === "word" && text === "exports" ? writeAt(shape, at4) : []
);

// src/unnoticed/frames.ts
var NOTHING5 = {};
var FAIL = { isFail: true };
var tokenOf = (source, made) => ({
  isElement: false,
  ...made,
  text: source.slice(made.start, made.end),
  isAfterNewline: false
});
var punct = ({ source, atom }, opensValue = true) => tokenOf(source, { kind: "punct", start: atom.start, end: atom.end, opensValue });

// src/unnoticed/tokens.ts
var ATOM = new RegExp(
  [
    "^\\ufeff?#![^\\r\\n]*",
    "\\r\\n|\\n|\\r",
    "[^\\S\\r\\n]+",
    "\\\\[^\\r\\n]",
    "\\d(?:[eE][+-](?=\\d)|[\\w.])*",
    "#?[\\p{ID_Continue}$\\u200c\\u200d]+",
    "\\.\\.\\.|\\?\\.|===|!==|==|!=|=>|&&|\\|\\||\\?\\?|\\+\\+|--|\\+=|-=",
    "[^]"
  ].join("|"),
  "gu"
);
var atomsOf = (source) => [...source.matchAll(ATOM)].map((found2) => ({
  text: found2[0],
  start: found2.index,
  end: found2.index + found2[0].length
}));
var isNewline = (atom) => atom === "\n" || atom.startsWith("\r");
var isSpace = (atom) => atom.trim() === "";
var isWordText = (text) => /^[#\p{ID_Continue}$]/u.test(text);
var BEFORE_VALUE = new Set(
  "return typeof instanceof in of new delete void throw case else do yield await extends default".split(" ")
);
var opensValueAfter = (last) => last?.opensValue ?? true;
var wordOpensValue = (word2, last) => BEFORE_VALUE.has(word2) && last?.text !== "." && last?.text !== "?.";

// src/unnoticed/scan-code.ts
var CONTROL = /* @__PURE__ */ new Set(["if", "while", "for", "with"]);
var BEFORE_OBJECT2 = new Set(
  "= ( [ , : ? || && ?? ... return default += -=".split(" ")
);
var CLOSERS4 = { "(": ")", "[": "]", "{": "}" };
var GENERIC2 = /^<\s*(?:[\w$]+\s*(?:,|=|extends\b)|[A-Z]\s*>\s*\()/;
var opensAfter = (open2, last) => {
  if (open2 === "(") return CONTROL.has(last?.text ?? "");
  return open2 === "{" && !BEFORE_OBJECT2.has(last?.text ?? "");
};
var openBracket = (at4) => {
  const { atom, last } = at4;
  const closer = CLOSERS4[atom.text] ?? "";
  const frame = { mode: "code", start: atom.start, closer };
  return {
    emit: [punct(at4)],
    push: { ...frame, opensAfter: opensAfter(atom.text, last) }
  };
};
var closeBracket = (at4) => {
  const { atom, frame } = at4;
  if (atom.text === "}" && frame.closer === "}`") return { pop: 1 };
  if (atom.text !== frame.closer) return FAIL;
  return { pop: 1, emit: [punct(at4, frame.opensAfter ?? false)] };
};
var slash = (at4) => {
  const { atom, next: next2, last } = at4;
  if (next2 === "/") return { push: { mode: "line", start: atom.start } };
  if (next2 === "*") return { push: { mode: "block", start: atom.start } };
  return opensValueAfter(last) ? { push: { mode: "regex", start: atom.start } } : { emit: [punct(at4)] };
};
var isElementStart = ({ source, atom, next: next2, last, hasJsx }) => hasJsx && opensValueAfter(last) && (next2 === ">" || isWordText(next2)) && !GENERIC2.test(source.slice(atom.start, atom.start + 80));
var elementOpen = ({ source, atom }) => ({
  emit: [
    tokenOf(source, {
      kind: "punct",
      start: atom.start,
      end: atom.end,
      opensValue: false,
      isElement: true
    })
  ],
  push: { mode: "tag", start: atom.start }
});
var quoted3 = (mode) => ({ atom }) => ({ push: { mode, start: atom.start, closer: atom.text } });
var mark2 = (at4) => {
  const isPostfix = ["!", "++", "--"].includes(at4.atom.text) && !opensValueAfter(at4.last);
  return { emit: [punct(at4, !isPostfix)] };
};
var word = ({ source, atom, last }) => {
  const opensValue = wordOpensValue(atom.text, last);
  const made = { kind: "word", start: atom.start, end: atom.end, opensValue };
  return { emit: [tokenOf(source, made)] };
};
var BY_ATOM = new Map(
  Object.entries({
    "(": openBracket,
    "[": openBracket,
    "{": openBracket,
    ")": closeBracket,
    "]": closeBracket,
    "}": closeBracket,
    "/": slash,
    '"': quoted3("string"),
    "'": quoted3("string"),
    "`": quoted3("template"),
    "<": (at4) => isElementStart(at4) ? elementOpen(at4) : mark2(at4)
  })
);
var inCode = (at4) => {
  const { text } = at4.atom;
  if (isSpace(text)) return NOTHING5;
  const known = BY_ATOM.get(text);
  if (known) return known(at4);
  if (text.startsWith("#!")) return { emit: [tokenOf(at4.source, shebang(at4))] };
  return isWordText(text) ? word(at4) : mark2(at4);
};
var shebang = ({ atom }) => ({ kind: "text", start: atom.start, end: atom.end, opensValue: true });

// src/unnoticed/scan-jsx.ts
var name = ({ source, atom }) => {
  const made = { kind: "word", start: atom.start, end: atom.end, opensValue: false };
  return { emit: [tokenOf(source, made)] };
};
var quote = ({ atom }) => ({
  push: { mode: "attribute", start: atom.start, closer: atom.text }
});
var hole = (at4) => ({
  emit: [punct(at4)],
  push: { mode: "code", start: at4.atom.start, closer: "}" }
});
var endOfTag = (at4) => {
  const tag = punct(at4, false);
  if (at4.previous === "/") return { pop: 1, emit: [tag] };
  return { pop: 1, emit: [tag], push: { mode: "children", start: at4.atom.end } };
};
var comment = ({ atom, next: next2 }) => {
  if (next2 !== "/" && next2 !== "*") return NOTHING5;
  return { push: { mode: next2 === "/" ? "line" : "block", start: atom.start } };
};
var slashInTag = (at4) => at4.next === ">" ? { emit: [punct(at4)] } : comment(at4);
var IN_TAG = /* @__PURE__ */ new Map([
  ['"', quote],
  ["'", quote],
  ["{", hole],
  [">", endOfTag],
  ["/", slashInTag],
  ["<", () => FAIL]
]);
var inTag = (at4) => {
  const { text } = at4.atom;
  if (isSpace(text)) return NOTHING5;
  const known = IN_TAG.get(text);
  if (known) return known(at4);
  return isWordText(text) ? name(at4) : { emit: [punct(at4)] };
};
var textBefore = ({ source, atom, frame }) => {
  if (atom.start <= frame.start) return [];
  const made = { kind: "jsx", start: frame.start, end: atom.start, opensValue: false };
  return [tokenOf(source, made)];
};
var inChildren = (at4) => {
  const { text } = at4.atom;
  if (text === "{") {
    const { emit: emit2 = [], ...step8 } = hole(at4);
    return { ...step8, emit: [...textBefore(at4), ...emit2] };
  }
  if (text !== "<") return NOTHING5;
  if (at4.next === "/") {
    return {
      emit: [...textBefore(at4), punct(at4)],
      push: { mode: "closing", start: at4.atom.start }
    };
  }
  const { emit = [], ...step7 } = elementOpen(at4);
  return { ...step7, emit: [...textBefore(at4), ...emit] };
};
var inClosing = (at4) => {
  const { text } = at4.atom;
  if (text === ">") return { pop: 2, emit: [punct(at4, false)] };
  if (isSpace(text)) return NOTHING5;
  return isWordText(text) ? name(at4) : { emit: [punct(at4)] };
};
var JSX_MODES = {
  tag: inTag,
  children: inChildren,
  closing: inClosing
};

// src/unnoticed/scan-literals.ts
var literal = ({ source, atom, frame }) => ({
  pop: 1,
  emit: [tokenOf(source, { kind: "text", start: frame.start, end: atom.end, opensValue: false })]
});
var inString = (at4) => {
  if (at4.atom.text === at4.frame.closer) return literal(at4);
  if (!isNewline(at4.atom.text)) return NOTHING5;
  return at4.previous === "\\" ? NOTHING5 : FAIL;
};
var inAttribute = (at4) => at4.atom.text === at4.frame.closer ? literal(at4) : NOTHING5;
var inTemplate = (at4) => {
  const { source, atom, previous, frame } = at4;
  if (atom.text === "`") return literal(at4);
  const isHole = atom.text === "{" && previous.endsWith("$") && !previous.startsWith("\\");
  if (!isHole) return NOTHING5;
  const chunk = { kind: "text", start: frame.start, end: atom.end, opensValue: true };
  return { emit: [tokenOf(source, chunk)], push: { mode: "code", start: atom.end, closer: "}`" } };
};
var inRegex = (at4) => {
  const { text, start: start4 } = at4.atom;
  if (text === "/") return literal(at4);
  if (text === "[") return { push: { mode: "class", start: start4 } };
  return isNewline(text) ? FAIL : NOTHING5;
};
var inClass = ({ atom }) => {
  if (atom.text === "]") return { pop: 1 };
  return isNewline(atom.text) ? FAIL : NOTHING5;
};
var inLine = ({ atom }) => isNewline(atom.text) ? { pop: 1 } : NOTHING5;
var inBlock = ({ atom, previous, frame }) => {
  const isEnd2 = atom.text === "/" && previous.endsWith("*") && atom.start >= frame.start + 3;
  return isEnd2 ? { pop: 1 } : NOTHING5;
};
var LITERAL_MODES = {
  string: inString,
  attribute: inAttribute,
  template: inTemplate,
  regex: inRegex,
  class: inClass,
  line: inLine,
  block: inBlock
};

// src/unnoticed/scan.ts
var HANDLERS = {
  code: inCode,
  ...LITERAL_MODES,
  ...JSX_MODES
};
var resumed = (frame, atom) => {
  if (frame.mode === "template") return { ...frame, start: atom.start };
  return frame.mode === "children" ? { ...frame, start: atom.end } : frame;
};
var apply = (frames, { pop, push }, atom) => {
  if (pop) {
    frames.splice(-pop);
    const top2 = frames.pop();
    if (top2) frames.push(resumed(top2, atom));
  }
  if (push) frames.push(push);
};
var withNewlines = (source, tokens) => tokens.map((token, at4) => {
  const from = tokens[at4 - 1]?.end ?? 0;
  return { ...token, isAfterNewline: at4 === 0 || source.slice(from, token.start).includes("\n") };
});
var isClosed2 = (frames) => frames.slice(1).every(({ mode }) => mode === "line");
var stepAt2 = ({ source, atoms, hasJsx }, index, { frame, last }) => {
  const atom = atoms[index];
  if (!atom) return FAIL;
  const previous = atoms[index - 1]?.text ?? "";
  const next2 = atoms[index + 1]?.text ?? "";
  return HANDLERS[frame.mode]({ source, atom, previous, next: next2, last, frame, hasJsx });
};
var scan = (source, hasJsx) => {
  const reading = { source, atoms: atomsOf(source), hasJsx };
  const frames = [{ mode: "code", start: 0 }];
  const tokens = [];
  for (const [index, atom] of reading.atoms.entries()) {
    const frame = frames.at(-1);
    const step7 = frame ? stepAt2(reading, index, { frame, last: tokens.at(-1) }) : FAIL;
    if (step7.isFail) return null;
    for (const token of step7.emit ?? []) tokens.push(token);
    apply(frames, step7, atom);
  }
  return isClosed2(frames) ? withNewlines(source, tokens) : null;
};
var hasJsxIn = (path) => !/\.[cm]?ts$/.test(path);

// src/unnoticed/exports.ts
var TYPES = /* @__PURE__ */ new Set(["type", "interface", "declare"]);
var BEFORE_NAME = new Set(
  "async function * class abstract enum namespace module import const".split(" ")
);
var unquoted4 = (text) => text.replace(/^(["'])(.*)\1$/, "$2");
var specifiers = (shape, open2) => {
  const inside2 = shape.tokens.slice(open2 + 1, shape.partner(open2));
  const groups = inside2.reduce(
    (found2, { text }) => {
      if (text === ",") found2.push([]);
      else found2.at(-1)?.push(text);
      return found2;
    },
    [[]]
  );
  return groups.flatMap((words) => {
    const isType = words[0] === "type" && words.length > 1 && words[1] !== "as";
    const name2 = words.at(-1);
    return name2 === void 0 || isType ? [] : [nameEntry(unquoted4(name2))];
  });
};
var everything3 = (shape, star) => {
  if (shape.text(star + 1) === "as") return [nameEntry(unquoted4(shape.text(star + 2)))];
  return [starEntry(unquoted4(shape.text(star + 2)))];
};
var isDeclarator = (shape, at4) => shape.text(at4 - 1) === "," && ["=", ":"].includes(shape.text(at4 + 1));
var declared2 = (shape, keyword) => {
  const first2 = keyword + 1;
  const end = statementEnd(shape, first2);
  const isPattern = ["{", "["].includes(shape.text(first2));
  const inPattern = isPattern ? shape.tokens.slice(first2, shape.partner(first2)) : [];
  const names2 = inPattern.filter(
    ({ kind }, at4) => kind === "word" && shape.text(first2 + at4 + 1) !== ":"
  );
  const rest2 = shape.tokens.slice(first2, end + 1).filter((_, at4) => shape.parent(first2 + at4) === -1 && isDeclarator(shape, first2 + at4));
  const own2 = isPattern ? names2 : [shape.tokens[first2]];
  return [...own2, ...rest2].flatMap((token) => token ? [nameEntry(token.text)] : []);
};
var namedAfter = (shape, at4) => {
  const skipped = Array.from({ length: 4 }).reduce(
    (next2) => BEFORE_NAME.has(shape.text(next2)) ? next2 + 1 : next2,
    at4
  );
  return shape.tokens[skipped]?.kind === "word" ? [nameEntry(shape.text(skipped))] : [];
};
var AFTER_EXPORT = /* @__PURE__ */ new Map([
  ["default", () => [nameEntry("default")]],
  ["*", everything3],
  ["{", specifiers],
  ["=", (shape, at4) => valueEntries(shape, at4 + 1)],
  ["let", declared2],
  ["var", declared2],
  [
    "const",
    (shape, at4) => shape.text(at4 + 1) === "enum" ? namedAfter(shape, at4) : declared2(shape, at4)
  ]
]);
var exportAt = (shape, at4) => {
  const next2 = shape.text(at4 + 1);
  if (TYPES.has(next2)) return [];
  const read3 = AFTER_EXPORT.get(next2);
  return read3 ? read3(shape, at4 + 1) : namedAfter(shape, at4 + 1);
};
var isExport = (shape, at4) => shape.text(at4) === "export" && shape.parent(at4) === -1 && shape.text(at4 - 1) !== ".";
var exportsOf = (path, source) => {
  const tokens = scan(source, hasJsxIn(path));
  if (!tokens) return null;
  const shape = shapeOf(tokens);
  const modules = tokens.flatMap((_, at4) => isExport(shape, at4) ? exportAt(shape, at4) : []);
  return /* @__PURE__ */ new Set([...modules, ...commonEntries(shape)]);
};

// src/unnoticed/same.ts
var ENDS_LINE = /* @__PURE__ */ new Set([
  "return",
  "throw",
  "break",
  "continue",
  "yield",
  "async"
]);
var elementText = (text) => {
  const lines3 = text.split(/\r\n|\n|\r/);
  return lines3.map((line, at4) => {
    const left = at4 === 0 ? line : line.replace(/^[ \t]+/, "");
    return at4 === lines3.length - 1 ? left : left.replace(/[ \t]+$/, "");
  }).filter((line) => line !== "").join(" ");
};
var isTrailingComma = (tokens, at4) => tokens[at4]?.text === "," && [")", "]", "}"].includes(tokens[at4 + 1]?.text ?? "") && ![",", "["].includes(tokens[at4 - 1]?.text ?? "");
var isBreak = (token, last) => token.isAfterNewline && (ENDS_LINE.has(last?.text ?? "") || token.text === "++" || token.text === "--");
var written3 = (token, last) => {
  if (token.kind === "jsx") return elementText(token.text);
  const text = token.text.replaceAll("\r\n", "\n");
  return isBreak(token, last) ? `
${text}` : text;
};
var signature = (tokens) => tokens.flatMap((token, at4) => {
  if (isTrailingComma(tokens, at4)) return [];
  const text = written3(token, tokens[at4 - 1]);
  return text === "" ? [] : [text];
}).join("");

// src/unnoticed/imports.ts
var unquoted5 = (text) => text.slice(1, -1);
var named3 = (inside2) => {
  const groups = inside2.reduce(
    (found2, { text }) => {
      if (text === ",") found2.push([]);
      else found2.at(-1)?.push(text);
      return found2;
    },
    [[]]
  );
  return groups.flatMap((words) => {
    const isType = words[0] === "type" && words.length > 1 && words[1] !== "as";
    const [source = "", , local] = words;
    return source === "" || isType ? [] : [[local ?? source, bareName(source)]];
  });
};
var bareName = (name2) => /^["']/.test(name2) ? unquoted5(name2) : name2;
var clause = (shape, first2, end) => {
  const tokens = shape.tokens.slice(first2 + 1, end);
  const open2 = tokens.findIndex(({ text }) => text === "{");
  const inside2 = open2 < 0 ? [] : tokens.slice(open2 + 1, shape.partner(first2 + 1 + open2) - first2 - 1);
  const head = open2 < 0 ? tokens : tokens.slice(0, open2);
  const star = head.findIndex(({ text }) => text === "*");
  const namespace = star < 0 ? [] : [[head[star + 2]?.text ?? "", "*"]];
  const alone = head[0]?.kind === "word" ? [[head[0].text, "default"]] : [];
  return [...alone, ...namespace, ...named3(inside2)];
};
var isImportStatement = (shape, at4) => shape.text(at4) === "import" && shape.parent(at4) === -1 && !["(", "."].includes(shape.text(at4 + 1)) && shape.text(at4 - 1) !== ".";
var sourceOf2 = (shape, first2) => {
  const head = shape.tokens.slice(first2 + 1, first2 + MAX_HEAD);
  const found2 = head.findIndex(({ kind }, at4) => kind === "text" && head[at4 - 1]?.text !== "{");
  const isOther = head.slice(0, found2).some(({ text }) => text === "=" || text === ";");
  return found2 < 0 || isOther ? -1 : first2 + 1 + found2;
};
var isTypeOnly = (shape, first2) => shape.text(first2 + 1) === "type" && !["from", ","].includes(shape.text(first2 + 2));
var bindingsOf = (shape, first2, source) => {
  const hasNames = source > first2 + 1 && !isTypeOnly(shape, first2);
  const bound = hasNames ? clause(shape, first2, source - 1) : [];
  return bound.map(([local = "", taken = ""]) => ({ local, from: taken }));
};
var statementAt = (shape, first2) => {
  const source = sourceOf2(shape, first2);
  if (source < 0) return null;
  const hasWith = ["with", "assert"].includes(shape.text(source + 1));
  const end = hasWith ? shape.partner(source + 2) : source;
  const last = shape.text(end + 1) === ";" ? end + 1 : end;
  const attributes = signature(shape.tokens.slice(source + 1, end + 1));
  const from = `${unquoted5(shape.text(source))}\0${attributes}`;
  const bindings = bindingsOf(shape, first2, source).map((binding) => ({
    local: binding.local,
    from: `${from}\0${binding.from}`
  }));
  const isBare = bindings.length === 0 && !isTypeOnly(shape, first2);
  return { first: first2, last, bindings, runs: isBare ? from : null };
};
var importsOf = (tokens) => {
  const shape = shapeOf(tokens);
  const statements = tokens.flatMap((_, at4) => {
    const statement2 = isImportStatement(shape, at4) ? statementAt(shape, at4) : null;
    return statement2 ? [statement2] : [];
  });
  const inside2 = new Set(
    statements.flatMap(
      ({ first: first2, last }) => Array.from({ length: last - first2 + 1 }, (_, index) => first2 + index)
    )
  );
  const bindings = statements.flatMap((statement2) => statement2.bindings);
  return {
    rest: signature(tokens.filter((_, at4) => !inside2.has(at4))),
    names: new Map(bindings.map(({ local, from }) => [local, from])),
    runs: statements.flatMap(({ runs }) => runs === null ? [] : [runs]).join("")
  };
};
var changesImportsOnly = (current, undone3) => {
  const now2 = importsOf(current);
  const before = importsOf(undone3);
  if (now2.rest !== before.rest || now2.runs !== before.runs) return false;
  return [...now2.names].every(([local, from]) => (before.names.get(local) ?? from) === from);
};

// src/unnoticed/statements.ts
var DECLARES3 = /* @__PURE__ */ new Set(["const", "let", "var", "export"]);
var isInBlock = (shape, at4) => {
  const around2 = shape.parent(at4);
  if (around2 < 0) return true;
  const kind = shape.brace(around2);
  return shape.text(around2) === "{" && (kind === "block" || kind === "class");
};
var startsStatement = (shape, at4) => isInBlock(shape, at4) && (at4 === 0 || at4 - 1 === shape.parent(at4) || shape.text(at4 - 1) === ";" || startsNewStatement(shape, at4));
var inBlock2 = (shape, from) => {
  const visit2 = [from];
  for (const at4 of visit2) if (!isInBlock(shape, at4)) visit2.push(shape.parent(at4));
  return visit2.at(-1) ?? from;
};
var startsIn = (shape) => {
  const found2 = /* @__PURE__ */ new Map();
  for (const at4 of shape.tokens.keys()) {
    if (!startsStatement(shape, at4)) continue;
    const list = found2.get(shape.parent(at4)) ?? [];
    list.push(at4);
    found2.set(shape.parent(at4), list);
  }
  return found2;
};
var upTo = (places, at4) => {
  const between2 = (low, high) => {
    if (low >= high) return low;
    const middle = low + high >> 1;
    return (places[middle] ?? at4) <= at4 ? between2(middle + 1, high) : between2(low, middle);
  };
  return between2(0, places.length);
};
var around = (shape, starts, token) => {
  const at4 = inBlock2(shape, token);
  const outer = shape.parent(at4);
  const close3 = outer < 0 ? shape.tokens.length : shape.partner(outer);
  const places = starts.get(outer) ?? [];
  const count3 = upTo(places, at4);
  return [places[count3 - 1] ?? at4, (places[count3] ?? close3) - 1];
};
var wordsBetween = (shape, from, to) => shape.tokens.slice(from, to).filter(({ kind, text }) => kind === "word" && !DECLARES3.has(text)).map(({ text }) => text);
var assigned2 = (shape, first2, last) => {
  const step7 = shape.tokens.slice(first2, last + 1).findIndex(({ text }) => text === "=");
  if (step7 < 0) return [];
  const equals = first2 + step7;
  const isProperty3 = shape.tokens.slice(first2, equals).some(({ text }) => text === ".");
  return isProperty3 ? [] : wordsBetween(shape, first2, equals);
};
var thenBound = (shape, first2, last) => shape.tokens.slice(first2, last).flatMap(({ text }, step7) => {
  const at4 = first2 + step7;
  if (text !== "then" || shape.text(at4 + 1) !== "(") return [];
  const arrow = shape.tokens.findIndex((token, each) => each > at4 && token.text === "=>");
  return arrow < 0 ? [] : wordsBetween(shape, at4 + 2, arrow);
});
var isCall = (shape, at4) => ["require", "import"].includes(shape.text(at4)) && shape.text(at4 + 1) === "(" && shape.text(at4 - 1) !== ".";
var callAt = (shape, starts, at4) => {
  const [first2, last] = around(shape, starts, at4);
  const binds = [...assigned2(shape, first2, last), ...thenBound(shape, first2, last)];
  return { first: first2, last, binds };
};
var passedOn = (shape, at4) => {
  if (shape.text(at4) !== "export" || !["{", "*"].includes(shape.text(at4 + 1))) return null;
  const afterList = shape.text(at4 + 1) === "{" ? shape.partner(at4 + 1) + 1 : at4 + 2;
  const from = shape.text(afterList) === "as" ? afterList + 2 : afterList;
  return shape.text(from) === "from" ? { first: at4, last: from + 1, binds: [] } : null;
};
var importAt = (shape, at4) => {
  const statement2 = isImportStatement(shape, at4) ? statementAt(shape, at4) : null;
  if (!statement2) return null;
  const { first: first2, last, bindings } = statement2;
  return { first: first2, last, binds: bindings.map(({ local }) => local) };
};
var linksOf = (shape) => {
  const starts = startsIn(shape);
  return shape.tokens.flatMap((_, at4) => {
    if (isCall(shape, at4)) return [callAt(shape, starts, at4)];
    const link2 = importAt(shape, at4) ?? passedOn(shape, at4);
    return link2 ? [link2] : [];
  });
};

// src/unnoticed/missing.ts
var isShorter = (before, after) => !before || !after || [...before].some((entry2) => !after.has(entry2));
var losersOf = (files, deleted) => {
  const changed3 = files.filter(
    ({ path, base: base2, current }) => base2 !== "" && isShorter(exportsOf(path, base2), exportsOf(path, current))
  );
  const renamed = files.flatMap(({ from, base: base2 }) => from === null ? [] : [{ path: from, base: base2 }]);
  const gone = [...deleted, ...renamed].filter(
    ({ path, base: base2 }) => exportsOf(path, base2)?.size !== 0
  );
  return [...changed3, ...gone].map(({ path }) => path);
};
var readOf = (path, source) => {
  const tokens = scan(source, hasJsxIn(path));
  return tokens ? { tokens, links: linksOf(shapeOf(tokens)) } : null;
};
var bringsBackLink = (part2, undone3, current) => {
  const [start4, end] = [part2.start, part2.start + part2.replacement.length];
  const isTouched = undone3.links.some(({ first: first2, last }) => {
    const from = undone3.tokens[first2]?.start ?? 0;
    const to = undone3.tokens[last]?.end ?? 0;
    return from < Math.max(end, start4) && to > start4;
  });
  const bound = new Set([...undone3.links, ...current?.links ?? []].flatMap(({ binds }) => binds));
  const isUsed = undone3.tokens.some(
    (token, at4) => token.start >= start4 && token.end <= end && undone3.tokens[at4 - 1]?.text !== "." && bound.has(token.text)
  );
  return isTouched || isUsed;
};
var missingIn = (files, deleted) => {
  const losers = losersOf(files, deleted);
  const now2 = /* @__PURE__ */ new Map();
  const currentOf = ({ path, current }) => {
    if (!now2.has(path)) now2.set(path, readOf(path, current));
    return now2.get(path) ?? null;
  };
  return (file, part2) => {
    const text = undo(file.current, [part2]);
    const { path } = file;
    if (isShorter(exportsOf(path, file.current), exportsOf(path, text))) {
      return { kind: "export-own" };
    }
    const other2 = losers.find((loser) => loser !== path);
    const undone3 = other2 === void 0 ? null : readOf(path, text);
    if (other2 === void 0 || !undone3) return null;
    return bringsBackLink(part2, undone3, currentOf(file)) ? { kind: "export-other", path: other2 } : null;
  };
};

// src/unnoticed/members.ts
var MODIFIERS2 = new Set(
  "async static public private protected readonly override abstract accessor get set * declare export default".split(" ")
);
var AFTER_MEMBER = /* @__PURE__ */ new Set(["", "{", ",", ";", "}", ")"]);
var overDecorator = (shape, at4) => {
  const end = shape.text(at4 - 1) === ")" ? shape.partner(at4 - 1) - 1 : at4 - 1;
  const steps = Array.from({ length: 8 }, (_, step7) => end - 2 * step7);
  const first2 = steps.find((name2) => shape.text(name2 - 1) !== ".") ?? -1;
  const isName3 = shape.tokens[first2]?.kind === "word";
  return isName3 && shape.text(first2 - 1) === "@" ? first2 - 1 : at4;
};
var overDecorators = (shape, at4) => Array.from({ length: 16 }).reduce((head) => overDecorator(shape, head), at4);
var headBefore = (shape, name2) => {
  const before = Array.from({ length: Math.min(name2, 8) }, (_, at4) => name2 - 1 - at4);
  const other2 = before.find((at4) => !MODIFIERS2.has(shape.text(at4)));
  return overDecorators(shape, other2 === void 0 ? name2 - before.length : other2 + 1);
};
var isInMembers = (shape, at4) => {
  const around2 = shape.parent(at4);
  if (shape.text(around2) !== "{") return false;
  const kind = shape.brace(around2);
  return kind === "class" || kind === "object";
};
var startsMember = (shape, head) => AFTER_MEMBER.has(shape.text(head - 1)) || (shape.tokens[head]?.isAfterNewline ?? false);
var isName2 = (token) => token !== void 0 && (token.kind !== "punct" || token.text === "]");
var paramsAfter = (shape, name2) => {
  const open2 = afterGenerics(shape, shape.text(name2 + 1) === "?" ? name2 + 2 : name2 + 1);
  return shape.text(open2) === "(" && isInMembers(shape, name2) ? open2 : null;
};
var methodAt = (shape, name2) => {
  const token = shape.tokens[name2];
  const open2 = isName2(token) ? paramsAfter(shape, name2) : null;
  if (open2 === null) return null;
  const head = headBefore(shape, token?.text === "]" ? shape.partner(name2) : name2);
  const body = startsMember(shape, head) ? bodyAfterParams(shape, open2) : null;
  return body ? { head, name: name2, body } : null;
};
var valueOf2 = (shape, name2, isTyped) => {
  const mark3 = ["?", "!"].includes(shape.text(name2 + 1)) ? name2 + 2 : name2 + 1;
  if (shape.text(mark3) === "=") return mark3 + 1;
  if (shape.text(mark3) !== ":") return null;
  if (!isTyped) return mark3 + 1;
  const equals = afterType(shape, { from: mark3 + 1, isEnd: (text) => text === "=" });
  return equals === null ? null : equals + 1;
};
var chainStart = (shape, name2) => {
  const steps = Array.from({ length: 8 }, (_, at4) => name2 - 2 * (at4 + 1));
  const other2 = steps.find((at4) => shape.text(at4 + 1) !== ".");
  return other2 === void 0 ? name2 : other2 + 2;
};
var holderOf = (shape, name2) => {
  const before = shape.text(name2 - 1);
  if (before === "const") return { head: headBefore(shape, name2 - 1), isTyped: true };
  if (before === ".") return { head: chainStart(shape, name2), isTyped: true };
  if (!isInMembers(shape, name2)) return null;
  const head = headBefore(shape, name2);
  const isClass = shape.brace(shape.parent(name2)) === "class";
  return startsMember(shape, head) ? { head, isTyped: isClass } : null;
};
var givenAt = (shape, name2) => {
  const token = shape.tokens[name2];
  if (!token || token.kind !== "word" && token.kind !== "text") return null;
  const holder = holderOf(shape, name2);
  const value2 = holder && valueOf2(shape, name2, holder.isTyped);
  const body = value2 === null ? null : bodyOfValue(shape, value2);
  return holder && body ? { head: holder.head, name: name2, body } : null;
};

// src/unnoticed/names.ts
var KEYWORDS = /* @__PURE__ */ new Set(["const", "let", "var", "function", "class"]);
var patterned = (shape, open2) => shape.tokens.slice(open2 + 1, shape.partner(open2)).filter(({ kind }) => kind === "word").map(({ text }) => text);
var afterKeyword = (shape, at4) => {
  const next2 = shape.text(at4) === "function" && shape.text(at4 + 1) === "*" ? at4 + 2 : at4 + 1;
  if (["{", "["].includes(shape.text(next2))) return patterned(shape, next2);
  return shape.tokens[next2]?.kind === "word" ? [shape.text(next2)] : [];
};
var isProperty2 = (shape, at4) => {
  const around2 = shape.parent(at4);
  const isKey = shape.text(at4 + 1) === ":" && around2 >= 0 && shape.brace(around2) === "object";
  return isKey || shape.text(at4 - 1) === "." && shape.text(at4 + 1) === "=";
};
var declaredAt2 = (shape, at4) => {
  if (KEYWORDS.has(shape.text(at4))) return afterKeyword(shape, at4);
  const member2 = methodAt(shape, at4) ?? givenAt(shape, at4);
  if (member2) return [shape.text(member2.name)];
  return isProperty2(shape, at4) ? [shape.text(at4)] : [];
};
var declarations = (path, source) => {
  const tokens = scan(source, hasJsxIn(path));
  const shape = tokens && shapeOf(tokens);
  const names2 = shape ? [
    ...shape.tokens.flatMap((_, at4) => declaredAt2(shape, at4)),
    ...linksOf(shape).flatMap(({ binds }) => binds)
  ] : source.match(/[\p{ID_Continue}$]+/gu) ?? [];
  return names2.reduce(
    (found2, name2) => found2.set(name2, (found2.get(name2) ?? 0) + 1),
    /* @__PURE__ */ new Map()
  );
};
var differing = (left, right) => [.../* @__PURE__ */ new Set([...left.keys(), ...right.keys()])].filter(
  (name2) => left.get(name2) !== right.get(name2)
);
var inFile = ({ path, base: base2, current, parts, leftOut: leftOut2 }) => {
  const now2 = declarations(path, current);
  const undone3 = [...parts, ...leftOut2].flatMap(
    (part2) => differing(now2, declarations(path, undo(current, [part2])))
  );
  return [...differing(now2, declarations(path, base2)), ...undone3];
};
var changedNames = (files, deleted) => /* @__PURE__ */ new Set([
  ...files.flatMap(inFile),
  ...deleted.flatMap(({ path, base: base2 }) => [...declarations(path, base2).keys()])
]);

// src/unnoticed/second.ts
var quickOnly = (one) => one.answer.result === "unnoticed" ? { ...one, isQuickOnly: true } : one;
var passesWithoutUnnoticed = async (stage, files, first2) => {
  stage.bench.say("second look: undoing the unnoticed parts at once");
  const versions = undoneAtOnce(
    files,
    first2.loaded,
    (file) => first2.tried.flatMap(
      (one) => one.file === file && one.answer.result === "unnoticed" ? [one.part] : []
    )
  );
  const run3 = await timedRun(stage, versions);
  return run3 && hasPassed2(run3, stage.command.noise);
};
var tryEach = async (stage, first2) => {
  const count3 = first2.tried.filter(({ answer: answer5 }) => answer5.result === "unnoticed").length;
  const tried3 = [];
  const started = [];
  for (const one of first2.tried) {
    if (one.answer.result !== "unnoticed") {
      tried3.push(one);
      continue;
    }
    started.push(one);
    stage.bench.say(`second look: undoing part ${started.length} of ${count3}`);
    const answer5 = await tryPart(stage, one.file, one.part);
    tried3.push(answer5 ? { ...one, answer: answer5 } : quickOnly(one));
  }
  return tried3;
};
var secondLook = async ({ bench, limits, change: change2, then }, files, first2) => {
  const isNeeded2 = then !== null && first2.tried.some((one) => one.answer.result === "unnoticed");
  const asItWas = { tried: first2.tried, output: "" };
  if (!isNeeded2) return { ...asItWas, second: { state: "none" } };
  if (isOver3(bench, limits)) {
    return { ...asItWas, second: { state: "skipped-time" }, tried: first2.tried.map(quickOnly) };
  }
  const command3 = await tryUnchanged(bench, then, limits);
  if ("reason" in command3) {
    return { ...asItWas, second: { state: "failed", reason: command3.reason } };
  }
  const stage = { bench, limits, command: command3, change: change2 };
  const isAllPassing = await passesWithoutUnnoticed(stage, files, first2);
  const tried3 = isAllPassing === false ? await tryEach(stage, first2) : first2.tried;
  return {
    second: { state: "ran", isAllPassing: isAllPassing === true },
    tried: isAllPassing === null ? tried3.map(quickOnly) : tried3,
    output: command3.output
  };
};

// src/unnoticed/look.ts
var EMPTY_LOOK = {
  tried: [],
  notLoaded: [],
  nothingNoticed: null,
  second: { state: "none" },
  isOverBeforeAny: false,
  hasSkippedTests: false,
  suggestsNoWatchman: false
};
var notLoadedIn = ({ loaded }) => [...loaded].flatMap(([file, isRead]) => isRead ? [] : [file.path]);
var nothingNoticed = (asked2, first2, second) => {
  const isSecondToo = asked2.then === null || second.state === "ran" && second.isAllPassing;
  if (!first2.isAllPassing || !isSecondToo) return null;
  const isEveryRead = asked2.files.every(
    (file) => file.parts.length === 0 || first2.loaded.get(file) === true
  );
  return isEveryRead && asked2.deleted.length === 0 && asked2.notLooked === 0 ? "any" : "read";
};
var isNoneTried = ({ tried: tried3 }) => tried3.some(({ answer: answer5 }) => answer5.result === "not-tried") && tried3.every(({ answer: answer5 }) => ["not-tried", "not-loaded"].includes(answer5.result));
var changeOf = ({ files, deleted }) => ({
  names: changedNames(files, deleted),
  missing: missingIn(files, deleted)
});
var lookAt = async (bench, limits, asked2) => {
  const command3 = await tryUnchanged(bench, asked2.test, limits);
  if ("reason" in command3) return command3;
  const change2 = changeOf(asked2);
  const first2 = await firstLook({ bench, limits, command: command3, change: change2 }, asked2.files);
  const second = await secondLook({ bench, limits, change: change2, then: asked2.then }, asked2.files, first2);
  const notLoaded = notLoadedIn(first2);
  return {
    tried: second.tried,
    notLoaded,
    nothingNoticed: nothingNoticed(asked2, first2, second.second),
    second: second.second,
    isOverBeforeAny: isNoneTried(first2),
    hasSkippedTests: hasSkippedTests(`${command3.output}
${second.output}`),
    suggestsNoWatchman: ![...first2.loaded.values()].includes(true) && /watchman/i.test(command3.output)
  };
};

// src/unnoticed/calm.ts
var ACTS = new Set(
  "new await yield delete = += -= ++ -- @ import".split(" ")
);
var NOT_CALLED = new Set("typeof void in of instanceof".split(" "));
var isCall2 = (shape, at4) => {
  const token = shape.tokens[at4];
  const before = shape.tokens[at4 - 1];
  const isOpen2 = token?.text === "(" || token?.kind === "text" && token.text.startsWith("`");
  if (!isOpen2 || !before) return false;
  if (before.kind === "word") return !NOT_CALLED.has(before.text);
  return [")", "]", "?.", ">", "}"].includes(before.text);
};
var bodyAt = (shape, at4) => {
  if (shape.text(at4) === "=>") return bodyOfArrow(shape, at4);
  return shape.text(at4) === "function" ? bodyOfFunction(shape, at4) : null;
};
var nextAfter = (shape, at4) => {
  const body = bodyAt(shape, at4);
  if (body) return body.to + 1;
  const runs = ACTS.has(shape.text(at4)) || isCall2(shape, at4) || shape.tokens[at4]?.isElement;
  return runs ? null : at4 + 1;
};
var isCalm = (shape, from, to) => {
  const visit2 = [from];
  for (const at4 of visit2) {
    if (at4 > to) return true;
    const next2 = nextAfter(shape, at4);
    if (next2 === null) return false;
    visit2.push(next2);
  }
  return true;
};

// src/unnoticed/declared.ts
var MEMBER_WORDS = new Set(
  "private static readonly override accessor async get set * public protected declare".split(" ")
);
var ended = (shape, last) => shape.text(last + 1) === ";" ? last + 1 : last;
var named4 = (shape, name2, last) => last === null || shape.tokens[name2]?.kind !== "word" ? null : { name: shape.text(name2), last: ended(shape, last) };
var functionAt = (shape, first2) => {
  const keyword = shape.text(first2) === "async" ? first2 + 1 : first2;
  if (shape.text(keyword) !== "function") return null;
  const name2 = shape.text(keyword + 1) === "*" ? keyword + 2 : keyword + 1;
  return named4(shape, name2, bodyOfFunction(shape, keyword)?.to ?? null);
};
var calmValue = (shape, equals) => {
  const to = expressionEnd(shape, equals + 1);
  return to !== null && isCalm(shape, equals + 1, to) ? to : null;
};
var constantAt = (shape, first2) => {
  if (shape.text(first2) !== "const") return null;
  const equals = afterType(shape, { from: first2 + 2, isEnd: (text) => text === "=" });
  const to = equals === null ? null : calmValue(shape, equals);
  if (to === null || shape.text(to + 1) === ",") return null;
  return named4(shape, first2 + 1, to);
};
var typedEnd = (shape, mark3) => {
  const isEnd2 = (text) => text === "=" || text === ";";
  const end = afterType(shape, { from: mark3 + 1, isEnd: isEnd2 });
  if (end === null) return null;
  return shape.text(end) === "=" ? calmValue(shape, end) : end - 1;
};
var isOver4 = (next2) => next2 === void 0 || next2.text === ";" || next2.text === "}" || next2.isAfterNewline;
var fieldEnd = (shape, name2) => {
  const marked2 = ["?", "!"].includes(shape.text(name2 + 1)) ? name2 + 1 : name2;
  const next2 = shape.tokens[marked2 + 1];
  if (next2?.text === "=") return calmValue(shape, marked2 + 1);
  if (next2?.text === ":") return typedEnd(shape, marked2 + 1);
  return isOver4(next2) ? marked2 : null;
};
var privateName = (shape, first2) => {
  const words = shape.tokens.slice(first2, first2 + 6);
  const name2 = first2 + words.findIndex(({ text }) => !MEMBER_WORDS.has(text));
  if (name2 < first2 || shape.text(name2) === "constructor") return null;
  const isMarked = words.slice(0, name2 - first2).some(({ text }) => text === "private");
  return isMarked || shape.text(name2).startsWith("#") ? name2 : null;
};
var memberAt = (shape, first2) => {
  const name2 = privateName(shape, first2);
  if (name2 === null) return null;
  const open2 = afterGenerics(shape, name2 + 1);
  const end = shape.text(open2) === "(" ? bodyAfterParams(shape, open2)?.to : fieldEnd(shape, name2);
  return named4(shape, name2, end ?? null);
};
var isDecorated = (shape, first2) => {
  const before = shape.text(first2 - 1) === ")" ? shape.partner(first2 - 1) - 1 : first2 - 1;
  const names2 = Array.from({ length: 6 }, (_, at4) => before - at4);
  const start4 = names2.find((at4) => shape.tokens[at4]?.kind !== "word" && shape.text(at4) !== ".");
  return start4 !== void 0 && shape.text(start4) === "@";
};
var declarationFrom = (shape, first2) => {
  const around2 = shape.parent(first2);
  const kind = around2 < 0 ? "block" : shape.brace(around2);
  if (shape.text(around2) !== "{" && around2 >= 0) return null;
  if (kind === "class") return isDecorated(shape, first2) ? null : memberAt(shape, first2);
  if (kind !== "block") return null;
  return functionAt(shape, first2) ?? constantAt(shape, first2);
};

// src/unnoticed/unused.ts
var declarations2 = (shape, first2, last) => {
  const found2 = [];
  const visit2 = [first2];
  for (const at4 of visit2) {
    if (at4 > last) return found2;
    const declaration = declarationFrom(shape, at4);
    if (!declaration || declaration.last > last) return null;
    found2.push(declaration);
    visit2.push(declaration.last + 1);
  }
  return null;
};
var wordsOf2 = (tokens) => new Set(tokens.flatMap(({ text }) => text.match(/#?[\p{ID_Continue}$]+/gu) ?? []));
var exportsAt = (shape, at4) => {
  const text = shape.text(at4);
  if (text === "exports") return true;
  return text === "export" && ["{", "default", "="].includes(shape.text(at4 + 1));
};
var exported = (tokens) => {
  const shape = shapeOf(tokens);
  const statements = tokens.flatMap((_, at4) => {
    if (!exportsAt(shape, at4)) return [];
    const from = shape.text(at4 + 1) === "default" ? at4 + 2 : at4 + 1;
    const to = expressionEnd(shape, from);
    return [to === null ? null : tokens.slice(at4, to + 1)];
  });
  if (statements.includes(null)) return null;
  return wordsOf2(statements.flatMap((statement2) => statement2 ?? []));
};
var bringsBackUnused = ({ base: base2, current, undone: undone3, start: start4, end }) => {
  const first2 = undone3.findIndex((token) => token.start >= start4);
  const last = undone3.findLastIndex((token) => token.end <= end);
  if (first2 < 0 || last < first2) return false;
  const found2 = declarations2(shapeOf(undone3), first2, last);
  const handedOut = found2 && exported(base2);
  if (!found2 || !handedOut) return false;
  const used = wordsOf2(current);
  return found2.every(({ name: name2 }) => !used.has(name2) && !handedOut.has(name2));
};

// src/unnoticed/effect.ts
var TYPESCRIPT = /\.(?:[cm]?ts|tsx)$/;
var isSame3 = (path, left, right) => {
  const [one, other2] = [left, right].map((code) => scan(code, hasJsxIn(path)));
  return Boolean(one && other2 && signature(one) === signature(other2));
};
var javaScript = ({ versions, convert }, undone3) => {
  const { path, current } = versions;
  if (!TYPESCRIPT.test(path)) return "other";
  const now2 = convert(path, current);
  const before = convert(path, undone3);
  if (now2.state === "ok" && before.state === "ok") {
    return isSame3(path, now2.code, before.code) ? "same" : "other";
  }
  return now2.state === "unknown" || before.state === "unknown" ? "unknown" : "other";
};
var leftOut = (read3, part2, undone3) => {
  if (changesImportsOnly(read3.current, undone3)) return "imports";
  const isRemoval = part2.kind === "lines" && part2.start === part2.end;
  const base2 = isRemoval ? read3.base() : null;
  if (!base2) return null;
  const end = part2.start + part2.replacement.length;
  const removal = { base: base2, current: read3.current, undone: undone3, start: part2.start, end };
  return bringsBackUnused(removal) ? "unused" : null;
};
var typesOnly = ({ versions, convert }, part2) => {
  const types = javaScript({ versions, convert }, undo(versions.current, [part2]));
  if (types === "same") return "same";
  return types === "unknown" ? "tried-untyped" : "tried";
};
var effectOf = (read3, part2) => {
  const { path, current } = read3.versions;
  const text = undo(current, [part2]);
  const tokens = scan(text, hasJsxIn(path));
  if (tokens && signature(tokens) === signature(read3.current)) return "same";
  const types = javaScript(read3, text);
  if (types === "same") return "same";
  const why = tokens && leftOut(read3, part2, tokens);
  if (why) return why;
  return types === "unknown" ? "tried-untyped" : "tried";
};
var judgeWith = (versions, convert) => {
  const { path, base: base2, current } = versions;
  const tokens = scan(current, hasJsxIn(path));
  if (!tokens) return (part2) => typesOnly({ versions, convert }, part2);
  const scanned2 = /* @__PURE__ */ new Map();
  const readBase = () => {
    if (!scanned2.has(base2)) scanned2.set(base2, scan(base2, hasJsxIn(path)));
    return scanned2.get(base2) ?? null;
  };
  const read3 = { versions, convert, current: tokens, base: readBase };
  return (part2) => effectOf(read3, part2);
};

// src/unnoticed/functions.ts
var DERIVED = "{ super(...arguments); }";
var BEFORE_STATEMENT = /* @__PURE__ */ new Set(["", ";", "{", "}"]);
var startsStatement2 = (shape, at4) => (shape.tokens[at4]?.isAfterNewline ?? false) || BEFORE_STATEMENT.has(shape.text(at4 - 1));
var declarationAt = (shape, keyword) => {
  if (shape.text(keyword) !== "function") return null;
  const name2 = shape.text(keyword + 1) === "*" ? keyword + 2 : keyword + 1;
  const head = headBefore(shape, keyword);
  if (shape.tokens[name2]?.kind !== "word" || !startsStatement2(shape, head)) return null;
  const body = bodyOfFunction(shape, keyword);
  return body ? { head, name: name2, body } : null;
};
var isAssignment = (shape, at4) => {
  const before = shape.tokens[at4 - 1];
  const isJoined = before?.end === shape.tokens[at4]?.start;
  return shape.text(at4) === "=" && !(isJoined && ["<", ">"].includes(before?.text ?? ""));
};
var endsReach = (shape, at4) => {
  const token = shape.tokens[at4];
  return token?.text === ";" || Boolean(token?.isAfterNewline && STATEMENTS.has(token.text));
};
var reachOf = (shape, arrow) => {
  const around2 = shape.parent(arrow);
  const close3 = around2 < 0 ? shape.tokens.length : shape.partner(around2);
  const visit2 = [arrow + 1];
  for (const at4 of visit2) {
    if (at4 >= close3 || endsReach(shape, at4)) return Math.min(at4, close3) - 1;
    visit2.push(past(shape, at4));
  }
  return close3;
};
var anyBodyAt = (shape, at4) => {
  const text = shape.text(at4);
  if (text === "function") return bodyOfFunction(shape, at4);
  if (text !== "=>") return methodAt(shape, at4)?.body ?? null;
  const body = bodyOfArrow(shape, at4, isAssignment);
  if (body) return body;
  return { from: at4 + 1, to: reachOf(shape, at4), isBlock: false };
};
var declaredAt3 = (shape, at4) => declarationAt(shape, at4) ?? methodAt(shape, at4) ?? givenAt(shape, at4);
var outermost = (shape) => {
  const ends = [-1];
  const found2 = [];
  const opening3 = /* @__PURE__ */ new Map();
  for (const at4 of shape.tokens.keys()) {
    const end = Math.max(ends.at(-1) ?? -1, opening3.get(at4) ?? -1);
    ends.push(end);
    if (at4 <= end) continue;
    const declared3 = declaredAt3(shape, at4);
    if (declared3) found2.push(declared3);
    const body = anyBodyAt(shape, at4);
    if (body) opening3.set(body.from, Math.max(body.to, opening3.get(body.from) ?? -1));
  }
  return found2;
};
var ownsLines = (shape, { head, body }) => {
  const after = [";", ","].includes(shape.text(body.to + 1)) ? body.to + 2 : body.to + 1;
  const next2 = shape.tokens[after];
  const first2 = shape.tokens[head];
  return (first2?.isAfterNewline ?? false) && (next2?.isAfterNewline ?? true);
};
var emptyOf = (shape, { name: name2, body }) => {
  if (!body.isBlock) return "undefined";
  const isSuper = shape.text(name2) === "constructor" && shape.isDerived(shape.parent(name2));
  return isSuper ? DERIVED : "{}";
};
var linesOf3 = (source) => {
  const breaks = [...source.matchAll(/\n/g)].map(({ index }) => index);
  const count3 = (offset, low, high) => {
    if (low >= high) return low + 1;
    const middle = low + high >> 1;
    return (breaks[middle] ?? offset) < offset ? count3(offset, middle + 1, high) : count3(offset, low, middle);
  };
  return (offset) => count3(offset, 0, breaks.length);
};
var namedFunctions = (source, tokens) => {
  const shape = shapeOf(tokens);
  const line = linesOf3(source);
  return outermost(shape).filter((declared3) => ownsLines(shape, declared3)).flatMap((declared3) => {
    const head = tokens[declared3.head];
    const first2 = tokens[declared3.body.from];
    const last = tokens[declared3.body.to];
    if (!head || !first2 || !last) return [];
    const empty = emptyOf(shape, declared3);
    const span = { start: first2.start, end: last.end, empty };
    return [{ ...span, line: line(head.start), endLine: line(last.end - 1) }];
  });
};

// src/unnoticed/split.ts
var DECLARATIONS = /\.d(?:\.[\w-]+)?\.[cm]?ts$/;
var partsIn = ({ path, base: base2, current, hunks }) => {
  if (DECLARATIONS.test(path)) return [];
  const tokens = scan(current, hasJsxIn(path));
  const functions = tokens ? namedFunctions(current, tokens) : [];
  return partsOf({ base: base2, current, hunks, functions });
};
var splitFile = (changed3, convert) => {
  const { path, from, kind, base: base2, current } = changed3;
  const source = { path, from, kind, base: base2, current };
  const judge3 = judgeWith(source, convert);
  const judged3 = partsIn(changed3).map((part2) => [part2, judge3(part2)]);
  const parts = judged3.flatMap(
    ([part2, effect]) => effect === "tried" || effect === "tried-untyped" ? [part2] : []
  );
  const leftOut2 = judged3.flatMap(
    ([part2, why]) => why === "imports" || why === "unused" ? [{ ...part2, why }] : []
  );
  const hasUncheckedTypes = judged3.some(([, effect]) => effect === "tried-untyped");
  return { file: { ...source, parts, leftOut: leftOut2 }, hasUncheckedTypes };
};

// src/unnoticed/steps.ts
var CHECKERS = new Set(
  "eslint biome prettier oxlint oxfmt xo standard stylelint dprint jshint tslint knip publint tsc tsgo vue-tsc flow".split(" ")
);
var READABLE2 = /* @__PURE__ */ new Set(["vitest", "jest", "tsc", "esbuild"]);
var WRAPPERS = new Set(
  "npx bunx pnpm yarn exec env cross-env c8 nyc time nice".split(" ")
);
var TEST_FILE3 = /(?:^|\/)(?:tests?|__tests__|spec)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/;
var PIECE8 = /"(?:\\.|[^"\\])*"|'[^']*'|&&|\|\||[;|&()\n]|[^\s;|&()"']+/g;
var BETWEEN2 = /* @__PURE__ */ new Set(["&&", "||", ";", "|", "&", "(", ")", "\n"]);
var stepsOf2 = (command3) => (command3.match(PIECE8) ?? []).reduce(
  (found2, piece) => {
    if (BETWEEN2.has(piece)) found2.push([]);
    else found2.at(-1)?.push(piece.replace(/^(["'])([\s\S]*)\1$/, "$2"));
    return found2;
  },
  [[]]
).filter((words) => words.length > 0);
var nameOf4 = (word2) => (word2.split(/[\\/]/).pop() ?? "").replace(/\.(?:cmd|exe|[cm]?js)$/, "");
var isBefore = (word2) => WRAPPERS.has(nameOf4(word2)) || /^(?:-|\w+=|\d+$)/.test(word2);
var programOf4 = (words) => {
  const at4 = words.findIndex((word2) => !isBefore(word2));
  return at4 < 0 ? words : words.slice(at4);
};
var isReadable2 = ([program2 = "", ...rest2]) => {
  if (READABLE2.has(nameOf4(program2))) return true;
  if (nameOf4(program2) !== "node") return false;
  const script = rest2.find((word2) => !word2.startsWith("-"));
  if (rest2.includes("--test") || script === void 0) return rest2.includes("--test");
  return TEST_FILE3.test(script) || READABLE2.has(nameOf4(script));
};
var scriptOf = (words) => {
  const [program2, ...rest2] = words;
  const isElsewhere = words.some((word2) => /^(?:-w|--workspaces?|--prefix)\b/.test(word2));
  if (program2 !== "npm" || isElsewhere) return null;
  const [verb, name2] = rest2.filter((word2) => !word2.startsWith("-"));
  if (verb === "test" || verb === "t") return "test";
  return verb === "run" || verb === "run-script" ? name2 ?? null : null;
};
var NONE2 = { checkers: [], unreadable: [] };
var merged2 = (all) => ({
  checkers: [...new Set(all.flatMap(({ checkers }) => checkers))],
  unreadable: [...new Set(all.flatMap(({ unreadable: unreadable3 }) => unreadable3))]
});
var followed = (name2, { scriptsAt, folder, seen }) => {
  const scripts = scriptsAt(folder);
  const key = `${folder}\0${name2}`;
  if (!Object.hasOwn(scripts, name2)) return null;
  if (seen.has(key)) return NONE2;
  const inside2 = { scriptsAt, folder, seen: /* @__PURE__ */ new Set([...seen, key]) };
  const runs = [`pre${name2}`, name2, `post${name2}`].map((each) => scripts[each] ?? "");
  return merged2(runs.map((command3) => readSteps(command3, inside2)));
};
var oneStep = (words, where3) => {
  const script = scriptOf(words);
  const inside2 = script === null ? null : followed(script, where3);
  if (inside2) return inside2;
  const program2 = programOf4(words);
  const name2 = nameOf4(program2[0] ?? "");
  return {
    checkers: CHECKERS.has(name2) ? [name2] : [],
    unreadable: isReadable2(program2) ? [] : [words.join(" ")]
  };
};
var readSteps = (command3, where3) => {
  const folders2 = [where3.folder];
  const found2 = stepsOf2(command3).map((words) => {
    const folder = folders2.at(-1) ?? "";
    if (words[0] !== "cd") return oneStep(words, { ...where3, folder });
    folders2.push(folder === "" ? words[1] ?? "" : `${folder}/${words[1] ?? ""}`);
    return NONE2;
  });
  return merged2(found2);
};
var stepsIn = (command3, scriptsAt) => readSteps(command3, { scriptsAt, folder: "", seen: /* @__PURE__ */ new Set() });

// src/unnoticed/io/commands.ts
import { readFileSync as readFileSync20 } from "node:fs";
import { join as join71 } from "node:path";
var scriptsIn = (root2) => (folder) => {
  const read3 = attempt(() => parseJson(readFileSync20(join71(root2, folder, "package.json"), "utf8")));
  const scripts = read3.ok && isRecord(read3.value) ? field(read3.value, "scripts") : null;
  if (!isRecord(scripts)) return {};
  return Object.fromEntries(
    Object.entries(scripts).flatMap(
      ([name2, command3]) => typeof command3 === "string" ? [[name2, command3]] : []
    )
  );
};
var testCommandOf = (root2, given) => given ?? ((scriptsIn(root2)("")["test"] ?? "").trim() === "" ? null : "npm test");
var warningsFor2 = (root2, command3) => stepsIn(command3, scriptsIn(root2));

// src/unnoticed/io/converter.ts
import { existsSync as existsSync31, realpathSync as realpathSync9 } from "node:fs";
import * as nodeModule from "node:module";
import { dirname as dirname11, join as join72 } from "node:path";
var UNKNOWN2 = { state: "unknown" };
var BROKEN2 = { state: "broken" };
var ES_NEXT = 99;
var COMMON_JS = 1;
var KEEP_JSX = 1;
var isTranspile = (value2) => typeof value2 === "function";
var load2 = (folder) => {
  const loaded = attempt(() => nodeModule.createRequire(join72(folder, "x.js"))(folder));
  if (!loaded.ok || !isRecord(loaded.value)) return null;
  const transpile = field(loaded.value, "transpileModule");
  return isTranspile(transpile) ? transpile : null;
};
var realOf2 = (path) => {
  const found2 = attempt(() => realpathSync9.native(path));
  return found2.ok ? found2.value : path;
};
var installed = (top2, folder) => {
  const here = join72(folder, "node_modules", "typescript");
  if (existsSync31(join72(here, "package.json"))) return here;
  const up2 = dirname11(folder);
  return folder === top2 || up2 === folder ? null : installed(top2, up2);
};
var isCommonJs = (path, source) => {
  const tokens = scan(source, hasJsxIn(path)) ?? [];
  const has = (first2, at4) => tokens.slice(at4, at4 + 4).some(({ text }) => text === "=") && tokens[at4]?.text === first2;
  return /\.cts$/.test(path) || tokens.some((token, at4) => {
    const isExport2 = token.text === "export" && tokens[at4 + 1]?.text === "=";
    return isExport2 || has("import", at4) && tokens[at4 + 1]?.kind === "word";
  });
};
var optionsFor = (path, source) => ({
  fileName: path,
  reportDiagnostics: true,
  compilerOptions: {
    target: ES_NEXT,
    module: isCommonJs(path, source) ? COMMON_JS : ES_NEXT,
    jsx: KEEP_JSX,
    removeComments: true,
    experimentalDecorators: true,
    emitDecoratorMetadata: true
  }
});
var byTypeScript = (transpile, path, source) => {
  const ran2 = attempt(() => transpile(source, optionsFor(path, source)));
  if (!ran2.ok || !isRecord(ran2.value)) return UNKNOWN2;
  const code = field(ran2.value, "outputText");
  if (listOf(field(ran2.value, "diagnostics")).length > 0) return BROKEN2;
  return typeof code === "string" ? { state: "ok", code } : UNKNOWN2;
};
var isStrip = (value2) => typeof value2 === "function";
var quietly = (strip2) => (source) => {
  const emit = process.emitWarning;
  Reflect.set(process, "emitWarning", (...warning2) => {
    if (!String(warning2[0]).includes("stripTypeScriptTypes"))
      Reflect.apply(emit, process, warning2);
  });
  try {
    return strip2(source);
  } finally {
    Reflect.set(process, "emitWarning", emit);
  }
};
var nodeStrip = () => {
  const strip2 = Reflect.get(nodeModule, "stripTypeScriptTypes");
  return isStrip(strip2) ? quietly(strip2) : null;
};
var refused3 = (error) => {
  const code = isRecord(error) ? field(error, "code") : null;
  return code === "ERR_INVALID_TYPESCRIPT_SYNTAX" ? BROKEN2 : UNKNOWN2;
};
var mayBeDecorated = (source) => scan(source, false)?.some(({ kind, text }) => kind === "punct" && text === "@") ?? true;
var byNode = (strip2, path, source) => {
  if (!strip2 || /\.tsx$/.test(path)) return UNKNOWN2;
  const ran2 = attempt(() => strip2(source));
  if (!ran2.ok) return refused3(ran2.error);
  if (typeof ran2.value !== "string" || mayBeDecorated(source)) return UNKNOWN2;
  return { state: "ok", code: ran2.value };
};
var converterFor = (top2, root2) => {
  const loaded = /* @__PURE__ */ new Map();
  const known = /* @__PURE__ */ new Map();
  const strip2 = nodeStrip();
  const transpileFor = (path) => {
    const folder = installed(realOf2(top2), realOf2(join72(root2, dirname11(path))));
    if (folder === null) return null;
    if (!loaded.has(folder)) loaded.set(folder, load2(folder));
    return loaded.get(folder) ?? null;
  };
  return (path, source) => {
    const [text, found2] = known.get(path) ?? [];
    if (found2 && text === source) return found2;
    const transpile = transpileFor(path);
    const converted = transpile ? byTypeScript(transpile, path, source) : byNode(strip2, path, source);
    if (!found2) known.set(path, [source, converted]);
    return converted;
  };
};

// src/unnoticed/io/read.ts
import { readFileSync as readFileSync21 } from "node:fs";
import { join as join73 } from "node:path";
var SOURCE = /\.(?:[cm]?[jt]s|[jt]sx)$/;
var NOT_COUNTED = /* @__PURE__ */ new Set([
  "state",
  "docs",
  "test",
  "lockfile",
  "generated"
]);
var NOT_LOOKED = { kind: "not-looked" };
var blob = (root2, id) => id === null ? "" : gitOutput(root2, ["cat-file", "blob", id]);
var isExact = (file, text) => !text.includes("�") || Buffer.from(text, "utf8").equals(readFileSync21(file));
var whole = (text) => {
  const count3 = linesWithEnds(text).length;
  return count3 === 0 ? [] : [{ oldAt: 0, oldCount: 0, at: 1, count: count3 }];
};
var textNow = (root2, path, rules) => {
  const content = contentAt(root2, path);
  if (content === null) return null;
  const judged3 = judgeFile(path, content, rules);
  if (judged3.kept) return judged3.text;
  if (judged3.why === "unreadable") throw new UnreadableFile(path);
  return null;
};
var presentFile = (place, file) => {
  const { root: root2, rules, hunks } = place;
  const { path, from, oldId } = file;
  const current = textNow(root2, path, rules);
  const base2 = blob(root2, oldId);
  if (current === null || base2.includes("�") || !isExact(join73(root2, path), current)) {
    return NOT_LOOKED;
  }
  const renamed = from === null ? "changed" : "moved";
  const kind = oldId === null ? "new" : renamed;
  const found2 = oldId === null ? whole(current) : hunks.get(path) ?? [];
  return { kind: "source", changed: { path, from, kind, base: base2, current, hunks: found2 } };
};
var readOne2 = (place, file) => {
  const ruled = judgeFile(file.path, { size: 0, read: () => "" }, place.rules);
  if (!ruled.kept) return NOT_COUNTED.has(ruled.why) ? { kind: "not-counted" } : NOT_LOOKED;
  if (!SOURCE.test(file.path) || file.isBinary) return NOT_LOOKED;
  if (file.kind !== "deleted") return presentFile(place, file);
  return { kind: "deleted", deleted: { path: file.path, base: blob(place.root, file.oldId) } };
};
var readSplit = (root2, base2, docPaths) => {
  const { files, hunks } = readDiff(root2, base2);
  const generated = generatedFiles(
    root2,
    files.map(({ path }) => path)
  );
  const rules = { docPaths, isGenerated: (path) => generated.has(path) };
  const read3 = files.map((file) => readOne2({ root: root2, rules, hunks }, file));
  const top2 = gitOutput(root2, ["rev-parse", "--show-toplevel"]).replace(/\n$/, "");
  const convert = converterFor(top2, root2);
  const split3 = read3.flatMap(
    (one) => one.kind === "source" ? [splitFile(one.changed, convert)] : []
  );
  return {
    files: split3.map(({ file }) => file),
    deleted: read3.flatMap((one) => one.kind === "deleted" ? [one.deleted] : []),
    notLooked: read3.filter(({ kind }) => kind === "not-looked").length,
    changed: files.length,
    hasUncheckedTypes: split3.some(({ hasUncheckedTypes }) => hasUncheckedTypes)
  };
};

// src/unnoticed/io/session.ts
import { join as join78, relative as relative8 } from "node:path";
import { realpathSync as realpathSync12 } from "node:fs";

// src/unnoticed/io/bench.ts
import { spawn as spawn4 } from "node:child_process";
import { rmSync as rmSync18, writeFileSync as writeFileSync14 } from "node:fs";
import { join as join75 } from "node:path";

// src/unnoticed/io/runner.ts
import { spawn as spawn3, spawnSync as spawnSync13 } from "node:child_process";
import { delimiter as delimiter2, join as join74, relative as relative7, isAbsolute as isAbsolute9 } from "node:path";
var MAX_OUTPUT_BYTES3 = 64 * 1024 * 1024;
var DRAIN_MS = 1e3;
var LATE = 124;
var Stopped = class extends Error {
};
var pathInCopy = (value2, { top: top2, folder }) => value2.split(delimiter2).map((entry2) => {
  const below2 = relative7(top2, entry2);
  const isOutside2 = !isAbsolute9(entry2) || below2.startsWith("..") || isAbsolute9(below2);
  return isOutside2 ? entry2 : join74(folder, below2);
}).join(delimiter2);
var commandEnv = (places) => Object.fromEntries([
  ...Object.entries(gitEnv()).filter(([name2]) => name2 !== "NODE_TEST_CONTEXT").map(([name2, value2]) => [
    name2,
    /^path$/i.test(name2) ? pathInCopy(value2 ?? "", places) : value2
  ]),
  ["CI", "1"],
  ["TMPDIR", places.temp],
  ["TMP", places.temp],
  ["TEMP", places.temp]
]);
var collector = () => {
  const chunks2 = [];
  const size = [0];
  const add2 = (chunk) => {
    chunks2.push(chunk);
    size.push((size.pop() ?? 0) + chunk.length);
    while ((size[0] ?? 0) > MAX_OUTPUT_BYTES3 && chunks2.length > 1) {
      size.push((size.pop() ?? 0) - (chunks2.shift()?.length ?? 0));
    }
  };
  return { add: add2, text: () => Buffer.concat(chunks2).toString("utf8") };
};
var stop = (child) => {
  if (process.platform !== "win32") child.kill("SIGTERM");
  else if (child.pid !== void 0) {
    spawnSync13("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  }
};
var runCommand = ({ command: command3, cwd, env, limitMs, signal }) => new Promise((resolve7, reject) => {
  if (signal.aborted) return reject(new Stopped());
  const runner = pluginFile("scripts", "lib", "run-check.mjs");
  const limit = String(Math.ceil(limitMs));
  const child = spawn3(process.execPath, [runner, command3, limit, "stop-left"], {
    cwd,
    env,
    stdio: ["ignore", "pipe", "pipe"]
  });
  const output2 = collector();
  child.stdout.on("data", output2.add);
  child.stderr.on("data", output2.add);
  const abort = () => stop(child);
  signal.addEventListener("abort", abort, { once: true });
  const settle = (code) => {
    signal.removeEventListener("abort", abort);
    if (signal.aborted) return reject(new Stopped());
    const text = output2.text();
    const isLate = code === LATE && text.includes("phaseproof: timed out after");
    resolve7({ code, isLate, output: text });
  };
  child.on("error", reject);
  child.on("exit", (code) => {
    const drained = setTimeout(() => {
      child.stdout.destroy();
      child.stderr.destroy();
    }, DRAIN_MS);
    child.on("close", () => {
      clearTimeout(drained);
      setImmediate(settle, code ?? 1);
    });
  });
});

// src/unnoticed/io/bench.ts
var BY_NODE = /\.[cm]?js$/;
var passesNodeCheck = (file, env) => new Promise((resolve7) => {
  const child = spawn4(process.execPath, ["--check", file], { env, stdio: "ignore" });
  child.on("error", () => resolve7(false));
  child.on("close", (code) => resolve7(code === 0));
});
var parsesByNode = async (path, text, { copy, env }) => {
  const kinds = path.endsWith(".js") ? [".mjs", ".cjs"] : [path.slice(path.lastIndexOf("."))];
  for (const kind of kinds) {
    const file = join75(copy.temp, `check${kind}`);
    writeFileSync14(file, text);
    const isParsed = await passesNodeCheck(file, env);
    rmSync18(file);
    if (isParsed) return true;
  }
  return false;
};
var benchIn = (setting) => {
  const { copy, below: below2, env, files, convert, signal, say: say2 } = setting;
  const current = new Map(files.map((file) => [file.path, file.current]));
  const write2 = (versions) => {
    for (const [path, text] of versions) copy.write(join75(below2, path), text);
  };
  const restore2 = (versions) => write2(new Map([...versions.keys()].map((path) => [path, current.get(path) ?? ""])));
  const parsesNow = /* @__PURE__ */ new Map();
  const byNode2 = async (path, text) => {
    const isParsed = parsesNow.get(path) ?? parsesByNode(path, current.get(path) ?? "", setting);
    parsesNow.set(path, isParsed);
    return await isParsed && !await parsesByNode(path, text, setting);
  };
  return {
    run: async (command3, versions, limitMs) => {
      write2(versions);
      const cwd = join75(copy.folder, below2);
      const run3 = await runCommand({ command: command3, cwd, env, limitMs, signal });
      restore2(versions);
      return run3;
    },
    breaksSyntax: async (path, text) => {
      if (BY_NODE.test(path)) return byNode2(path, text);
      const now2 = convert(path, current.get(path) ?? "");
      return now2.state !== "broken" && convert(path, text).state === "broken";
    },
    now: () => Date.now(),
    say: say2
  };
};

// src/unnoticed/io/copy.ts
import { copyFileSync as copyFileSync5, existsSync as existsSync32, lstatSync as lstatSync22, mkdirSync as mkdirSync20, mkdtempSync as mkdtempSync5, readlinkSync as readlinkSync4 } from "node:fs";
import { realpathSync as realpathSync10, rmSync as rmSync19, statSync as statSync13, symlinkSync, utimesSync, writeFileSync as writeFileSync15 } from "node:fs";
import { tmpdir as tmpdir3 } from "node:os";
import { dirname as dirname12, join as join76 } from "node:path";
var copyOne2 = (from, to) => {
  const found2 = attempt(() => lstatSync22(from));
  if (!found2.ok) return;
  mkdirSync20(dirname12(to), { recursive: true });
  if (found2.value.isSymbolicLink()) {
    const isFolder3 = attempt(() => statSync13(from).isDirectory());
    symlinkSync(readlinkSync4(from), to, isFolder3.ok && isFolder3.value ? "dir" : "file");
  } else if (found2.value.isDirectory()) {
    mkdirSync20(to, { recursive: true });
    if (existsSync32(join76(from, ".git"))) copyFiles(from, to, []);
  } else {
    copyFileSync5(from, to);
  }
};
var copyFiles = (top2, folder, skipped) => {
  const untracked = untrackedFiles2(top2).filter(
    (path) => !skipped.some((each) => path === each || path.startsWith(`${each}/`))
  );
  for (const path of /* @__PURE__ */ new Set([...trackedFiles(top2), ...untracked])) {
    copyOne2(join76(top2, path), join76(folder, path));
  }
};
var writer = (folder) => {
  const times2 = [0];
  return (path, text) => {
    const file = join76(folder, path);
    writeFileSync15(file, text);
    const seconds2 = Math.max(Math.ceil(Date.now() / 1e3), (times2.pop() ?? 0) + 1);
    times2.push(seconds2);
    utimesSync(file, seconds2, seconds2);
  };
};
var removeFolder = (folder) => attempt(() => rmSync19(folder, { recursive: true, force: true, maxRetries: 5 })).ok;
var makeCopy = (top2, skipped) => {
  const base2 = realpathSync10.native(mkdtempSync5(join76(tmpdir3(), "pp-")));
  const [folder, temp] = [join76(base2, "c"), join76(base2, "t")];
  const filled3 = attempt(() => {
    mkdirSync20(folder);
    mkdirSync20(temp);
    copyFiles(top2, folder, skipped);
  });
  if (!filled3.ok) {
    removeFolder(base2);
    throw filled3.error;
  }
  return { folder, temp, write: writer(folder), remove: () => void removeFolder(base2) };
};

// src/unnoticed/io/modules.ts
import { spawn as spawn5 } from "node:child_process";
import { existsSync as existsSync33, mkdirSync as mkdirSync21, readdirSync as readdirSync18, realpathSync as realpathSync11, rmSync as rmSync20 } from "node:fs";
import { statSync as statSync14, symlinkSync as symlinkSync2 } from "node:fs";
import { join as join77 } from "node:path";
var cloned = (from, to) => new Promise((resolve7) => {
  const child = spawn5("cp", ["-Rc", from, to], { stdio: "ignore" });
  child.on("error", () => resolve7(false));
  child.on("close", (code) => resolve7(code === 0));
});
var isFolder2 = (path) => {
  const found2 = attempt(() => statSync14(path));
  return found2.ok && found2.value.isDirectory();
};
var link = (from, to) => symlinkSync2(from, to, "junction");
var linkPackages = (from, to) => {
  mkdirSync21(to, { recursive: true });
  for (const name2 of readdirSync18(from)) {
    const source = join77(from, name2);
    if (name2.startsWith("@")) linkPackages(source, join77(to, name2));
    else if ((name2 === ".bin" || !name2.startsWith(".")) && isFolder2(source)) {
      link(source, join77(to, name2));
    }
  }
};
var bringModules = async (from, to, platform) => {
  rmSync20(to, { recursive: true, force: true });
  const real = realpathSync11.native(from);
  if (platform === "darwin" && await cloned(real, to)) return;
  rmSync20(to, { recursive: true, force: true });
  linkPackages(real, to);
};
var modulesOnTheWay = (top2, below2) => {
  const parts = below2.split("/").filter(Boolean);
  return Array.from(
    { length: parts.length + 1 },
    (_, depth) => [...parts.slice(0, depth), "node_modules"].join("/")
  ).filter((path) => existsSync33(join77(top2, path)));
};

// src/unnoticed/io/session.ts
var LEAST_RUN_MS = 5e3;
var SIGNALS2 = ["SIGINT", "SIGTERM", "SIGHUP"];
var refused4 = (reason2, output2) => ({ state: "refused", reason: reason2, tail: outputTail(output2, void 0) });
var install2 = async (session, env) => {
  const { options, copy, limits, below: below2, signal } = session;
  if (options.setup === null) return null;
  options.say("running --setup in the copy");
  const cwd = join78(copy.folder, below2);
  const limitMs = limits.firstMs;
  const run3 = await runCommand({ command: options.setup, cwd, env, limitMs, signal });
  if (run3.isLate) return refused4("setup-late", run3.output);
  return run3.code === 0 ? null : refused4("setup-fails", run3.output);
};
var inCopy = async (session) => {
  const { options, copy, limits, below: below2, signal } = session;
  const { top: top2, files, say: say2 } = options;
  const places = { top: top2, folder: copy.folder, temp: copy.temp };
  if (options.setup === null) {
    say2("bringing node_modules into the copy");
    for (const path of modulesOnTheWay(top2, below2)) {
      await bringModules(join78(top2, path), join78(copy.folder, path), process.platform);
    }
  }
  const env = commandEnv(places);
  const failed3 = await install2(session, env);
  if (failed3) return failed3;
  const convert = converterFor(copy.folder, join78(copy.folder, below2));
  const bench = benchIn({ copy, below: below2, env, files, convert, signal, say: say2 });
  const look2 = await lookAt(bench, limits, options);
  if (signal.aborted) throw new Stopped();
  return "reason" in look2 ? refused4(look2.reason, look2.output) : { state: "ran", ...look2 };
};
var watchSignals = (stop2) => {
  const abort = () => stop2.abort();
  const ignore = () => {
  };
  for (const signal of SIGNALS2) process.on(signal, abort);
  for (const stream of [process.stdout, process.stderr]) stream.on("error", ignore);
  return () => {
    for (const signal of SIGNALS2) process.off(signal, abort);
    for (const stream of [process.stdout, process.stderr]) stream.off("error", ignore);
  };
};
var belowTop = (top2, root2) => toForwardSlashes(relative8(realpathSync12.native(top2), realpathSync12.native(root2)));
var withCopy = async (options, signal) => {
  const started = Date.now();
  const limits = {
    firstMs: options.firstLimitMs ?? CHECK_TIMEOUT_MS,
    leastMs: LEAST_RUN_MS,
    deadline: started + options.minutes * 6e4
  };
  const below2 = belowTop(options.top, options.root);
  const modules = modulesOnTheWay(options.top, below2);
  options.say("copying the project");
  const copy = makeCopy(options.top, modules);
  try {
    return await inCopy({ options, copy, limits, below: below2, signal });
  } finally {
    copy.remove();
  }
};
var runUnnoticed = async (options) => {
  if (options.files.every(({ parts }) => parts.length === 0)) {
    return { state: "ran", ...EMPTY_LOOK };
  }
  const stop2 = new AbortController();
  const unwatch = watchSignals(stop2);
  const say2 = (what) => void attempt(() => options.say(what));
  try {
    return await withCopy({ ...options, say: say2 }, stop2.signal);
  } catch (error) {
    if (error instanceof Stopped) return { state: "stopped" };
    throw error;
  } finally {
    unwatch();
  }
};

// src/cli/unnoticed-args.ts
var UNNOTICED_USAGE = `usage: phaseproof unnoticed [base] [--test "<cmd>"] [--then "<cmd>"] [--setup "<cmd>"] [--minutes <n>]
  --test     the command to run; without it "npm test"
  --then     a slower command for a second look at what is still unnoticed
  --setup    run once in the copy first; node_modules is not brought over then, so it has to install too
  --minutes  the time limit, 10 without it`;
var OPTIONS = /* @__PURE__ */ new Set(["--test", "--then", "--setup", "--minutes"]);
var DEFAULT_MINUTES = 10;
var bad2 = (problem3) => ({ ok: false, problem: problem3 });
var problemIn2 = (bases, values) => {
  const blank2 = [...values].find(([, value2]) => value2.trim() === "" || value2.startsWith("--"));
  if (blank2) return `${blank2[0]} needs a value after it`;
  const minutes = Number(values.get("--minutes") ?? DEFAULT_MINUTES);
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return "--minutes takes a number above 0, such as --minutes 20";
  }
  return bases.length > 1 ? "only one base can be given" : null;
};
var askedFrom = (bases, values) => {
  const problem3 = problemIn2(bases, values);
  if (problem3 !== null) return bad2(problem3);
  const [base2 = null] = bases;
  const [test = null, then = null, setup = null] = ["--test", "--then", "--setup"].map(
    (name2) => values.get(name2) ?? null
  );
  const minutes = Number(values.get("--minutes") ?? DEFAULT_MINUTES);
  return { ok: true, asked: { base: base2, test, then, setup, minutes } };
};
var unnoticedArgs = (args) => {
  const bases = [];
  const values = /* @__PURE__ */ new Map();
  const waiting2 = [];
  for (const arg of args) {
    const option = waiting2.pop();
    if (option !== void 0) values.set(option, arg);
    else if (!arg.startsWith("-")) bases.push(arg);
    else if (!OPTIONS.has(arg)) return bad2(`there is no option "${arg}"`);
    else if (values.has(arg)) return bad2(`${arg} is given twice`);
    else waiting2.push(arg);
  }
  const [unfilled] = waiting2;
  return unfilled === void 0 ? askedFrom(bases, values) : bad2(`${unfilled} needs a value after it`);
};

// src/cli/unnoticed-entries.ts
var CODE_LINES = 3;
var LINE_LENGTH = 120;
var short2 = (text) => {
  const safe = printable(text.trimEnd());
  return safe.length > LINE_LENGTH ? `${safe.slice(0, LINE_LENGTH)}...` : safe;
};
var block2 = (given) => {
  const lines3 = given.map((line) => line.replaceAll("	", "  "));
  const first2 = lines3.findIndex((line) => line.trim() !== "");
  if (first2 < 0) return [];
  const kept2 = lines3.slice(first2, lines3.findLastIndex((line) => line.trim() !== "") + 1);
  const indent2 = Math.min(
    ...kept2.filter((line) => line.trim() !== "").map((line) => line.search(/\S/))
  );
  return kept2.map((line) => line.slice(indent2));
};
var shown4 = (lines3, mark3) => {
  const more = lines3.length > CODE_LINES ? ["..."] : [];
  return [...lines3.slice(0, CODE_LINES).map((line) => short2(`${mark3}${line}`)), ...more];
};
var codeOf4 = (file, part2) => {
  const own2 = file.current.split(/\r?\n/).slice(part2.line - 1, part2.endLine);
  const now2 = part2.start === part2.end ? [] : block2(own2);
  return now2.length ? shown4(now2, "") : shown4(block2(part2.replacement.split(/\r?\n/)), "- ");
};
var WHY = {
  syntax: "the file does not parse without it",
  "did-not-finish": "the tests did not finish",
  load: "the code could not load or compile",
  name: "a name went missing",
  "export-own": "undoing it takes an export away",
  "export-other": "another file lost an export that this may still ask for"
};
var IN_COPY = /(?:file:\/{2,3})?[^\s'"(]*[\\/]pp-\w{6}[\\/]+c[\\/]+/g;
var whyWords = (why) => {
  if (why.kind === "load" || why.kind === "name") {
    return `${WHY[why.kind]}: ${short2(why.line.replace(IN_COPY, ""))}`;
  }
  return why.kind === "export-other" ? `${WHY[why.kind]}: ${printable(why.path)}` : WHY[why.kind];
};
var entryOf3 = ({ file, part: part2, answer: answer5, isQuickOnly }) => {
  const mark3 = isQuickOnly ? "  (seen by the quick tests only)" : "";
  const why = answer5.result === "inconclusive" ? [`    why: ${whyWords(answer5.why)}`] : [];
  const code = codeOf4(file, part2).map((line) => `      ${line}`);
  return [`  ${printable(file.path)}:${part2.line}${mark3}`, ...why, ...code].join("\n");
};

// src/cli/unnoticed-report.ts
var counted2 = (count3, one, many = `${one}s`) => `${count3} ${count3 === 1 ? one : many}`;
var leftOutLines = ({ files, deleted, notLooked }) => {
  const leftOut2 = files.reduce((sum, file) => sum + file.leftOut.length, 0);
  const were = (count3) => count3 === 1 ? "was" : "were";
  return [
    leftOut2 && `${counted2(leftOut2, "change")} left out: ${leftOut2 === 1 ? "it only changes imports, or brings" : "they only change imports, or bring"} back code that nothing uses.`,
    deleted && `${counted2(deleted, "deleted file")} ${were(deleted)} not tried.`,
    notLooked && `${counted2(notLooked, "changed file")} not looked at: only JavaScript and TypeScript are tried.`
  ].filter((line) => typeof line === "string");
};
var startLines = ({ startsAt }) => startsAt === null ? [] : [`Paths start at ${printable(startsAt)}, not at the folder you are in.`];
var nothingToTry = (findings) => [
  `Nothing to try. What changed since ${findings.since} is comments, types, tests, docs, generated or deleted files, other languages, or changes without an effect.`,
  ...leftOutLines(findings)
].join("\n");
var headline = ({ look: look2 }) => {
  if (look2.isOverBeforeAny) {
    return [
      "The time limit was over before any part was tried. Name a quicker command with --test, or give it more --minutes."
    ];
  }
  if (look2.nothingNoticed === null) return [];
  if (look2.nothingNoticed === "any") return ["No test notices any of this change."];
  const count3 = look2.notLoaded.length;
  const notLoaded = count3 ? ` ${counted2(count3, "changed file")} ${count3 === 1 ? "is" : "are"} not loaded.` : "";
  return [`No test notices the changes in the files the tests read.${notLoaded}`];
};
var SECTIONS = [
  ["unnoticed", "UNNOTICED", "The tests still pass without these. Read them first."],
  [
    "not-loaded",
    "NOT LOADED",
    "The tests pass even with the whole file broken on purpose, so they never read it."
  ],
  ["inconclusive", "INCONCLUSIVE", "These say nothing about the tests. Check them yourself."],
  [
    "not-tried",
    "NOT TRIED",
    "The time limit came first. Run again with more --minutes or a quicker --test."
  ]
];
var notLoadedHints = ({ look: look2, asked: asked2 }) => [
  asked2.test !== null && "These are the files your --test command does not read. The full tests may read them.",
  asked2.setup === null && 'In a workspace, node_modules can link back to your own project, and then the copy is not read: name your install command with --setup "<cmd>".',
  look2.suggestsNoWatchman && "The output names watchman, which can leave the tests without their files: add --no-watchman to the test command."
].flatMap((line) => line === false ? [] : [`  ${line}`]);
var sections = (findings) => SECTIONS.flatMap(([result, heading3, what]) => {
  const found2 = findings.look.tried.filter(({ answer: answer5 }) => answer5.result === result);
  if (found2.length === 0) return [];
  const hints = result === "not-loaded" ? notLoadedHints(findings) : [];
  return ["", `${heading3} (${found2.length}): ${what}`, ...hints, ...found2.map(entryOf3)];
});
var countOf3 = ({ look: look2 }, result) => look2.tried.filter(({ answer: answer5 }) => answer5.result === result).length;
var countLine = (findings) => ["noticed", "unnoticed", "inconclusive", "not-loaded", "not-tried"].map((result) => `${countOf3(findings, result)} ${result.replace("-", " ")}`).join(", ");
var secondLines = ({ look: { second } }) => {
  if (second.state === "skipped-time") {
    return ["The second look was skipped: the time limit was already over."];
  }
  if (second.state !== "failed") return [];
  const why = second.reason === "tests-late" ? "did not finish within 10 minutes" : "failed before anything was undone";
  return [`The second look failed, so the first answers stand: the --then command ${why}.`];
};
var warningLines = ({ warned, asked: asked2 }) => warned.flatMap(({ option, steps: { checkers, unreadable: unreadable3 } }) => {
  const from = option === "--test" && asked2.test === null ? "npm test" : `the ${option} command`;
  const named5 = unreadable3.map((step7) => `"${printable(step7)}"`).join(" and ");
  return [
    checkers.length > 0 && `${from} also runs ${checkers.join(", ")}, which can fail on an undone part and make it look noticed. Name the tests alone with ${option}.`,
    named5 !== "" && `phaseproof cannot read the failures of ${named5} (in ${from}), so a broken import may count as noticed.`
  ].filter((line) => typeof line === "string");
});
var noteLines = (findings) => {
  const { look: look2, asked: asked2, hasUncheckedTypes } = findings;
  const hasUnnoticed = countOf3(findings, "unnoticed") > 0;
  return [
    ...secondLines(findings),
    hasUnnoticed && asked2.test !== null && asked2.then === null && 'A quick --test leaves tests out. Add --then "<your full test command>" to try the unnoticed parts again.',
    ...warningLines(findings),
    hasUnnoticed && hasUncheckedTypes && "Some unnoticed parts may change only types: neither the project's TypeScript nor Node could tell here.",
    look2.hasSkippedTests && "The tests report skipped tests. A change that only a skipped test checks looks unnoticed.",
    '"Noticed" means a test failed, not that the test is good or the change is right. A refactor that keeps behaviour shows up as unnoticed.'
  ].filter((line) => typeof line === "string");
};
var unnoticedReport = (findings) => {
  if (findings.files.every(({ parts }) => parts.length === 0)) return nothingToTry(findings);
  return [
    ...headline(findings),
    `Compared with ${findings.since}.`,
    ...startLines(findings),
    ...sections(findings),
    "",
    countLine(findings),
    ...leftOutLines(findings),
    "",
    ...noteLines(findings)
  ].join("\n");
};

// src/cli/unnoticed-words.ts
var noTestCommand = (root2) => `there is no test command to run: there is no package.json with a test script in ${printable(root2)}, where the tests run. Name one with --test "<cmd>".`;
var STOPPED = "stopped before the end, so there is no result. The copy was removed and your project was not changed.";
var WHY2 = {
  "tests-fail": "the tests fail before anything is undone (or pass only once), so nothing was tried. The end of the run that failed:",
  "tests-late": "the tests did not finish within 10 minutes with nothing undone, and were stopped, so nothing was tried. The end of what they printed:",
  "setup-fails": "--setup failed in the copy, so nothing was tried. The end of what it printed:",
  "setup-late": "--setup did not finish within 10 minutes and was stopped, so nothing was tried. The end of what it printed:"
};
var COPY = "The tests ran in a copy of your project, which is not a git repository and does not hold the files git ignores.";
var INSTALLS = "node_modules is not brought into the copy when --setup is given, so that command has to install as well";
var testsFailFix = (hasSetup) => {
  const setup = hasSetup ? `Check your --setup command: ${INSTALLS}.` : `If they need an install or a build there, name it with --setup "<cmd>" (${INSTALLS}).`;
  return `${COPY} ${setup} If some tests need git, give a --test that leaves them out.`;
};
var NEXT = {
  "tests-late": `${COPY} Name a quicker command with --test, or one that does not keep watching for changes.`,
  "setup-fails": `Fix the command and run this again. ${INSTALLS}.`,
  "setup-late": "Name a quicker command with --setup, or one that does not keep watching for changes."
};
var runRefusal = ({ reason: reason2, tail: tail3, hasSetup, startsAt }) => {
  const next2 = reason2 === "tests-fail" ? testsFailFix(hasSetup) : NEXT[reason2];
  const where3 = startsAt === null ? "" : ` The command ran in ${printable(startsAt)}, not in the folder you are in.`;
  const printed2 = tail3.trim() === "" ? "(it printed nothing)" : tail3.trimEnd();
  return `${WHY2[reason2]}

${printed2}

${next2}${where3}`;
};
var runFailed = (error) => `the run could not be finished (${gitSaid(error)}), so there is no result. Your project was not changed, and the copy was removed. Fix what that names, then run this again.`;

// src/cli/io/commands/unnoticed.ts
var STOPPED_CODE = 130;
var callOf = (folder, args) => {
  const parsed2 = unnoticedArgs(args);
  if (!parsed2.ok) return refuse(`${parsed2.problem}.
${UNNOTICED_USAGE}`);
  const { asked: asked2 } = parsed2;
  const base2 = findBase(folder, asked2.base);
  if (!base2.ok) return refuse(affectedRefusal(base2, asked2.base));
  return { folder, root: rootOf(folder), asked: asked2, base: base2 };
};
var splitOf = ({ root: root2, base: base2, asked: asked2 }) => {
  const read3 = attempt(() => readSplit(root2, base2.commit, loadConfig(root2).docPaths));
  if (read3.ok) return read3.value;
  return refuse(affectedRefusal({ reason: "git-failed", error: read3.error }, asked2.base));
};
var warnedIn = ({ root: root2 }, test, then) => {
  const commands = [
    ["--test", test],
    ["--then", then]
  ];
  return commands.flatMap(
    ([option, command3]) => command3 === null ? [] : [{ option, steps: warningsFor2(root2, command3) }]
  );
};
var startOf2 = ({ folder, root: root2 }) => toProjectPath(root2, folder) === null ? null : root2;
var reportOf = (call3, split3, ran2) => {
  const { asked: asked2, base: base2 } = call3;
  const { files, deleted, notLooked, hasUncheckedTypes } = split3;
  const since = sinceWords(base2, asked2.base);
  const startsAt = startOf2(call3);
  const found2 = { files, deleted: deleted.length, notLooked, hasUncheckedTypes };
  return printed(unnoticedReport({ ...found2, ...ran2, since, startsAt, asked: asked2 }));
};
var tried2 = async (call3, split3, { progress = () => {
} }) => {
  const { root: root2, asked: asked2 } = call3;
  const test = testCommandOf(root2, asked2.test) ?? refuse(noTestCommand(root2));
  const { then, setup, minutes } = asked2;
  const top2 = gitOutput(root2, ["rev-parse", "--show-toplevel"]).replace(/\n$/, "");
  const options = { ...split3, top: top2, root: root2, test, then, setup, minutes, say: progress };
  const run3 = await runUnnoticed(options).catch((error) => refuse(runFailed(error)));
  if (run3.state === "stopped") return { err: message2(STOPPED), code: STOPPED_CODE };
  if (run3.state === "refused") {
    const { reason: reason2, tail: tail3 } = run3;
    const startsAt = startOf2(call3);
    return refuse(runRefusal({ reason: reason2, tail: tail3, hasSetup: setup !== null, startsAt }));
  }
  return reportOf(call3, split3, { look: run3, warned: warnedIn(call3, test, then) });
};
var unnoticed = async (found2, args, context) => {
  const call3 = callOf(context.folder ?? found2, args);
  const split3 = splitOf(call3);
  if (split3.changed === 0) {
    const since = sinceWords(call3.base, call3.asked.base);
    const place = { isBelowTop: isBelowTop(call3.root), lastCommit: lastCommitAt(call3.root) };
    return printed(unchangedWords(since, place));
  }
  if (split3.files.every(({ parts }) => parts.length === 0)) {
    return reportOf(call3, split3, { look: EMPTY_LOOK, warned: [] });
  }
  return tried2(call3, split3, context);
};

// src/cli/io/commands/index.ts
var COMMANDS2 = {
  init,
  status: status2,
  approve,
  check,
  gate,
  facts: facts3,
  affected,
  unnoticed,
  roles,
  block,
  allow,
  providers,
  review,
  install,
  uninstall,
  hosts,
  stack,
  sim,
  proof,
  doctor: doctor2,
  report: report4,
  next
};

// src/cli/usage.ts
var USAGE9 = `usage: phaseproof <command>

  init [--check "<cmd>"]... [--phase NN]
                              start tracking this project (checks run before every gate)
  status                      current phase and what it is waiting on
  approve <phase> [--quick] [--new-base]
                              owner sign-off that opens code for a phase (also clears a block)
  check [phase]               run the configured checks and record the result
  gate <phase>                re-run checks, read the code review, close the phase
  block [phase]               stop the phase after a failed code review until the owner decides
  next                        move to the next phase once the gate has passed
  roles [set <role> <model> [--effort <level>] | preset <default|lean|max>]
                              which model and effort each agent runs on, or change them
  facts [path]... | --since [base]
                              facts in docs/learnings.md and ADRs bound to these files,
                              or to the code changed since the approval's base
  affected [base] [--all]     the files that use what you changed and that you did not change,
                              found by name; works in any git repository, without init
  unnoticed [base] [--test "<cmd>"] [--then "<cmd>"] [--setup "<cmd>"] [--minutes <n>]
                              which parts of your change the tests still pass without, each undone
                              in a temporary copy; works in any git repository, without init
                              (with --setup, node_modules is not brought over: it has to install too)
  allow <provider> | allow --remove <provider>
                              owner only: let a reviewer from another AI see the phase
  providers                   the outside reviewers phaseproof knows, and which are allowed
  review docs|code [--only <provider>] [--outside-only]
                              ask each allowed reviewer and save its reply; the first review too
                              where the script fetches it (--outside-only skips that one)
  install <host> | uninstall <host>
                              owner only: put the write gate into codex, copilot, gemini or antigravity, or take it out
  hosts                       every tool phaseproof knows, and how far each is supported
  stack                       map what this project talks to (databases, queues, outside APIs)
                              from its files, and write .phaseproof/stack.json
  sim init [--mock <api>=<spec>@<service>.<KEY>]... | up | down | status [--calls <api>]
                              write a first sim/ from the stack map, run the whole system in Docker
                              with the network cut off and outside APIs mocked, stop it, inspect it
  sim run [--ref base|head] [--before-image <service>=<image>]... [scenario...]
                              build the images, run the scenarios in the sealed simulation, write the record
  sim compare [--before-image <service>=<image>]... [scenario...]
                              run the scenarios against the before image (twice) and the after image
  sim pull-browser [--check]  the browser image the simulation's browser steps run in: name and size, and
                              (without --check) the download, which is large; the owner says yes first
  proof [--no-run] [--zip] [--single-file] [--out <folder>] [--before-image <service>=<image>]...
                              run the compare and write the report a tester opens, with its screenshots
                              and videos, in .phaseproof/proof/, and the record the gate reads
  sim drift                   what the mocks answered in the last sealed run against what the real
                              APIs answered in the last online run, call by call
  sim run --online [scenario...] | sim up --online
                              owner only, in a terminal: the same with the network on and real requests
  doctor                      check the setup and say what to fix
  report                      what the reviews and gates caught, phase by phase`;

// src/cli/io/main.ts
var OWNER_COMMANDS = /* @__PURE__ */ new Set(["approve", "allow", "install", "uninstall"]);
var hasTerminal = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);
var printersFor = (isShort3, { out, err }) => isShort3 ? { out: (text) => out(phrase(text)), err: (text) => err(phrase(text)) } : { out, err };
var ownerOnly = (what) => message2(
  `${what} belongs to the owner and needs a terminal. Type it yourself in a terminal window; it does not run from a script, a pipe or an agent's shell.`
);
var onlineRefusal = (sub) => message2(
  `sim ${sub} --online belongs to the owner and needs a terminal. It sends real requests with real keys: type it yourself in a terminal window; it does not run from a script, a pipe or an agent's shell.`
);
var finish2 = (outcome2, { out, err }) => {
  if (outcome2.out !== void 0) out(outcome2.out);
  if (outcome2.err !== void 0) err(outcome2.err);
  return outcome2.code ?? 0;
};
var failed2 = (error, { err }) => {
  const isPhaseNumber = error instanceof Error && error.message.startsWith("not a phase number");
  if (!(error instanceof Refusal) && !isPhaseNumber) throw error;
  err(message2(error instanceof Error ? error.message : ""));
  return 1;
};
var runCommand2 = (cmd, args, { root: root2, context, printers }) => {
  try {
    const done = cmd(root2, args, context);
    if (done instanceof Promise) {
      return done.then(
        (outcome2) => finish2(outcome2, printers),
        (error) => failed2(error, printers)
      );
    }
    return finish2(done, printers);
  } catch (error) {
    return failed2(error, printers);
  }
};
var barred = ({ name: name2, args, isOnline }, options) => {
  const { shortName = false, terminal = hasTerminal } = options;
  if (isOnline && !hasTerminal()) return onlineRefusal(`${args[0]}`);
  return shortName && OWNER_COMMANDS.has(name2) && !terminal() ? ownerOnly(name2) : null;
};
var ioFor = (isOnline, { terminal = hasTerminal, env, confirm }) => {
  if (isOnline) return { terminal: hasTerminal };
  const given = {
    ...env === void 0 ? {} : { env },
    ...confirm === void 0 ? {} : { confirm }
  };
  return { ...given, terminal };
};
var usage2 = (name2, { out, err }) => {
  (name2 ? err : out)(USAGE9);
  return name2 ? 2 : 0;
};
var main = (argv, options) => {
  const { root: root2 = process.cwd(), out, err, engine, shortName = false } = options;
  const [name2, ...args] = argv;
  const printers = printersFor(shortName || hostsOther(root2), { out, err });
  const isKnown = name2 !== void 0 && Object.hasOwn(COMMANDS2, name2);
  const cmd = isKnown ? COMMANDS2[name2] : void 0;
  if (!cmd) return usage2(name2, printers);
  const isOnline = onlineSim(`${name2}`, args);
  const why = barred({ name: `${name2}`, args, isOnline }, options);
  if (why !== null) {
    printers.err(why);
    return 1;
  }
  const context = {
    engine,
    folder: options.folder,
    say: printers.out,
    progress: printers.err,
    io: ioFor(isOnline, options)
  };
  return runCommand2(cmd, args, { root: root2, context, printers });
};

// src/entries/phaseproof.ts
var start3 = process.env["CLAUDE_PROJECT_DIR"] || process.cwd();
var root = process.argv[2] === "init" ? start3 : findRoot(start3);
process.exitCode = await main(process.argv.slice(2), {
  out: console.log,
  err: console.error,
  engine: createEngine((code) => process.exit(code)),
  root,
  folder: start3
});
