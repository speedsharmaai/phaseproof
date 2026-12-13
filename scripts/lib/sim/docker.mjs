import { spawn, spawnSync } from 'node:child_process';
import { resolveProgram } from '../providers.mjs';

export class DockerError extends Error {}

let fake = null;
export function useDocker(fn) {
  const before = fake;
  fake = fn;
  return () => {
    fake = before;
  };
}

function program(root) {
  const path = resolveProgram(root, 'docker');
  if (!path) throw new DockerError('docker was not found on PATH. phaseproof drives the docker command and installs nothing: install Docker, then run this again');
  if (/\.(cmd|bat)$/i.test(path)) throw new DockerError(`${path} is a .cmd or .bat file, which phaseproof does not run. Put docker.exe on PATH`);
  return path;
}

export function dockerSync(root, args, { timeout = 60000 } = {}) {
  if (fake) return fake(args);
  const r = spawnSync(program(root), args, { cwd: root, encoding: 'utf8', timeout, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? r.error.message : '') };
}

export async function dockerRun(root, args, { timeout = 600000, signal } = {}) {
  if (fake) return fake(args);
  const path = program(root);
  return new Promise((resolve) => {
    const child = spawn(path, args, { cwd: root, windowsHide: true, signal });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill(), timeout);
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', (e) => resolve({ status: 1, stdout, stderr: stderr + e.message }));
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ status: code ?? 1, stdout, stderr });
    });
  });
}

export const tail = (text, n = 20) => String(text).trim().split('\n').slice(-n).join('\n');
