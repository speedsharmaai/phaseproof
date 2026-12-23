// The project's own check: no file may be left marked broken.
const { existsSync } = require('node:fs');

if (existsSync('src/broken.js')) {
  console.error('src/broken.js is still here');
  process.exit(1);
}
console.log('check passed');
