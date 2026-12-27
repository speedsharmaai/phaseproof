// The rules that need a selector or a list, for eslint.config.ts.
const ASSIGNMENT = 'Nothing is assigned after it is created.';

type Allowed = { readonly exitCode?: boolean; readonly defaultExport?: boolean };

type Rule = { readonly selector: string; readonly message: string };

const rule = (selector: string, message: string): Rule => ({ selector, message });

const assignmentRules = (exitCode: boolean): readonly Rule[] => [
  rule(
    exitCode
      ? "AssignmentExpression:not([left.object.name='process'][left.property.name='exitCode'])"
      : 'AssignmentExpression',
    ASSIGNMENT,
  ),
  rule('UpdateExpression', ASSIGNMENT),
  // A new object, and an error still being made, are the two things it may fill.
  rule(
    "CallExpression[callee.object.name='Object'][callee.property.name='assign']" +
      ":not([arguments.0.type='ObjectExpression']):not([arguments.0.type='ThisExpression'])" +
      ":not([arguments.0.callee.property.name='create'])",
    'Object.assign onto an object that is already there is an assignment the compiler cannot check.',
  ),
];

export const syntaxRules = ({ exitCode = false, defaultExport = false }: Allowed): Rule[] => [
  rule("VariableDeclaration[kind!='const']", 'const only.'),
  ...assignmentRules(exitCode),
  rule('CatchClause[param=null]', 'A catch names its error and does something with it.'),
  rule('ClassDeclaration:not([superClass.name=/Error$/])', 'class is only for an error type.'),
  rule('ClassExpression', 'class is only for an error type.'),
  ...(defaultExport ? [] : [rule('ExportDefaultDeclaration', 'Named exports only.')]),
];

const PARSE = rule(
  "CallExpression[callee.object.name='JSON'][callee.property.name='parse']",
  'Data from outside is read by a parser, once, where it enters.',
);

const OUTSIDE = [
  rule("MemberExpression[object.name='Date'][property.name='now']", 'The clock is an edge.'),
  rule("NewExpression[callee.name='Date'][arguments.length=0]", 'The clock is an edge.'),
  rule("MemberExpression[object.name='Math'][property.name='random']", 'Chance is an edge.'),
];

const PURE_BUILTINS = ['path', 'url', 'util', 'zlib', 'crypto'];

const bannedImports = (builtins: readonly string[]): object => ({
  paths: [
    ...builtins
      .filter((name) => !PURE_BUILTINS.includes(name))
      .flatMap((name) => [name, `node:${name}`])
      .map((name) => ({ name, message: 'Only io/ and entries/ touch the outside world.' })),
    { name: 'node:crypto', allowImportNames: ['createHash', 'createHmac'] },
  ],
});

const NO_EXTENSION = {
  regex: '^\\.{1,2}/.*\\.(ts|js)$',
  message: 'No file extensions in relative imports.',
};

const sourceImports = (banned: object): unknown[] => [
  'error',
  { ...banned, patterns: [NO_EXTENSION] },
];

const edgeFree = (builtins: readonly string[]): object => ({
  files: ['src/**/*.ts'],
  ignores: ['src/**/io/**', 'src/entries/**'],
  rules: {
    'no-restricted-imports': sourceImports(bannedImports(builtins)),
    'no-restricted-globals': ['error', 'process', 'fetch'],
    'no-restricted-syntax': ['error', ...syntaxRules({}), PARSE, ...OUTSIDE],
  },
});

export const edgeRules = (builtins: readonly string[]): object[] => [
  {
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-imports': sourceImports({}),
      'no-restricted-syntax': ['error', ...syntaxRules({}), PARSE],
      'no-restricted-properties': ['error', { object: 'process', property: 'exit' }],
    },
  },
  edgeFree(builtins),
  {
    files: ['src/kernel/json.ts'],
    rules: { 'no-restricted-syntax': ['error', ...syntaxRules({}), ...OUTSIDE] },
  },
  {
    files: ['src/entries/**/*.ts'],
    rules: {
      'no-restricted-syntax': ['error', ...syntaxRules({ exitCode: true }), PARSE],
      'no-restricted-properties': 'off',
    },
  },
  {
    files: ['tooling/*.ts'],
    rules: { 'no-restricted-syntax': ['error', ...syntaxRules({ exitCode: true })] },
  },
  {
    files: ['tooling/eslint.config.ts'],
    rules: { 'no-restricted-syntax': ['error', ...syntaxRules({ defaultExport: true })] },
  },
];
