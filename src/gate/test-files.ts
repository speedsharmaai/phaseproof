// Which files count as tests, by their name and place.
const TEST_FILE = [
  /(^|\/)(tests?|__tests__|spec)\/.+\.(c|m)?[jt]sx?$/,
  /\.(test|spec|cy)\.(c|m)?[jt]sx?$/,
  /_(test|spec)\.(c|m)?[jt]sx?$/,
  /(^|\/)(tests?\/.+|test_[^/]+|[^/]+_test|tests|conftest)\.py$/,
  /_test\.go$/,
  /(^|\/)(spec|test)\/.+\.rb$|_(spec|test)\.rb$/,
  /(^|\/)tests\/.+\.rs$/,
  /(^|\/)[A-Z]\w*(Tests?|Spec|IT)\.(java|kt|cs|swift)$|(^|\/)src\/test\/.+\.(java|kt)$/,
];
const NOT_TEST = /(^|\/)(fixtures?|__fixtures__|__snapshots__|testdata|mocks?|__mocks__)\//;

// The same places for git, wider than the patterns above: its answers are filtered by them.
export const TEST_GLOBS: readonly string[] = [
  '**/test/**',
  '**/tests/**',
  '**/__tests__/**',
  '**/spec/**',
  '**/*.test.*',
  '**/*.spec.*',
  '**/*.cy.*',
  '**/*_test.*',
  '**/*_spec.*',
  '**/test_*.py',
  '**/tests.py',
  '**/conftest.py',
  '**/*Test.*',
  '**/*Tests.*',
  '**/*Spec.*',
  '**/*IT.*',
  '**/*.rs',
];

export const isTestFile = (path: string): boolean =>
  !NOT_TEST.test(path) && TEST_FILE.some((pattern) => pattern.test(path));
