type Program = {
  readonly path: string | null;
  readonly endpoint: string | null;
  readonly daemonId: string | null;
};

export type Signed = {
  readonly files: object;
  readonly docker: Program | null;
  readonly lines: readonly string[];
};

const dockerNote = ({ docker }: Signed): string =>
  docker
    ? `docker: ${docker.path}, endpoint ${docker.endpoint ?? 'unknown'}, daemon ${String(docker.daemonId).slice(0, 12)}. sim run uses this program and refuses any other daemon.`
    : 'Docker was not found or is not answering, so no docker program is recorded. sim run refuses until you approve again with Docker running.';

export const proofNote = (proof: Signed): string => {
  const signed = `Proof required. Signed ${Object.keys(proof.files).length} files under sim/. They are closed to edits now; a change by any route closes code until you approve again.`;
  const overlay = proof.lines.length
    ? ['What the overlay does to each service:', ...proof.lines]
    : [];
  return [signed, ...overlay, dockerNote(proof)].join('\n');
};
