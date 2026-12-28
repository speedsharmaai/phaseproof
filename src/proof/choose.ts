// What the page shows, chosen from what was read. `hide` is asked for every value of the project.
import { field, listOf, textValue } from '../kernel';
import { caseOf, failureRows, namesListed } from './cases';
import { listAssets, type Asset } from './evidence';
import { checksOf, environmentOf } from './facts';
import type { Gathered } from './gathered';
import type { Hide } from './hide';
import type { Case, Model } from './model';
import { sealedFacts } from './record';
import { SCOPE_LINES, scopeField } from '../phase';

// The phase's own title: the first heading of scope.md without the number the page already shows,
// or the folder's name.
export const phaseTitle = (scope: unknown, folder: string): string => {
  const heading = String(scope ?? '').split('\n')[0] ?? '';
  const first = /^#[ \t]+(.*)$/.exec(heading.trim())?.[1] ?? '';
  return first.replace(/^phase[ \t]+\d+[ \t]*[-:.]?[ \t]*/i, '').trim() || folder;
};

// A scenario name can be a secret too: only the name is replaced in a problem, never phaseproof's
// words around it.
const problemsShown = (
  problems: readonly unknown[],
  names: readonly unknown[],
  hide: Hide,
): readonly unknown[] => {
  const swaps = [...new Set(names)]
    .sort((a, b) => Number(field(b, 'length')) - Number(field(a, 'length')))
    .map((name) => [name, hide.text(name)] as const)
    .filter(([name, to]) => name !== to);
  return problems.map((problem) =>
    swaps.reduce<unknown>(
      (text, [name, to]) => textValue(text).replaceAll(textValue(name), textValue(to)),
      problem,
    ),
  );
};

type Verdict = Pick<Model, 'verdict' | 'sealed' | 'unsealed'>;

const verdictOf = ({ runs }: Gathered, problems: number, notRun: number): Verdict => {
  const sealed = sealedFacts(runs);
  const failed = problems || !runs.every((run) => run.record.counts === true);
  const passed = notRun ? 'INCOMPLETE' : 'PASSED';
  return {
    verdict: failed ? 'FAILED' : passed,
    sealed: sealed.containers && sealed.browser !== false,
    unsealed: [
      ...(sealed.containers ? [] : ['The simulation could reach outside its own network.']),
      ...(sealed.browser === false
        ? ['A browser step ran on this machine, not inside the sealed network.']
        : []),
    ],
  };
};

export type Chosen = { readonly assets: readonly Asset[]; readonly model: Model };

type Head = { readonly read: Gathered; readonly cases: readonly Case[]; readonly hide: Hide };

const headOf = ({ phase, scope, folder }: Gathered, hide: Hide): Pick<Model, 'name' | 'goal'> => {
  const title = phaseTitle(scope, folder?.split(/[\\/]/).pop() ?? `phase-${phase}`);
  return { name: hide.text(title), goal: hide.text(scopeField(scope, SCOPE_LINES.goal) ?? '') };
};

const modelOf = ({ read, cases, hide }: Head): Model => {
  const { phase, record, runs } = read;
  const after = runs[2].record;
  const problems = listOf(field(record, 'problems') ?? []);
  const notRun = listOf(field(record, 'notRun') ?? []);
  const listed = namesListed(field(record, 'listed') ?? []);
  return {
    phase,
    ...headOf(read, hide),
    ...verdictOf(read, problems.length, notRun.length),
    commit: after.commit ?? '',
    date: after.at ?? '',
    problems: problemsShown(problems, [...after.scenarios.map((ran) => ran.name), ...listed], hide),
    notRun: notRun.map((name) => hide.text(name)),
    notes: read.notes,
    cases,
    failures: failureRows(cases),
    checks: checksOf(read, hide),
    environment: environmentOf(read, hide),
  };
};

export const chooseModel = (read: Gathered, hide: Hide): Chosen => {
  const { runs } = read;
  const listed = field(read.record, 'listed') ?? [];
  const found = read.cases.map((one) => caseOf(one, { runs, listed, hide }));
  const { assets, cases } = listAssets(found);
  return { assets, model: modelOf({ read, cases, hide }) };
};
