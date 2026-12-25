// One step played: what it saw is written under the run's folder, hashed and told.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sha256 } from '../../../kernel';
import { pick, type Captures } from '../../scenarios/fill';
import { propertyOf } from '../../scenarios/property';
import { scrub } from '../../scenarios/scrub';
import { StepFail } from '../../scenarios/step-fail';
import type { Playing, Step, StepContext } from './context';
import { perform, wait } from './perform';

export type Result = Readonly<Record<string, unknown>> & { readonly ok: boolean };

export type Scene = {
  readonly context: StepContext & { readonly ends?: Playing['ends'] };
  readonly name: string;
  readonly out: (line: string) => void;
};

export const store = ({ context, name }: Scene, label: string, record: object): string => {
  const text = `${JSON.stringify(record)}\n`;
  mkdirSync(join(context.dir, name), { recursive: true });
  writeFileSync(join(context.dir, name, `${label}.json`), text);
  return sha256(text);
};

export const say = ({ context, out }: Scene, line: string): void => {
  if (!context.machine.stopper.isStopping()) out(line);
};

type Place = { readonly label: string; readonly n: number; readonly captures: Captures };

export type Stepped = { readonly result: Result; readonly captures: Captures };

type Acted = { readonly seen: unknown; readonly failed: StepFail | null };

const outcomeOf = async (scene: Scene, step: Step, { label, captures }: Place) => {
  const context = { ...scene.context, at: { scenario: scene.name, label } };
  const act = step['kind'] === 'wait' ? wait : perform;
  try {
    return { seen: await act(context, step, captures), failed: null };
  } catch (error) {
    if (!(error instanceof StepFail)) throw error;
    return { seen: null, failed: error };
  }
};

type Kept = Acted & { readonly label: string; readonly kept: Captures | null };

const written = (scene: Scene, step: Step, outcome: Kept): string => {
  const { label, seen, failed, kept } = outcome;
  const clean = (value: unknown): unknown => scrub(value, scene.context.secrets);
  return store(scene, label, {
    kind: step['kind'],
    says: step['says'],
    ok: !failed,
    ...(failed ? { why: failed.why, detail: clean(failed.message) } : {}),
    seen: seen ? clean(seen) : null,
    capture: kept ? clean(kept) : null,
  });
};

const told = (scene: Scene, step: Step, { label, failed }: Kept): void => {
  const clean = failed ? scrub(failed.message, scene.context.secrets) : '';
  const detail = failed ? `\n         ${String(clean)}` : '';
  const place = label.replace('-', ' ');
  say(scene, `  ${failed ? 'FAIL' : 'ok  '} ${place}. ${String(step['says'])}${detail}`);
};

const capturedBy = (step: Step, seen: unknown, captures: Captures) => {
  const capture = step['capture'];
  if (!seen || !capture) return { kept: null, captures };
  const kept = pick(seen, propertyOf(capture, 'pick'));
  const added = { [String(propertyOf(capture, 'name'))]: kept };
  return { kept, captures: Object.assign(Object.create(null), captures, added) };
};

export const go = async (scene: Scene, step: Step, place: Place): Promise<Stepped> => {
  const { stopper } = scene.context.machine;
  await stopper.settle(undefined);
  const started = new Date();
  const t0 = Date.now();
  const outcome = await outcomeOf(scene, step, place);
  await stopper.settle(undefined);
  const { kept, captures } = capturedBy(step, outcome.seen, place.captures);
  const { label, n } = place;
  const record = { ...outcome, label, kept };
  const hash = written(scene, step, record);
  const { failed } = outcome;
  const result = {
    n,
    label,
    kind: step['kind'],
    says: step['says'],
    ok: !failed,
    ms: Date.now() - t0,
    at: started.toISOString(),
    hash,
    ...(step['capture'] ? { capture: propertyOf(step['capture'], 'name') } : {}),
    ...(failed ? { why: failed.why } : {}),
  };
  told(scene, step, record);
  return { result, captures };
};
