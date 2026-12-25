// Built from src/entries/run-check.ts by `node tooling/build.ts`. Change the source, not this file.

// src/entries/run-check.ts
import { spawn, spawnSync } from "node:child_process";
var [cmd, limit] = process.argv.slice(2);
var ms = Number(limit);
var windows = process.platform === "win32";
var child = spawn(cmd, { shell: true, detached: !windows, stdio: ["ignore", "inherit", "inherit"] });
function stopAll() {
  try {
    if (windows) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    else process.kill(-child.pid, "SIGKILL");
  } catch {
  }
}
var timer = setTimeout(() => {
  process.stderr.write(`
phaseproof: timed out after ${Math.round(ms / 1e3)} s and was stopped, with everything it started
`);
  stopAll();
  process.exit(124);
}, ms);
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
child.on("error", (e) => {
  clearTimeout(timer);
  clearInterval(watch);
  process.stderr.write(`phaseproof: ${e.message}
`);
  process.exit(1);
});
child.on("exit", (code) => {
  clearTimeout(timer);
  clearInterval(watch);
  process.exit(code ?? 1);
});
