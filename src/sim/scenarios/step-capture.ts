// What a step keeps of its answer under a name, for later steps and for comparing.
import { isRecord } from '../../kernel';
import { LIMITS, NAME, PATH } from './limits';
import { isText, when, type Broken } from './values';

const OUT = /^[A-Za-z][A-Za-z0-9_]{0,30}$/;

// The name a capture is known by from the next step on, or null when it has none.
export const captureName = (step: unknown): string | null => {
  const capture = isRecord(step) ? step['capture'] : undefined;
  if (!isRecord(capture)) return null;
  const name = capture['name'];
  return isText(name, 41) && NAME.test(name) ? name : null;
};

const isPick = ([out, spec]: readonly [string, unknown]): boolean => {
  const path = isRecord(spec) ? spec['path'] : spec;
  if (!OUT.test(out) || !PATH.test(String(path))) return false;
  if (!isRecord(spec)) return true;
  return Object.keys(spec).sort().join() === 'format,path' && spec['format'] === 'cents';
};

const pickBroken = (pick: unknown): readonly Broken[] => {
  const entries = isRecord(pick) ? Object.entries(pick) : [];
  if (!entries.length || entries.length > LIMITS.entries) {
    return [
      [
        'capture.pick',
        `must name 1 to ${LIMITS.entries} fields to keep: capture what you compare, never the ` +
          'whole answer',
      ],
    ];
  }
  const message = 'each entry is a field name and a dotted path, or {"path", "format": "cents"}';
  return entries.filter((entry) => !isPick(entry)).map(() => ['capture.pick', message]);
};

export const captureBroken = (
  step: unknown,
  isEarlier: (name: string) => boolean,
): readonly Broken[] => {
  const capture = isRecord(step) ? step['capture'] : undefined;
  if (capture === undefined) return [];
  const name = captureName(step);
  if (name === null || !isRecord(capture)) {
    return [['capture.name', 'must be a short lower-case name']];
  }
  return [
    ...when(isEarlier(name), 'capture.name', 'is used by an earlier capture in this scenario'),
    ...pickBroken(capture['pick']),
  ];
};
