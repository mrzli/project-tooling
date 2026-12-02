#!/usr/bin/env bun
// Copied from mrzli/project-tooling by its sync. Edit it there.
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import {
  type DevOutput,
  ensureNever,
  ensureToolPackages,
  findOwnerFolder,
  ignoringInterrupts,
  installEffects,
  isRestarted,
  restartEnvironment,
  runInherited,
  runStepCaptured,
  startAction,
  withoutRestartMark,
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

// The Bun that runs this script.
const bun = process.execPath;

// The words that start this script again with the same Bun and its options.
const restart: readonly [string, ...string[]] = [bun, ...process.execArgv, import.meta.path];

const workingFolder = process.cwd();

const temporaryFolder = tmpdir();

const processors = availableParallelism();

// Whether this process is the new one that an install started, and the
// environment without that mark, in which every program runs but the new
// process, so that none inherits the mark.
const restarted = isRestarted(process.env, projectFolder);
const environment = withoutRestartMark(process.env);

// The first word of Archon's completion request, which the shell's completion
// sends on Tab. run-dev.ts answers it.
const completeRequest = '__complete';

// The width that the help and the usage wrap at when the output is not a
// terminal.
const defaultWidth = 80;

// The channel to the bin/dev that started this one as its child with an IPC
// channel. process.send is undefined when no process did, as Node documents.
const send = process.send?.bind(process);
const sendToParent =
  send === undefined
    ? undefined
    : (message: unknown): void => {
        send(message);
      };

const output: DevOutput = {
  writeOut: (chunk) => {
    process.stdout.write(chunk);
  },
  writeErr: (chunk) => {
    process.stderr.write(chunk);
  },
  out: (line) => {
    console.log(line);
  },
  err: (line) => {
    console.error(line);
  },
};

async function main(words: readonly string[]): Promise<number> {
  const owner = await findOwnerFolder(projectFolder, (step) => runStepCaptured(step, environment));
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
      bun,
      installEffects(output.err, environment),
    );
    const action = startAction(installed, restarted);
    switch (action.kind) {
      case 'run': {
        break;
      }
      case 'restart': {
        return restartWith(words);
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
    processors,
    projectFolder,
    ownerFolder: owner.path,
    workingFolder,
    temporaryFolder,
    environment,
    bun,
    // isTTY is undefined when the standard input is no terminal, though its
    // type says boolean.
    interactive: process.stdin.isTTY ?? false,
    restart,
    output,
    now: () => Date.now(),
    sendToParent,
    events: process,
    exit: (code) => process.exit(code),
  });
}

// Runs the words again in a new process, marked as the new one, and returns
// its exit code. When this one has a parent channel, the new one gets its own,
// whose messages go on to the parent. Ctrl+C reaches the new one, and this one
// ignores it, so that it waits and ends with the new one's status.
async function restartWith(words: readonly string[]): Promise<number> {
  const end = await ignoringInterrupts(process, () =>
    runInherited(
      { name: 'the restart of bin/dev', cwd: workingFolder, argv: [...restart, ...words] },
      restartEnvironment(environment, projectFolder),
      sendToParent,
    ),
  );
  switch (end.kind) {
    case 'ended': {
      return end.exitCode;
    }
    case 'not-started': {
      output.err(`bin/dev: ${end.problem}`);
      return end.status;
    }
    default: {
      return ensureNever(end);
    }
  }
}

process.exitCode = await main(process.argv.slice(2));
