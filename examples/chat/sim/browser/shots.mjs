import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect } from '@playwright/test';

const out = process.env.PP_OUT ?? '/out';
const seen = [];

// One named screenshot of a page or an element. Mode "write" saves it as the reference; any other mode compares it with the reference
// of the same name using Playwright's own comparison, and records same, changed or new without failing the test.
export async function shot(target, name, testInfo) {
  if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(name)) throw new Error(`screenshot name "${name}" must be lower-case letters, digits and "-"`);
  const png = await target.screenshot({ animations: 'disabled', caret: 'hide' });
  mkdirSync(`${out}/shots`, { recursive: true });
  writeFileSync(`${out}/shots/${name}.png`, png);
  const entry = { name, file: `${name}.png`, verdict: 'written' };
  if (process.env.PP_MODE === 'write') {
    expect(png).toMatchSnapshot(`${name}.png`);
  } else if (!existsSync(`${out}/refs/${name}.png`)) entry.verdict = 'new';
  else {
    try {
      expect(png).toMatchSnapshot(`${name}.png`);
      entry.verdict = 'same';
    } catch {
      entry.verdict = 'changed';
      const diff = testInfo.attachments.find((a) => a.name === `${name}-diff.png`);
      if (diff?.path) {
        writeFileSync(`${out}/shots/${name}.diff.png`, readFileSync(diff.path));
        entry.diff = `${name}.diff.png`;
      }
    }
  }
  seen.push(entry);
  writeFileSync(`${out}/shots/index.json`, `${JSON.stringify(seen)}\n`);
  return entry;
}
