import { read, type Values } from '@mrzli-jslib/cli';

import { type DevInput, ensureNever, runStepCaptured } from './bootstrap';
import { devProgram } from './commands';
import {
  listFiles,
  makeLink,
  pathKind,
  readBytes,
  readTemplateFile,
  readText,
  removeFolder,
  runStep,
  writeFileWithMode,
  writeText,
} from './effects';
import { runInit, type InitEffects } from './run-init';
import { runVerify, type VerifyEffects } from './run-verify';

// bin/dev's words, read by the declaration in commands.ts, and each command
// mapped to the code that runs it. src/dev.ts calls runDev after the install
// check.

// The values of the command given.
type Given = Values<typeof devProgram>['subcommand'];

// What the commands use of the outside world.
type DevEffects = VerifyEffects & InitEffects & { readonly write: (text: string) => void };

// Reads the words and runs the command they name, or answers the completion,
// shows the help or reports a usage error (exit code 2). Returns the exit
// code. A bare bin/dev shows the full help as an error, with exit code 2.
export async function runDev(input: DevInput): Promise<number> {
  const effects: DevEffects = {
    ...input.output,
    runStep: (step) => runStep(step, input.environment),
    readText,
    readBytes,
    writeText,
    readTemplateFile,
    writeFile: writeFileWithMode,
    removeFolder,
    makeLink,
    listFiles,
    pathKind,
    runStepCaptured: (step) => runStepCaptured(step, input.environment),
  };
  const result = await read(devProgram, input.words, input.width);
  switch (result.outcome) {
    case 'completion': {
      effects.write(result.text);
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
      return runVerify(input.projectFolder, input.ownerFolder, input.bun, effects);
    }
    case 'init': {
      return runInit(input.projectFolder, input.workingFolder, given.positionals.path, effects);
    }
    default: {
      return ensureNever(given);
    }
  }
}
