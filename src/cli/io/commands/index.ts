import type { Command } from '../context';
import { allow } from './allow';
import { approve } from './approve';
import { block } from './block';
import { check } from './check';
import { doctor } from './doctor';
import { facts } from './facts';
import { gate } from './gate';
import { hosts } from './hosts';
import { init } from './init';
import { install } from './install';
import { next } from './next';
import { proof } from './proof';
import { providers } from './providers';
import { report } from './report';
import { review } from './review';
import { roles } from './roles';
import { sim } from './sim';
import { stack } from './stack';
import { status } from './status';
import { uninstall } from './uninstall';
// Last, so that the built files keep the order of the modules that were there before it.
import { affected } from './affected';
import { unnoticed } from './unnoticed';

export const COMMANDS: Readonly<Record<string, Command>> = {
  init,
  status,
  approve,
  check,
  gate,
  facts,
  affected,
  unnoticed,
  roles,
  block,
  allow,
  providers,
  review,
  install,
  uninstall,
  hosts,
  stack,
  sim,
  proof,
  doctor,
  report,
  next,
};

// Marked pure so that a hook's bundle, which never asks, does not carry every command.
export const COMMAND_NAMES: readonly string[] = /* @__PURE__ */ Object.freeze(
  /* @__PURE__ */ Object.keys(COMMANDS),
);
