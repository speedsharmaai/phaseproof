#!/usr/bin/env node
import { createEngine, main } from '../cli/io';
import { findRoot } from '../phase/io';

const start = process.cwd();
const root = process.argv[2] === 'init' ? start : findRoot(start);
process.exitCode = await main(process.argv.slice(2), {
  out: console.log,
  err: console.error,
  engine: createEngine((code) => process.exit(code)),
  root,
  folder: start,
  shortName: true,
});
