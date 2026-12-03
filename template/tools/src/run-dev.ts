import { read, type Values } from '@mrzli-jslib/cli';

import { type DevInput, type DevOutput, ensureNever } from './bootstrap';
import { devProgram, loggedCommands } from './commands';
import { runStep } from './effects';
import { isLoggedRun, reporter, runLogged } from './logged-runs';
import { runSteps, type StepEffects, verifySteps } from './verify';

// bin/dev's words, read by the declaration in commands.ts, and each command
// mapped to the code that runs it. src/dev.ts calls runDev after the install
// check.

// The values of the command given.
type Given = Values<typeof devProgram>['subcommand'];

// The names of the logged commands, as text.
const loggedNames: readonly string[] = loggedCommands;

// What the commands use of the outside world.
export type DevEffects = DevOutput & StepEffects;

// Reads the words and runs the command they name, or answers the completion,
// shows the help or reports a usage error (exit code 2). Returns the exit
// code. A bare bin/dev shows the full help as an error, with exit code 2.
export async function runDev(input: DevInput): Promise<number> {
  const effects: DevEffects = {
    ...input.output,
    runStep: (step) => runStep(step, input.environment),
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
      return runParsed(result.values.subcommand, loggedNames, input, effects);
    }
    default: {
      return ensureNever(result);
    }
  }
}

// Runs a command of the names in logged, outside a logged run, as a logged
// run, and any other command itself.
export function runParsed(
  given: Given,
  logged: readonly string[],
  input: DevInput,
  effects: DevEffects,
): Promise<number> {
  if (logged.includes(given.name) && !isLoggedRun(input.environment)) {
    const full = 'full' in given.options && given.options.full === true;
    return runLogged({ command: given.name, full }, input);
  }
  return runCommand(given, input, effects);
}

function runCommand(given: Given, input: DevInput, effects: DevEffects): Promise<number> {
  switch (given.name) {
    case 'verify': {
      // A command's messages go through the reporter, which sends them to the
      // parent bin/dev in a logged run.
      const { out, err } = reporter(effects, input.sendToParent);
      return runSteps(verifySteps(input.projectFolder, input.bun), { ...effects, out, err });
    }
    default: {
      return ensureNever(given.name);
    }
  }
}
