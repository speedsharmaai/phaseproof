export type Prepare = {
  readonly patch?: string | null;
  readonly proof?: boolean;
  readonly changes?: string;
  readonly bust?: boolean;
};

export type Args = {
  readonly name: string | null;
  readonly patch: string | null;
  readonly proof: boolean;
  readonly clean: string | null;
  readonly changes?: string;
  readonly bust?: boolean;
};

export declare const inTmp: (dir: string) => boolean;
export declare const exampleNames: () => string[];
export declare function prepare(name: string, options?: Prepare): string;
export declare function clean(dir: string): void;
export declare function parseArgs(argv: readonly string[]): Args;
