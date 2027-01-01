// Which files count as tests, by their name and place.
// Those that name a folder look at the ending first: a path can repeat the folder's name.
const TEST_FILE = [
  /\.(?=(c|m)?[jt]sx?$)(?<=(^|\/)(tests?|__tests__|spec)\/.+\.)/,
  /\.(test|spec|cy)\.(c|m)?[jt]sx?$/,
  /_(test|spec)\.(c|m)?[jt]sx?$/,
  /\.(?=py$)(?<=(^|\/)(tests?\/.+|test_[^/]+|[^/]+_test|tests|conftest)\.)/,
  /_test\.go$/,
  /\.(?=rb$)(?<=(^|\/)(spec|test)\/.+\.)|_(spec|test)\.rb$/,
  /\.(?=rs$)(?<=(^|\/)tests\/.+\.)/,
  /(^|\/)[A-Z]\w*(Tests?|Spec|IT)\.(java|kt|cs|swift)$/,
  /\.(?=(java|kt)$)(?<=(^|\/)src\/test\/.+\.)/,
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

const BESIDE_TESTS =
  /(^|\/)(test|tests|__tests__|fixtures|fixture|__fixtures__|__snapshots__|testdata|__mocks__)\//;

// A test file, or what tests keep beside them. The checks on loosened tests use the narrower one.
export const isTestOrBesideTests = (path: string): boolean =>
  isTestFile(path) || BESIDE_TESTS.test(path);
