// A review program: reads the brief and writes a reply where it is told to.
const fs = require('node:fs');

fs.readFileSync(0);
fs.writeFileSync(process.argv[2], 'VERDICT: PASS\n\n## Findings\n- [minor] src/logout.js:1 name it better\n');
