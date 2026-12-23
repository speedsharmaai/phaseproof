// A review program: reads the brief, notes what it was given, and writes a reply where it is told to.
const fs = require('node:fs');

const call = { program: 'reviewer', args: process.argv.slice(2), stdin: fs.readFileSync(0, 'utf8') };
fs.appendFileSync(process.env.FAKE_CALLS, `${JSON.stringify(call)}\n`);
fs.writeFileSync(process.argv[2], 'VERDICT: PASS\n\n## Findings\n- [minor] src/logout.js:1 name it better\n');
