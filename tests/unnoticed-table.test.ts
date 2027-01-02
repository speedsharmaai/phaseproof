// Phase 18, section 3: every way of exporting against every other. A test that fails after one
// part is undone has noticed nothing there, so no such part may come out as noticed.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import type { Hunk } from '../src/affected';
import { judgeRun, type Change } from '../src/unnoticed/judge';
import { missingIn } from '../src/unnoticed/missing';
import { changedNames } from '../src/unnoticed/names';
import { undo } from '../src/unnoticed/parts';
import { splitFile, type SourceFile } from '../src/unnoticed/split';

type Transform = (source: string, options: object) => Promise<{ readonly code: string }>;

const isEsbuild = (loaded: unknown): loaded is { readonly transform: Transform } =>
  typeof loaded === 'object' && loaded !== null && 'transform' in loaded;

const esbuild: unknown = createRequire(
  fileURLToPath(new URL('../tooling/package.json', import.meta.url)),
)('esbuild');
assert.ok(isEsbuild(esbuild));

type Files = Readonly<Record<string, string>>;

// One side of a change: the files, and the names of what `price.js` takes, with its kind.
type Side = {
  readonly label: string;
  readonly files: Files;
  readonly name: string;
  readonly kind: 'number' | 'function';
};

const lines = (text: string): readonly string[] => text.match(/[^\n]*\n/g) ?? [];

type Step = 'keep' | 'drop' | 'add';

// How many lines the two lists have in common from each pair of places on.
const common = (old: readonly string[], now: readonly string[]) => {
  const found = new Map<string, number>();
  const at = (left: number, right: number): number => found.get(`${left} ${right}`) ?? 0;
  for (const left of [...old.keys()].reverse()) {
    for (const right of [...now.keys()].reverse()) {
      const length =
        old[left] === now[right]
          ? at(left + 1, right + 1) + 1
          : Math.max(at(left + 1, right), at(left, right + 1));
      found.set(`${left} ${right}`, length);
    }
  }
  return at;
};

const steps = (old: readonly string[], now: readonly string[]): readonly Step[] => {
  const length = common(old, now);
  const walk = (left: number, right: number): readonly Step[] => {
    if (left >= old.length && right >= now.length) return [];
    if (left < old.length && old[left] === now[right]) {
      return ['keep', ...walk(left + 1, right + 1)];
    }
    const isDropped = right >= now.length || length(left + 1, right) >= length(left, right + 1);
    return left < old.length && isDropped
      ? ['drop', ...walk(left + 1, right)]
      : ['add', ...walk(left, right + 1)];
  };
  return walk(0, 0);
};

type Open = { readonly old: number; readonly now: number; readonly hunks: readonly Hunk[] };

// The hunks of a diff without context lines, as git numbers them.
const hunksOf = (base: string, current: string): readonly Hunk[] => {
  const all = steps(lines(base), lines(current));
  const walked = all.reduce<Open>(
    ({ old, now, hunks }, step, index) => {
      const goesOn = step !== 'keep' && index > 0 && all[index - 1] !== 'keep';
      const last = (goesOn ? hunks.at(-1) : undefined) ?? {
        oldAt: old + 1,
        oldCount: 0,
        at: now + 1,
        count: 0,
      };
      const grown = {
        ...last,
        oldCount: last.oldCount + (step === 'drop' ? 1 : 0),
        count: last.count + (step === 'add' ? 1 : 0),
      };
      return {
        old: old + (step === 'add' ? 0 : 1),
        now: now + (step === 'drop' ? 0 : 1),
        hunks: step === 'keep' ? hunks : [...hunks.slice(0, goesOn ? -1 : undefined), grown],
      };
    },
    { old: 0, now: 0, hunks: [] },
  );
  // With no lines on one side, git names the line before.
  return walked.hunks.map(({ oldAt, oldCount, at, count }) => ({
    oldAt: oldCount === 0 ? oldAt - 1 : oldAt,
    oldCount,
    at: count === 0 ? at - 1 : at,
    count,
  }));
};

const unknown = () => ({ state: 'unknown' }) as const;

const splits = new Map<string, SourceFile>();

const fileOf = (path: string, base: string, current: string): SourceFile => {
  const key = `${path}\u0000${base}\u0000${current}`;
  const found =
    splits.get(key) ??
    splitFile(
      { path, from: null, kind: 'changed', base, current, hunks: hunksOf(base, current) },
      unknown,
    ).file;
  splits.set(key, found);
  return found;
};

