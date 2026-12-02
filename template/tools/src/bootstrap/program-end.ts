// Copied from mrzli/project-tooling by its sync. Edit it there.
import { constants } from 'node:os';

import type { ProgramEnd, Step } from './steps';

// How a program that ran ended, from the status and the signal that Bun
// reports for it. Pure, and shared by the start-up's effects and the
// project's.

// The exit code of a program that a signal ended is this plus the signal's
// number, as in a shell.
const signalBase = 128;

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

// What went wrong when a step's program could not be started, such as a
// program that is not installed.
export function couldNotStart(step: Step, error: unknown): string {
  return `could not start ${step.argv[0]} for ${step.name}: ${String(error)}`;
}
