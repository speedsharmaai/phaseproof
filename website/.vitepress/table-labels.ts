// Writes into each table what a stacked row on a phone needs: each cell's column name, and the roles
// a browser drops once CSS stops showing the parts as a table. Imports nothing, so it tests alone.
export interface Token {
  type: string;
  content: string;
  children: Token[] | null;
  attrSet(name: string, value: string): void;
}

const ROLES: Record<string, string> = {
  table_open: 'table',
  thead_open: 'rowgroup',
  tbody_open: 'rowgroup',
  tr_open: 'row',
  th_open: 'columnheader',
  td_open: 'cell',
};

const plain = (inline: Token): string =>
  (inline.children ?? [])
    .filter((child) => child.type === 'text' || child.type === 'code_inline')
    .map((child) => child.content)
    .join('')
    .trim();

export function labelTables(tokens: Token[]): void {
  const heads: string[] = [];
  const row: Token[] = [];
  tokens.forEach((token, index) => {
    const role = ROLES[token.type];
    if (role) token.attrSet('role', role);
    if (token.type === 'table_open') heads.length = 0;
    if (token.type === 'tr_open') row.length = 0;
    if (token.type === 'th_open') heads.push(plain(tokens[index + 1]!));
    if (token.type === 'td_open') token.attrSet('data-label', heads[row.push(token) - 1] ?? '');
  });
}