const compiled = new Map<string, Promise<string | null>>();

// Null where the text does not parse, which the command finds out before it runs any test.
const toCommonJs = (source: string): Promise<string | null> => {
  const found =
    compiled.get(source) ??
    esbuild
      .transform(source, { format: 'cjs', loader: 'js', supported: { 'dynamic-import': false } })
      .then(
        ({ code }) => code,
        () => null,
      );
  compiled.set(source, found);
  return found;
};

type Ran = { readonly state: 'passed' | 'unparsed' } | { readonly output: string };

const evaluate = async (codes: Files, expected: number): Promise<Ran> => {
  const loaded = new Map<string, { exports: unknown }>();
  const load = (request: string): unknown => {
    const name = request.replace('./', '');
    const code = codes[name];
    if (code === undefined) throw new Error(`Cannot find module '${request}'`);
    const found = loaded.get(name);
    if (found) return found.exports;
    const module = { exports: {} };
    loaded.set(name, module);
    new Function('require', 'module', 'exports', code)(load, module, module.exports);
    return module.exports;
  };
  try {
    const price = load('./price.js');
    assert.ok(typeof price === 'object' && price !== null && 'total' in price);
    assert.ok(typeof price.total === 'function');
    assert.equal(await price.total(), expected);
    return { state: 'passed' };
  } catch (error) {
    return { output: error instanceof Error ? String(error.stack) : String(error) };
  }
};

const runs = new Map<string, Promise<Ran>>();

const compileAll = async (files: Files): Promise<Files | null> => {
  const entries = await Promise.all(
    Object.entries(files).map(async ([name, source]) => [name, await toCommonJs(source)] as const),
  );
  if (entries.some(([, code]) => code === null)) return null;
  return Object.fromEntries(entries.flatMap(([name, code]) => (code ? [[name, code]] : [])));
};

// Each state of the files runs once.
const runOf = (files: Files, expected: number): Promise<Ran> => {
  const key = `${expected}\u0000${Object.values(files).join('\u0000')}`;
  const found =
    runs.get(key) ??
    compileAll(files).then((codes) =>
      codes ? evaluate(codes, expected) : ({ state: 'unparsed' } as const),
    );
  runs.set(key, found);
  return found;
};

type Judged = { readonly at: string; readonly result: string };

// Every part of one change that fails when it is undone, with what the command calls it.
const failingParts = async (
  before: Files,
  after: Files,
  expected: number,
): Promise<readonly Judged[]> => {
  const files = Object.keys(after).map((path) =>
    fileOf(path, before[path] ?? '', after[path] ?? ''),
  );
  const change: Change = { names: changedNames(files, []), missing: missingIn(files, []) };
  const judged: Judged[] = [];
  for (const file of files) {
    for (const part of file.parts) {
      const ran = await runOf({ ...after, [file.path]: undo(file.current, [part]) }, expected);
      if (!('output' in ran)) continue;
      const run = { code: 1, isLate: false, output: ran.output };
      const answer = judgeRun(run, change, { file, part, noise: new Set() });
      judged.push({ at: `${file.path}:${part.line}`, result: answer.result });
    }
  }
  return judged;
};

type Export = {
  readonly source: (value: number) => string;
  // What `price.js` takes: an export of this name, or the module itself.
  readonly name: string;
  readonly kind?: 'function';
};

// The statements before `total`, those inside it, and the expression for the value.
type Import = readonly [top: string, inside: string, value: string];

const price = ([top, inside, value]: Import, kind: 'number' | 'function'): string => {
  const call = kind === 'function' ? `(${value})()` : value;
  return `${top}const base = 10;\nexport const total = async () => {\n${inside}  return base + ${call};\n};\n`;
};

const commonPrice = ([top, inside, value]: Import, kind: 'number' | 'function'): string => {
  const call = kind === 'function' ? `(${value})()` : value;
  return `${top}const base = 10;\nexports.total = async () => {\n${inside}  return base + ${call};\n};\n`;
};

const FROM = "'./rate.js'";
const LOADED = `require(${FROM})`;

