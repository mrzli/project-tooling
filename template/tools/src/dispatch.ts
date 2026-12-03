import type { Values } from '@mrzli-jslib/cli';

import { type DevInput, type DevOutput, ensureNever } from './bootstrap';
import type { devProgram } from './commands';
import { isLoggedRun, reporter, runLogged } from './logged-runs';
import { runSteps, type StepEffects, verifySteps } from './verify';

// Each command that bin/dev's words name, mapped to the code that runs it.
// runDev in run-dev.ts calls runParsed once the words are read.

// The values of the command given.
type Given = Values<typeof devProgram>['subcommand'];

// What the commands use of the outside world.
export type DevEffects = DevOutput & StepEffects;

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
