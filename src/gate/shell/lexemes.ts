// A command cut into the pieces a shell treats as one. Every character is in exactly one of them.
const LEXEME = new RegExp(
  [
    /\\[\s\S]?/, // a backslash and what it stands before
    /\$\(/,
    /\$'/,
    /<<<|&&?|\|\|?/,
    /[^\\$'"`<>&|;() \t\n]+/, // a run of ordinary characters
    /[\s\S]/,
  ]
    .map((part) => part.source)
    .join('|'),
  'gu',
);

export const lexemes = (text: string): string[] => text.match(LEXEME) ?? [];
