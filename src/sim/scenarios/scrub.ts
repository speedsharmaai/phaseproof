// What a step saw, as it may be written to disk: no secret fields and none of the known values.
import { parseJson } from '../../kernel';
import { redact } from './redact';

export const scrub = (
  value: unknown,
  secrets: readonly string[] = [],
  names: readonly string[] = [],
): unknown =>
  parseJson(
    secrets.reduce(
      (text, secret) => text.split(JSON.stringify(secret).slice(1, -1)).join('<redacted>'),
      JSON.stringify(redact(value, names)),
    ),
  );
