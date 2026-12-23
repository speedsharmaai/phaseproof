#!/usr/bin/env node
import { main } from '../cli/main.mjs';
import { findRoot } from '../lib/project.mjs';

const start = process.cwd();
const root = process.argv[2] === 'init' ? start : findRoot(start);
process.exitCode = await main(process.argv.slice(2), { root, shortName: true });