const commonImports = (name: string): readonly Import[] => {
  if (name === '') {
    return [
      [`const FEE = ${LOADED};\n`, '', 'FEE'],
      ['', '', LOADED],
      ['', `  const FEE = (await import(${FROM})).default;\n`, 'FEE'],
    ];
  }
  return [
    [`const rates = ${LOADED};\n`, '', `rates.${name}`],
    [`const { ${name} } = ${LOADED};\n`, '', name],
    [`const ${name} = ${LOADED}.${name};\n`, '', name],
    [`const {\n  ${name}: taken,\n} = ${LOADED};\n`, '', 'taken'],
    ['', '', `${LOADED}.${name}`],
    ['', `  const { ${name} } = await import(${FROM});\n`, name],
  ];
};

const moduleImports = (name: string): readonly Import[] => {
  if (name === 'default') {
    return [
      [`import FEE from ${FROM};\n`, '', 'FEE'],
      [`import { default as FEE } from ${FROM};\n`, '', 'FEE'],
      [`import * as rates from ${FROM};\n`, '', 'rates.default'],
      ['', `  const FEE = (await import(${FROM})).default;\n`, 'FEE'],
      ['', `  const { default: FEE } = await import(${FROM});\n`, 'FEE'],
    ];
  }
  return [
    [`import { ${name} } from ${FROM};\n`, '', name],
    [`import { ${name} as taken } from ${FROM};\n`, '', 'taken'],
    [`import {\n  ${name} as taken,\n} from ${FROM};\n`, '', 'taken'],
    [`import * as rates from ${FROM};\n`, '', `rates.${name}`],
    ['', `  const { ${name} } = await import(${FROM});\n`, name],
    ['', `  const rates = await import(${FROM});\n`, `rates.${name}`],
    ['', `  const taken = await import(${FROM}).then((m) => m.${name});\n`, 'taken'],
  ];
};

const COMMON: readonly Export[] = [
  { name: 'FEE', source: (v) => `exports.FEE = ${v};\n` },
  { name: 'FEE', source: (v) => `module.exports.FEE = ${v};\n` },
  { name: 'FEE', source: (v) => `exports['FEE'] = ${v};\n` },
  { name: 'FEE', source: (v) => `const FEE = ${v};\nexports.FEE = FEE;\n` },
  { name: 'FEE', source: (v) => `module.exports = { FEE: ${v} };\n` },
  { name: 'FEE', source: (v) => `const FEE = ${v};\nmodule.exports = { FEE };\n` },
  { name: 'FEE', source: (v) => `const api = { FEE: ${v} };\nmodule.exports = api;\n` },
  { name: 'FEE', source: (v) => `const api = {};\napi.FEE = ${v};\nmodule.exports = api;\n` },
  { name: 'FEE', source: (v) => `module.exports = Object.freeze({ FEE: ${v} });\n` },
  { name: 'FEE', source: (v) => `module.exports = { ...{ FEE: ${v} } };\n` },
  {
    name: 'FEE',
    source: (v) => `Object.defineProperty(exports, 'FEE', { enumerable: true, value: ${v} });\n`,
  },
  { name: 'fee', source: (v) => `exports.fee = ${v};\n` },
  { name: 'FEE', kind: 'function', source: (v) => `exports.FEE = () => ${v};\n` },
  { name: '', source: (v) => `module.exports = ${v};\n` },
  { name: '', source: (v) => `const FEE = ${v};\nmodule.exports = FEE;\n` },
  { name: '', kind: 'function', source: (v) => `module.exports = () => ${v};\n` },
];

const MODULES: readonly Export[] = [
  { name: 'FEE', source: (v) => `export const FEE = ${v};\n` },
  { name: 'FEE', source: (v) => `export let FEE = ${v};\n` },
  { name: 'FEE', source: (v) => `const FEE = ${v};\nexport { FEE };\n` },
  { name: 'FEE', source: (v) => `const rate = ${v};\nexport { rate as FEE };\n` },
  { name: 'FEE', source: (v) => `export const { FEE } = { FEE: ${v} };\n` },
  { name: 'fee', source: (v) => `export const fee = ${v};\n` },
  { name: 'default', source: (v) => `export default ${v};\n` },
  { name: 'default', source: (v) => `const FEE = ${v};\nexport default FEE;\n` },
  { name: 'default', source: (v) => `const FEE = ${v};\nexport { FEE as default };\n` },
  { name: 'FEE', kind: 'function', source: (v) => `export function FEE() {\n  return ${v};\n}\n` },
  { name: 'FEE', kind: 'function', source: (v) => `export const FEE = () => ${v};\n` },
];

