import { isDeepStrictEqual } from 'node:util';
import { join } from 'node:path';
import { dockerSync } from './docker.mjs';
import { projectName } from './compose.mjs';
import { OVERLAY } from './manifest.mjs';

const MOUNTS = ['volumes', 'tmpfs', 'configs', 'secrets'];
const byTarget = (list) => [...(Array.isArray(list) ? list : [])].sort((a, b) => String(a?.target ?? a).localeCompare(String(b?.target ?? b)));

export function mergedModel(root, files) {
  const args = ['compose', '-p', projectName(root), '--project-directory', root, ...files.flatMap((f) => ['-f', join(root, f)]), 'config', '--format', 'json'];
  const r = dockerSync(root, args, { timeout: 60000 });
  if (r.status !== 0) throw new Error(`docker compose could not read ${files.join(', ')}: ${r.stderr.trim().split('\n').pop()}`);
  return JSON.parse(r.stdout).services ?? {};
}

// The overlay may not change how a project service is built, nor mount anything over one that is built from the repo:
// either would run other code than the code that was fingerprinted. Returns [{service, key, message}].
export function overlayProblems(base, merged) {
  const out = [];
  for (const [name, was] of Object.entries(base)) {
    const now = merged[name];
    if (!now) continue;
    if (!isDeepStrictEqual(was.build, now.build)) out.push({ service: name, key: 'build', message: 'the overlay changes how this service is built' });
    if (was.build) for (const key of MOUNTS) if (!isDeepStrictEqual(byTarget(was[key]), byTarget(now[key]))) out.push({ service: name, key, message: 'the overlay mounts something over a service that is built from the repo' });
  }
  return out;
}

const mountText = (s) => (byTarget(s.volumes).map((v) => `${v.source ?? 'volume'}:${v.target}`).join(', ') || 'none');
const env = (s) => Object.keys(s.environment ?? {});

export function overlaySummary(base, merged) {
  return Object.entries(merged).map(([name, s]) => {
    const was = base[name];
    const what = s.build ? `built from ${typeof s.build === 'string' ? s.build : s.build.context}` : `image ${s.image}`;
    if (!was) return `  ${name}: new in the overlay, ${what}, mounts ${mountText(s)}`;
    const changed = [...new Set([...Object.keys(was), ...Object.keys(s)])].filter((k) => k !== 'environment' && !isDeepStrictEqual(was[k], s[k]));
    const vars = env(s).filter((k) => !isDeepStrictEqual(was.environment?.[k], s.environment[k]));
    const sets = [...changed, ...vars.map((k) => `environment.${k}`)];
    return `  ${name}: ${what}, mounts ${mountText(s)}, overrides ${sets.join(', ') || 'nothing'}`;
  });
}

export const overlayFile = (manifest) => manifest.overlay ?? OVERLAY;
