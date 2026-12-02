import { constants } from 'node:os';

import type { ProgramEnd, Step } from './verify';

// The real effects of the commands, which run-dev.ts passes to their policy.

// The exit code of a program that a signal ended is this plus the signal's
// number, as in a shell.
const signalBase = 128;

// Runs a step with the terminal's input and output, and returns how it ended.
export async function runStep(step: Step): Promise<ProgramEnd> {
  let child: Bun.Subprocess;
  try {
    child = Bun.spawn([...step.argv], {
      cwd: step.cwd,
      stdin: 'inherit',
      stdout: 'inherit',
      stderr: 'inherit',
    });
  } catch (error) {
    return { status: 1, problem: `could not start ${step.argv[0]}: ${String(error)}` };
  }
  const status = await child.exited;
  const signal = child.signalCode;
  if (signal !== null) {
    const number = typeof signal === 'number' ? signal : constants.signals[signal];
    return { status: signalBase + number, problem: `ended by signal ${signal}` };
  }
  return { status, problem: status === 0 ? undefined : `exit status ${status}` };
}
