// After the last scenario: the simulation is judged once more and the record written.
import { join } from 'node:path';
import { gitHead, writeJson } from '../../../kernel/io';
import { simHash } from '../../../phase';
import { changedSim, simDigests } from '../../../phase/io';
import { fingerprintOf } from '../../../gate/io';
import { doorSpec } from '../../environment/compose';
import { serviceOf } from '../../environment/seal';
import { at } from '../../environment/seal-fields';
import { propertyOf } from '../../scenarios/property';
import type { BrowserNote, Image, RunRecord, ScenarioEnd, Seal } from '../../scenarios/run-record';
import { whyNotProof, type Versions } from '../../scenarios/run-record';
import { keepNewest } from '../browser/keep';
import { judgeNow, type Judged } from '../environment/inspect';
import { noteAfter } from '../environment/records';
import type { Playable } from './run-context';
import { cacheDir, runsDir } from './run-env';
import type { Plan } from './run-plan';
import type { BrowserRun, Started } from './run-up';

export type Ran = {
  readonly before: Versions;
  // The checkout of the base commit the run was built from, or null.
  readonly tree: string | null;
  readonly browser: BrowserRun | null;
  readonly started: Started;
  readonly playing: Playable;
  readonly scenarios: readonly ScenarioEnd[];
};

export type Done = { readonly record: RunRecord; readonly dir: string };

// The code and sim/ as they are now.
export const versionsOf = (plan: Plan, tree: string | null): Versions => {
  const { root } = plan.machine;
  const base = tree ? plan.base : (plan.base ?? gitHead(root));
  const code = fingerprintOf(tree ?? root, plan.phase ?? '00', { kind: 'code', base });
  return { code, sim: simHash(simDigests(root)) };
};

const sealOf = (plan: Plan, { up }: Started, end: Judged): Seal => {
  if (plan.options.online) {
    return {
      start: { sealed: false, probe: null },
      end: { sealed: false, reasons: ['the network was on for this run'] },
    };
  }
  return {
    start: { sealed: true, probe: up.probe },
    end: { sealed: end.sealed, reasons: end.reasons.map(({ reason }) => reason) },
  };
};

const imagesOf = ({ built }: Started, end: Judged): Readonly<Record<string, Image>> =>
  Object.fromEntries(
    Object.entries(built).map(([service, how]) => {
      const box = end.raw.find((container) => serviceOf(container) === service);
      return [service, { ...how, id: at(box, 'Image') ?? null }];
    }),
  );

const usedBy = (end: Judged): RunRecord['used'] =>
  Object.fromEntries(
    end.raw.map((container) => [
      serviceOf(container),
      { image: at(container, 'Config', 'Image') ?? null, id: at(container, 'Image') ?? null },
    ]),
  );

const browserNote = ({ spec, image }: BrowserRun): BrowserNote => {
  if (spec.mode === 'host') return { mode: 'host', sealed: false, note: 'browser not sealed' };
  if (!image) throw new TypeError('container mode has no image');
  return {
    mode: 'container',
    sealed: true,
    playwright: spec.version,
    image: image.ref,
    imageId: image.id,
  };
};

type Judgement = { readonly end: Judged; readonly after: Versions; readonly isSigned: boolean };

const doubtsOf = (plan: Plan, ran: Ran, { end, after, isSigned }: Judgement): readonly string[] => {
  const { phase, approval, isRequired, options, machine } = plan;
  const { before, browser } = ran;
  const isOnline = Boolean(options.online);
  return whyNotProof({
    before,
    after,
    browserMode: browser?.spec.mode ?? null,
    isOnline,
    isSealed: end.sealed,
    isSimChanged:
      before.sim !== after.sim || (isSigned && changedSim(machine.root, String(phase)).length > 0),
    isUnsigned: isRequired && !isSigned && !isOnline,
    isApproved: Boolean(approval),
  });
};

const recordOf = (plan: Plan, ran: Ran, judged: Judgement): RunRecord => {
  const { options, machine, project, phase, runId, tag } = plan;
  const { before, browser, started, playing, scenarios } = ran;
  const { end, after, isSigned } = judged;
  const { online, ref } = options;
  const why = doubtsOf(plan, ran, judged);
  return {
    at: new Date().toISOString(),
    phase,
    run: runId,
    ref,
    role: tag,
    ...(online ? { online: { addresses: online.addresses } } : {}),
    commit: gitHead(machine.root),
    base: ref === 'base' ? plan.base : null,
    project,
    note:
      ref === 'base'
        ? 'ran the old code with the current compose files and the current sim/'
        : undefined,
    fingerprint: { before: before.code, after: after.code },
    seal: sealOf(plan, started, end),
    sim: { before: before.sim, after: after.sim, signed: isSigned },
    images: imagesOf(started, end),
    used: usedBy(end),
    scenarios,
    ...(browser ? { browser: browserNote(browser) } : {}),
    ...(playing.evidence.length ? { evidence: playing.evidence } : {}),
    counts: why.length === 0,
    why,
  };
};

export const finishRun = (plan: Plan, ran: Ran): Done => {
  const { machine, project, manifest, options, runId, phase } = plan;
  const { root } = machine;
  noteAfter(machine, project);
  const end = judgeNow(machine, project, doorSpec(manifest.door));
  const after = versionsOf(plan, ran.tree);
  const isSigned =
    Boolean(plan.isRequired && propertyOf(plan.approval, 'proof')) && !options.online;
  const record = recordOf(plan, ran, { end, after, isSigned });
  writeJson(join(runsDir(root), `${runId}.json`), record);
  if (ran.playing.evidence.length) {
    const earlier = propertyOf(options.references?.record, 'run');
    keepNewest(root, {
      phase: phase ?? 'none',
      run: runId,
      cacheDir: cacheDir(root),
      protect: typeof earlier === 'string' ? [earlier] : [],
    });
  }
  return { record, dir: ran.playing.context.dir };
};
