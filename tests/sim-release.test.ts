import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { textValue, isRecord } from '../src/kernel';
import { parsed } from './helpers';

const read = (rel: string) =>
  readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n?/g, '\n');

test('the release is 1.0.4 in both manifests and the changelog', () => {
  assert.equal(parsed(read('package.json'), isRecord)['version'], '1.0.4');
  assert.equal(parsed(read('package.json'), isRecord)['private'], true);
  assert.equal(parsed(read('.claude-plugin/plugin.json'), isRecord)['version'], '1.0.4');
  assert.match(read('CHANGELOG.md'), /^# Changelog\n\n## 1\.0\.4 /);
});

test("0.15.0 carries phase 06's change to the stack scanner as well as the simulation", () => {
  const entry = read('CHANGELOG.md').split('\n## ')[11];
  assert.match(textValue(entry), /at most 50/);
  assert.match(textValue(entry), /phaseproof sim/);
});

test('README and PRIVACY.md say that sim runs docker, pulls images and starts containers', () => {
  for (const file of ['README.md', 'PRIVACY.md']) assert.match(read(file), /docker/i);
  assert.match(read('README.md'), /nothing but `docker`|runs `docker`/);
  assert.match(read('PRIVACY.md'), /sim init/);
  assert.match(read('PRIVACY.md'), /pulling and building happen with the network on/i);
});

test('the simulate skill refuses to write when code is closed, and writes under sim/ only', () => {
  const skill = read('skills/simulate/SKILL.md');
  assert.match(skill, /^---\nname: simulate\n/);
  assert.match(skill, /plan a phase or a quick change/);
  assert.match(skill, /under `sim\/` only/);
});
