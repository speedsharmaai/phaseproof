// Built from src/entries/run-check.ts by `node tooling/build.ts`. Change the source, not this file.

// src/entries/run-check.ts
import { spawn, spawnSync } from "node:child_process";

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

// src/kernel/paths.ts
var SEPARATORS = new RegExp(sep === "/" ? "/" : "\\\\", "g");

// src/entries/run-check.ts
var [command = "", limit] = process.argv.slice(2);
var timeoutMs = Number(limit);
var isWindows = process.platform === "win32";
var child = spawn(command, {
  shell: true,
  detached: !isWindows,
  stdio: ["ignore", "inherit", "inherit"]
});
var stopAll = () => {
  const { pid } = child;
  if (pid === void 0) return;
  attempt(() => {
    if (isWindows) spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
    else process.kill(-pid, "SIGKILL");
  });
};
var timer = setTimeout(() => {
  const seconds = Math.round(timeoutMs / 1e3);
  process.stderr.write(
    `
phaseproof: timed out after ${seconds} s and was stopped, with everything it started
`
  );
  stopAll();
  process.exit(124);
}, timeoutMs);
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    stopAll();
    process.exit(130);
  });
}
var parent = process.ppid;
var watch = setInterval(() => {
  if (process.ppid !== parent) {
    stopAll();
    process.exit(1);
  }
}, 1e3);
var settled = () => {
  clearTimeout(timer);
  clearInterval(watch);
};
child.on("error", (error) => {
  settled();
  process.stderr.write(`phaseproof: ${error.message}
`);
  process.exit(1);
});
child.on("exit", (code) => {
  settled();
  process.exit(code ?? 1);
});