type Language = {
  readonly exports: readonly Export[];
  readonly imports: (name: string) => readonly Import[];
  readonly price: (how: Import, kind: 'number' | 'function') => string;
};

const LANGUAGES: Readonly<Record<string, Language>> = {
  CommonJS: { exports: COMMON, imports: commonImports, price: commonPrice },
  'ES modules': { exports: MODULES, imports: moduleImports, price },
};

const twoFiles = ({ exports, imports, price: priceOf }: Language, value: number): Side[][] =>
  exports.map((way) =>
    imports(way.name).map((how) => {
      const kind = way.kind ?? 'number';
      const files = { 'rate.js': way.source(value), 'price.js': priceOf(how, kind) };
      return { label: `${files['rate.js']}${files['price.js']}`, files, name: way.name, kind };
    }),
  );

const passes = async ({ files, label }: Side, expected: number): Promise<void> => {
  const ran = await runOf(files, expected);
  assert.deepEqual(ran, { state: 'passed' }, label);
};

// A number that became a function, or the reverse, under the same name: nothing here reads that.
const isNewKind = (before: Side, after: Side): boolean =>
  before.kind !== after.kind && before.name === after.name;

type Counted = { readonly failed: number; readonly wrong: readonly string[] };

const everyPair = async (sides: readonly Side[]): Promise<Counted> => {
  const wrong: string[] = [];
  const counted = [0];
  for (const side of sides) await passes(side, 15);
  for (const before of sides) {
    for (const after of sides) {
      const failed = await failingParts(before.files, after.files, 15);
      counted.push((counted.pop() ?? 0) + failed.length);
      if (isNewKind(before, after)) continue;
      for (const { at, result } of failed) {
        if (result === 'noticed') wrong.push(`${before.label}--- to\n${after.label}at ${at}\n`);
      }
    }
  }
  return { failed: counted[0] ?? 0, wrong };
};

for (const [language, table] of Object.entries(LANGUAGES)) {
  test(`${language}: from each way of exporting to every other, nothing is noticed`, async (t) => {
    const { failed, wrong } = await everyPair(twoFiles(table, 5).flat());
    t.diagnostic(`${failed} parts failed`);
    assert.ok(failed > 1000, `only ${failed} parts failed`);
    assert.deepEqual(wrong.slice(0, 3), [], `${wrong.length} wrong`);
  });

  test(`${language}: a changed value under one way of exporting is noticed`, async () => {
    const [old, now] = [twoFiles(table, 5), twoFiles(table, 6)];
    for (const [way, sides] of now.entries()) {
      for (const [form, after] of sides.entries()) {
        const before = old[way]?.[form];
        assert.ok(before);
        const failed = await failingParts(before.files, after.files, 16);
        assert.deepEqual(
          failed,
          [{ at: 'rate.js:' + failed[0]?.at.split(':')[1], result: 'noticed' }],
          after.label,
        );
      }
    }
  });
}

// What a file in between takes from the one behind it: an export of a name, or the module.
type Passing = {
  readonly name: (taken: string) => string;
  readonly text: (taken: string) => string;
  // Only for an export that has a name to take.
  readonly only?: 'named';
  // What `price.js` reads of what it is given, where the file in between gives a namespace.
  readonly member?: (taken: string) => string;
};

const BEHIND = "'./source.js'";
const taking = (name: string): string =>
  name === '' ? `require(${BEHIND})` : `require(${BEHIND}).${name}`;
const pattern = (name: string): string =>
  name === '' ? 'const value' : `const {\n  ${name}: value,\n}`;

const COMMON_PASSING: readonly Passing[] = [
  { name: (taken) => taken, text: () => `module.exports = require(${BEHIND});\n` },
  { name: () => 'FEE', text: (taken) => `exports.FEE = ${taking(taken)};\n` },
  { name: () => '', text: (taken) => `module.exports = ${taking(taken)};\n` },
  { name: () => 'FEE', text: (taken) => `const value = ${taking(taken)};\nexports.FEE = value;\n` },
  {
    name: () => 'FEE',
    text: (taken) => `module.exports = {\n  FEE: ${taking(taken)},\n};\n`,
  },
  {
    name: () => 'FEE',
    text: (taken) => `${pattern(taken)} = require(${BEHIND});\nmodule.exports = { FEE: value };\n`,
  },
];

