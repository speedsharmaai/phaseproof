// What every outside reviewer is asked, however it is reached.
export type Question = {
  readonly model: string;
  readonly brief: string;
  readonly env: NodeJS.ProcessEnv;
};
