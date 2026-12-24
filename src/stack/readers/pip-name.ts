// The package a requirement names: a name, extras in brackets, then nothing or what may follow.
const REQUIREMENT =
  /^([A-Za-z0-9][A-Za-z0-9._-]*)[ \t\r\n]*(?:\[[^\]]*\][ \t\r\n]*)?(?=$|[;@(<>=!~])/;

export const pipName = (text: string): string | null => REQUIREMENT.exec(text)?.[1] ?? null;
