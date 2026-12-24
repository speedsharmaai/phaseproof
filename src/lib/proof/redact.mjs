// Takes secrets out of everything a report shows. It works on text only: it cannot see inside a screenshot or a video.
export { HIDDEN, makeRedactor, MAX_SECRETS, MIN_LENGTH, ordinary, variants } from '../../kernel/index.ts';
export {
  beforeNext,
  fillReferences,
  linesOf,
  MAX_PER_LINE,
  parseEnv,
  readEnv,
  secretParts,
  unclear,
  urlPasswords,
  withDefaults,
} from '../../sim/index.ts';
export { collectSecrets, envFiles, MAX_ENV_FILES } from '../../sim/io/index.ts';
