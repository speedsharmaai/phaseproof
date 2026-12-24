import { DEFAULTS, MODELS, REVIEWERS, type Row } from './table';

export const differsFromDefaults = (table: readonly Row[]): Row[] =>
  table.filter(
    (row) => row.model !== DEFAULTS[row.role].model || row.effort !== DEFAULTS[row.role].effort,
  );

export const describeRole = (row: Row): string => `${row.role} ${row.model}/${row.effort}`;

const tier = (model: string | undefined): number => MODELS.indexOf(model ?? '');

const builderIn = (table: readonly Row[]): Row | undefined =>
  table.find((row) => row.role === 'builder');

export const weakReviewers = (table: readonly Row[]): Row[] => {
  const builder = tier(builderIn(table)?.model);
  return table.filter(
    (row) => REVIEWERS.includes(row.role) && !row.first && tier(row.model) < builder,
  );
};

export const weakReviewerNote = (table: readonly Row[]): string | null => {
  const weak = weakReviewers(table);
  if (weak.length === 0) return null;
  const named = weak.map((row) => `${row.role} (${row.model})`).join(', ');
  return (
    `${named} ${weak.length === 1 ? 'is' : 'are'} on a lower tier than the builder ` +
    `(${builderIn(table)?.model}). Allowed, but the reviewer then knows less than the model it ` +
    'checks.'
  );
};

type Line = { readonly role: string; readonly model: string; readonly effort: string };
type Shown = Line & { readonly source: string; readonly outside?: Row['outside'] };

const shown = (row: Row): Shown =>
  row.first
    ? { ...row, model: `${row.first.provider} ${row.first.model}`, effort: 'fetched' }
    : row;

export const formatRoles = (table: readonly Row[]): string => {
  const header = { role: 'role', model: 'model', effort: 'effort', source: 'source' };
  const rows: readonly Shown[] = [header, ...table.map(shown)];
  const width = (key: keyof Line): number => Math.max(...rows.map((row) => row[key].length));
  const widths = { role: width('role'), model: width('model'), effort: width('effort') };
  const linesOf = (row: Shown): readonly string[] => {
    const cells = [
      row.role.padEnd(widths.role),
      row.model.padEnd(widths.model),
      row.effort.padEnd(widths.effort),
      row.source,
    ];
    const others = (row.outside ?? []).map((other) => {
      const need = other.required ? 'required' : 'advisory';
      return `${' '.repeat(widths.role)}  + ${other.provider} ${other.model}, ${need}`;
    });
    return [cells.join('  '), ...others];
  };
  return rows.flatMap(linesOf).join('\n');
};
