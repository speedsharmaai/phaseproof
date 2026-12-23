// The simulation and the proof report, against the fake docker. Linux and macOS only.
import { approved, change, cli, write } from '../lib/projects.mjs';
import { MOCKS, fakeDocker, reportProject, scenario, simFiles, simProject } from '../lib/sim.mjs';

const one = (name, prepare, steps) => ({ name, prepare, steps: () => steps });

const storedWithDocker = async (box) => {
  await fakeDocker(box);
  approved(box);
};

const SPEC = { openapi: '3.0.0', paths: { '/charges': { post: { responses: { 200: { content: { 'application/json': { example: { id: 'ch_1' } } } } } } } } };
const edit = write('src/a.js', 'export const a = 2;\n');

// What an online run leaves, which needs a terminal to make: the sealed run's own record with another answer from the API.
const seedOnline = change('keep the answer of the sealed run, and the record of an online run that got another one', (box) => {
  const sealed = box.latest('.phaseproof/runs/sim', /^phase-/);
  const record = JSON.parse(box.read(sealed));
  const call = (id) => `${JSON.stringify([{ method: 'POST', path: '/charges', status: 200, request: null, response: { id, currency: 'eur' } }])}\n`;
  const keep = (run, text) => {
    box.put(`.phaseproof/cache/sim/${run}/health/calls-payments.json`, text);
    return { payments: { hash: box.sha256(text), n: 1 } };
  };
  const withCalls = (run, text) => record.scenarios.map((s) => ({ ...s, calls: keep(run, text) }));
  box.put('.phaseproof/runs/sim/online-run.json', { ...record, run: 'online-run', online: { addresses: {} }, scenarios: withCalls('online-run', call('two')) });
  box.put(sealed, { ...record, scenarios: withCalls(record.run, call('one')) });
});

const BROWSER = { services: { app: { health: 'healthcheck' }, web: { health: 'healthcheck' } }, browser: { playwright: '1.65.2', app: { service: 'web', port: 3000 } } };

const simCases = [
  one('sim init writes a first simulation', storedWithDocker, [cli('stack'), cli('sim', 'init'), cli('sim', 'init')]),
  one('sim init with a mock', storedWithDocker, [write('openapi.json', SPEC), cli('stack'), cli('sim', 'init', '--mock', 'payments=openapi.json@app.STRIPE_API_BASE')]),
  one('sim init refused', storedWithDocker, [cli('sim', 'init'), cli('stack'), cli('sim', 'init', '--mock', 'payments'), cli('sim', 'init', '--mock', 'payments=missing.json@app.URL')]),
  one('sim up, status and down', simProject(), [cli('sim', 'up'), cli('sim', 'status'), cli('sim', 'up'), cli('sim', 'down'), cli('sim', 'down'), cli('sim', 'status')]),
  one('sim up refused without an answering daemon', async (box) => {
    await fakeDocker(box, { env: { FAKE_DOCKER_DOWN: '1' } });
    simFiles(box);
  }, [cli('sim', 'up'), cli('sim', 'down', 'now')]),
  one('sim up refused without a simulation', storedWithDocker, [cli('sim', 'up'), cli('sim', 'status', '--calls', 'payments')]),
  one('sim run', simProject(), [cli('sim', 'run'), cli('sim', 'run', '--ref', 'base', 'health'), cli('sim', 'status')]),
  one('sim run refused', simProject({ scenarios: { health: scenario(500) } }), [cli('sim', 'run', 'nothing'), cli('sim', 'run', '--ref', 'middle'), cli('sim', 'run')]),
  one('sim compare', simProject(), [edit, cli('sim', 'compare')]),
  one('sim compare refused before approval', async (box) => {
    await fakeDocker(box);
    simFiles(box);
  }, [cli('sim', 'compare')]),
  one('sim drift', simProject({ manifest: MOCKS }), [cli('sim', 'run'), seedOnline, cli('sim', 'drift')]),
  one('sim drift refused without a run', simProject(), [cli('sim', 'drift')]),
  one('sim pull-browser', simProject({ manifest: BROWSER }), [cli('sim', 'pull-browser', '--check'), cli('sim', 'pull-browser')]),
  one('sim pull-browser refused', simProject(), [cli('sim', 'pull-browser', '--check')]),
  one('sim up refused when the network is not internal', simProject({ env: { FAKE_NOT_INTERNAL: '1' } }), [cli('sim', 'up')]),
  one('sim compare with an image for before', simProject(), [edit, cli('sim', 'compare', '--before-image', 'app=example/app:before')]),
  one('sim status --calls', simProject({ manifest: MOCKS }), [cli('sim', 'up'), cli('sim', 'status', '--calls', 'payments'), cli('sim', 'down')]),
  one('doctor with a simulation', simProject(), [cli('doctor')]),
];

const proofCases = [
  one('proof takes planted secrets out, shows the screenshots and zips the report', reportProject, [edit, cli('proof', '--zip')]),
  one('proof writes the report', simProject(), [edit, cli('proof'), cli('proof', '--no-run', '--single-file', '--out', '../temp/report')]),
  one('proof refused', simProject(), [cli('proof', '--no-run'), cli('proof', '--fast'), cli('proof', '--out', '.')]),
  one('proof that does not pass', simProject({ status: (box) => (box.read('src/a.js').includes('2') ? 500 : 200) }), [edit, cli('proof')]),
  one('a phase that needs proof', simProject({ scope: '**Proof:** required\n' }), [
    edit,
    write('.phaseproof/reviews/phase-01-code.md', 'VERDICT: PASS\n'),
    cli('gate'),
    cli('proof'),
    cli('status'),
    cli('gate'),
  ]),
];

export default { sim: simCases, proof: proofCases };
