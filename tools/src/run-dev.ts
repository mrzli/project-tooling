import { read, usageError, type Values } from '@mrzli-jslib/cli';

import { type DevInput, ensureNever, linkEffects, runStepCaptured } from './bootstrap';
import { devProgram, sync, updateDeps } from './commands';
import {
  listFiles,
  makeLink,
  makeTemporaryFolder,
  pathKind,
  readCommittedFile,
  readTemplateFile,
  readText,
  removeFile,
  removeFolder,
  runStep,
  withScratchFolder,
  writeFileWithMode,
  writeText,
} from './effects';
import { runInit, type InitEffects } from './run-init';
import { runSync, type SyncEffects, type SyncPlaces } from './run-sync';
import { runUpdateDeps, type UpdateDepsEffects } from './run-update-deps';
import { runVerify, type VerifyEffects } from './run-verify';
import { onlyNames } from './sync';

// bin/dev's words, read by the declaration in commands.ts, and each command
// mapped to the code that runs it. src/dev.ts calls runDev after the install
// check.

// The values of the command given.
type Given = Values<typeof devProgram>['subcommand'];

// What the commands use of the outside world.
type DevEffects = VerifyEffects &
  InitEffects &
  SyncEffects &
  UpdateDepsEffects & { readonly writeOut: (chunk: Uint8Array | string) => void };

// Reads the words and runs the command they name, or answers the completion,
// shows the help or reports a usage error (exit code 2). Returns the exit
// code. A bare bin/dev shows the full help as an error, with exit code 2.
export async function runDev(input: DevInput): Promise<number> {
  const effects: DevEffects = {
    ...input.output,
    runStep: (step) => runStep(step, input.environment),
    readText,
    writeText,
    readTemplateFile,
    writeFile: writeFileWithMode,
    removeFile,
    removeFolder,
    withScratchFolder: (use) => withScratchFolder(input.temporaryFolder, use),
    makeTemporaryFolder: (prefix) => makeTemporaryFolder(input.temporaryFolder, prefix),
    makeLink,
    link: linkEffects,
    listFiles,
    pathKind,
    runStepCaptured: (step) => runStepCaptured(step, input.environment),
    readCommittedFile: (folder, object) => readCommittedFile(folder, object, input.environment),
  };
  const result = await read(devProgram, input.words, input.width);
  switch (result.outcome) {
    case 'completion': {
      effects.writeOut(result.text);
      return 0;
    }
    case 'help': {
      effects.out(result.text);
      return 0;
    }
    case 'error': {
      effects.err(result.message);
      return result.exitCode;
    }
    case 'parsed': {
      return runCommand(result.values.subcommand, input, effects);
    }
    default: {
      return ensureNever(result);
    }
  }
}

function runCommand(given: Given, input: DevInput, effects: DevEffects): Promise<number> {
  switch (given.name) {
    case 'verify': {
      return runVerify(placesOf(input), effects);
    }
    case 'init': {
      return runInit(input.projectFolder, input.workingFolder, given.positionals.path, effects);
    }
    case 'sync': {
      const only = onlyNames(given.options.only);
      if (only.kind === 'problem') {
        return Promise.resolve(reportUsage(input, effects, sync, only.message));
      }
      return runSync(
        placesOf(input),
        { paths: given.positionals.path, only: only.names, check: given.options.check },
        effects,
      );
    }
    case 'update-deps': {
      const only = onlyNames(given.options.only);
      if (only.kind === 'problem') {
        return Promise.resolve(reportUsage(input, effects, updateDeps, only.message));
      }
      return runUpdateDeps(
        placesOf(input),
        { only: only.names, check: given.options.check },
        effects,
      );
    }
    default: {
      return ensureNever(given);
    }
  }
}

function placesOf(input: DevInput): SyncPlaces {
  return {
    repositoryFolder: input.projectFolder,
    ownerFolder: input.ownerFolder,
    workingFolder: input.workingFolder,
    bun: input.bun,
  };
}

// Reports a problem with the words of a command, with its usage, and returns
// the exit code.
function reportUsage(
  input: DevInput,
  effects: DevEffects,
  command: typeof sync | typeof updateDeps,
  problem: string,
): number {
  const error = usageError(command, [devProgram.name], problem, input.width);
  effects.err(error.message);
  return error.exitCode;
}
