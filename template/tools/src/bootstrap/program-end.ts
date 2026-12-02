// Copied from mrzli/project-tooling by its sync. Edit it there.
import { constants } from 'node:os';

import { ensureNever } from './never';
import type { NotStarted, ProgramEnd, StartFailure, Step } from './steps';

// How a program that ran ended, from the status and the signal that Bun
// reports for it. Pure, and shared by the start-up's effects and the
// project's.

// The exit code of a program that a signal ended is this plus the signal's
// number, as in a shell.
const signalBase = 128;

// The exit code of a program that was not found, as in a shell.
const notFoundStatus = 127;

// The exit code of a program that could not be started for another reason.
const notStartedStatus = 1;

// A program's signal, as Bun reports it: its name, its number, or null when no
// signal ended the program.
export type EndSignal = NodeJS.Signals | number | null;

// How a program ended with status, or ended by signal.
export function programEnd(status: number, signal: EndSignal): ProgramEnd {
  if (signal !== null) {
    const number = typeof signal === 'number' ? signal : constants.signals[signal];
    return { status: signalBase + number, problem: `ended by signal ${signal}` };
  }
  return { status, problem: status === 0 ? undefined : `exit status ${status}` };
}

// How a step whose program could not be started ended, for the reason in
// failure, such as a program that is not installed.
export function couldNotStart(step: Step, failure: StartFailure): NotStarted {
  const program = step.argv[0];
  const start = `could not start ${program} for ${step.name}`;
  switch (failure.kind) {
    case 'not-found': {
      return {
        status: notFoundStatus,
        problem: `${start}: ${program} was not found or is not executable`,
      };
    }
    case 'error': {
      return { status: notStartedStatus, problem: `${start}: ${String(failure.error)}` };
    }
    default: {
      return ensureNever(failure);
    }
  }
}
