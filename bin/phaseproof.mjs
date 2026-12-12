#!/usr/bin/env node
import { main } from '../scripts/phaseproof.mjs';
import { findRoot } from '../scripts/lib/project.mjs';

const start = process.cwd();
process.exitCode = await main(process.argv.slice(2), { root: process.argv[2] === 'init' ? start : findRoot(start), shortName: true });
