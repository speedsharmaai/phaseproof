// How one value is worded before it goes into the page. What is returned is not yet escaped.
export const clip = (value: unknown, max: number): string => {
  const text = String(value ?? '');
  return text.length > max
    ? `${text.slice(0, max)} ... (cut, ${text.length} characters in all)`
    : text;
};

export const short = (value: unknown, max = 600): string => clip(value, max);

export const asJson = (value: unknown): string =>
  clip(typeof value === 'string' ? value : (JSON.stringify(value, null, 2) ?? ''), 4000);

export const plural = (count: number, one: string): string =>
  `${count} ${one}${count === 1 ? '' : 's'}`;

export const duration = (ms: unknown): string => {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '';
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
};

const dateOf = (value: unknown): Date => {
  if (value === null || typeof value === 'boolean') return new Date(Number(value));
  return new Date(typeof value === 'number' ? value : String(value));
};

export const when = (iso: unknown): string => {
  const date = dateOf(iso);
  return Number.isNaN(date.getTime())
    ? clip(iso, 40)
    : `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
};

export const plainProblem = (problem: unknown): string =>
  String(problem)
    .replace(
      '**Changes behaviour:** in the scope does not list it',
      'the plan for this phase does not say it should',
    )
    .replaceAll('**', '');
