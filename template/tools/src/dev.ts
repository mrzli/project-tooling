#!/usr/bin/env bun
// Copied from mrzli/project-tooling by its sync. Edit it there.
import { dirname, join, resolve } from 'node:path';

import {
  type DevOutput,
  ensureNever,
  ensureToolPackages,
  findOwnerFolder,
  installEffects,
  isRestarted,
  RESTART_VARIABLE,
  restartEnvironment,
  runInherited,
  runStepCaptured,
  startAction,
} from './bootstrap';

// The project's one command: bin/dev <command>. This is the only module that
// reads process state: it reads it once, with the project's folder, found
// from this script's location (tools/src/dev.ts), and the owner folder, found
// through Git, and passes it to the project's runDev in run-dev.ts, with the
// output.
//
// This module imports nothing from the tools' packages, such as
// @mrzli-jslib/cli, because a new checkout or worktree has none until
// ensureToolPackages has installed them. run-dev.ts, which uses them, is
// imported only after that.
const projectFolder = resolve(dirname(import.meta.path), '../..');

// The words that start this script again with the same Bun and its options.
const restart: readonly [string, ...string[]] = [
  process.execPath,
  ...process.execArgv,
  import.meta.path,
];

// Whether this process is the new one that an install started. The mark is
// then removed from the environment, so that the programs that the commands
// run, such as another bin/dev of this project, do not inherit it.
const restarted = isRestarted(process.env, projectFolder);
delete process.env[RESTART_VARIABLE];

// The first word of Archon's completion request, which the shell's completion
// sends on Tab. run-dev.ts answers it.
const completeRequest = '__complete';

// The width that the help and the usage wrap at when the output is not a
// terminal.
const defaultWidth = 80;

const output: DevOutput = {
  write: (text) => {
    process.stdout.write(text);
  },
  out: (line) => {
    console.log(line);
  },
  err: (line) => {
    console.error(line);
  },
};

async function main(words: readonly string[]): Promise<number> {
  const owner = await findOwnerFolder(projectFolder, runStepCaptured);
  if (owner.kind === 'problem') {
    output.err(`bin/dev: ${owner.message}`);
    return 1;
  }
  // The completion runs on every Tab and must stay fast and quiet, so it
  // skips the install: without the packages it fails, which completes
  // nothing.
  if (words[0] !== completeRequest) {
    const installed = await ensureToolPackages(
      join(projectFolder, 'tools'),
      owner.path,
      process.execPath,
      installEffects(output.err),
    );
    const action = startAction(installed, restarted);
    switch (action.kind) {
      case 'run': {
        break;
      }
      case 'restart': {
        return runInherited([...restart, ...words], restartEnvironment(process.env, projectFolder));
      }
      case 'fail': {
        output.err(`bin/dev: ${action.problem}`);
        return 1;
      }
      default: {
        return ensureNever(action);
      }
    }
  }
  const { runDev } = await import('./run-dev');
  return runDev({
    words,
    width: process.stdout.columns ?? defaultWidth,
    projectFolder,
    ownerFolder: owner.path,
    workingFolder: process.cwd(),
    environment: process.env,
    bun: process.execPath,
    // isTTY is undefined when the standard input is no terminal, though its
    // type says boolean.
    interactive: process.stdin.isTTY ?? false,
    restart,
    output,
  });
}

process.exitCode = await main(process.argv.slice(2));
