// What the readers of env files share.
export type Lines = readonly string[];

// Called for a line with more assignments than are read.
export type Crowded = () => void;

// A line that assigns: the name, the sign and the text after it.
export const ASSIGNMENT = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*(\+?=|:)(.*)$/;

export type Reading = {
  // The file is run by a shell (.envrc).
  readonly shell?: boolean;
  readonly crowded?: Crowded;
  // Called with the name of a value that is not fully understood.
  readonly unread?: (name: string) => void;
  // Called with every line that is not a comment.
  readonly written?: (line: string, name: string) => void;
  // Called with each real assignment and its first reading.
  readonly assigned?: (name: string, value: string, quote: string | undefined) => void;
};

export type Settings = Required<Reading>;

// The last line of the quoted value that is open, and where it closes there.
export type Continued = { readonly until: number; readonly at: number };

export type Found = [name: string, value: string];