const COMMON_MORE: readonly Passing[] = [
  {
    only: 'named',
    name: (taken) => taken,
    text: () => `module.exports = { ...require(${BEHIND}) };\n`,
  },
  {
    only: 'named',
    name: (taken) => taken,
    text: () => `Object.assign(module.exports, require(${BEHIND}));\n`,
  },
  { name: () => 'FEE', text: (taken) => `module.exports.FEE = ${taking(taken)};\n` },
  {
    name: () => 'FEE',
    text: (taken) =>
      `Object.defineProperty(exports, 'FEE', { enumerable: true, get: () => ${taking(taken)} });\n`,
  },
  {
    name: () => 'FEE',
    text: (taken) =>
      `const source = require(${BEHIND});\nmodule.exports = { FEE: ${
        taken === '' ? 'source' : `source.${taken}`
      } };\n`,
  },
];

const asName = (taken: string, as: string): string => (taken === as ? taken : `${taken} as ${as}`);

const MODULE_PASSING: readonly Passing[] = [
  { only: 'named', name: (taken) => taken, text: () => `export * from ${BEHIND};\n` },
  { name: (taken) => taken, text: (taken) => `export { ${taken} } from ${BEHIND};\n` },
  { name: () => 'FEE', text: (taken) => `export { ${asName(taken, 'FEE')} } from ${BEHIND};\n` },
  {
    name: () => 'default',
    text: (taken) => `export { ${asName(taken, 'default')} } from ${BEHIND};\n`,
  },
  {
    name: () => 'FEE',
    text: (taken) => `export {\n  ${asName(taken, 'FEE')},\n} from\n  ${BEHIND};\n`,
  },
  {
    name: () => 'FEE',
    text: (taken) =>
      `import {\n  ${taken} as value,\n} from ${BEHIND};\nexport const FEE = value;\n`,
  },
  {
    name: () => 'default',
    text: (taken) => `import { ${taken} as value } from ${BEHIND};\nexport default value;\n`,
  },
  {
    name: () => 'FEE',
    text: (taken) => `import { ${taken} as value } from ${BEHIND};\nexport { value as FEE };\n`,
  },
  {
    name: () => 'FEE',
    text: (taken) => `import * as all from ${BEHIND};\nexport const FEE = all.${taken};\n`,
  },
  {
    name: () => 'ns',
    text: () => `export * as ns from ${BEHIND};\n`,
    member: (taken) => `.${taken}`,
  },
  {
    name: () => 'ns',
    text: () => `import * as ns from ${BEHIND};\nexport { ns };\n`,
    member: (taken) => `.${taken}`,
  },
];

const threeFiles = (
  language: Language,
  behind: readonly Export[],
  passing: readonly Passing[],
): readonly Side[] =>
  behind.flatMap((way) =>
    passing
      .filter((middle) => middle.only !== 'named' || !['default', ''].includes(way.name))
      .flatMap((middle) => {
        const name = middle.name(way.name);
        const [first, second] = language.imports(name);
        return [first, second].flatMap((given): Side[] => {
          if (!given) return [];
          const [top, inside, value] = given;
          const how: Import = [top, inside, `${value}${middle.member?.(way.name) ?? ''}`];
          const files = {
            'source.js': way.source(5),
            'rate.js': middle.text(way.name),
            'price.js': language.price(how, 'number'),
          };
          const label = Object.values(files).join('--\n');
          return [{ label, files, name, kind: 'number' }];
        });
      }),
  );

const pick = (exports: readonly Export[], at: readonly number[]): readonly Export[] =>
  at.flatMap((index) => exports[index] ?? []);

const THREE: Readonly<Record<string, () => readonly Side[]>> = {
  CommonJS: () =>
    threeFiles(
      { exports: COMMON, imports: commonImports, price: commonPrice },
      pick(COMMON, [0, 4, 11, 13, 14]),
      [...COMMON_PASSING, ...COMMON_MORE],
    ),
  'ES modules': () =>
    threeFiles(
      { exports: MODULES, imports: moduleImports, price },
      pick(MODULES, [0, 2, 5, 6, 7]),
      MODULE_PASSING,
    ),
};

for (const [language, sidesOf] of Object.entries(THREE)) {
  test(`${language}: with a file in between that changes too, nothing is noticed`, async (t) => {
    const { failed, wrong } = await everyPair(sidesOf());
    t.diagnostic(`${failed} parts failed`);
    assert.ok(failed > 1000, `only ${failed} parts failed`);
    assert.deepEqual(wrong.slice(0, 3), [], `${wrong.length} wrong`);
  });
}
