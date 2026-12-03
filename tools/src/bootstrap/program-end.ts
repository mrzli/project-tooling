// Copied from mrzli/project-tooling by its sync. Edit it there.
import { constants } from 'node:os';

import { ensureNever } from './never';
import type {
  CapturedEndNotStarted,
  InheritedEnd,
  InheritedEndEnded,
  InheritedEndNotStarted,
  NotStarted,
  ProgramEnd,
  StartFailure,
  Step,
} from './steps';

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

// The name of a signal number, such as SIGSEGV for 11, or `signal <number>`
// when no signal has it.
export function signalName(signal: number): string {
  const found = Object.entries(constants.signals).find(([, number]) => number === signal);
  return found === undefined ? `signal ${signal}` : found[0];
}

// The number of a signal, given by its name or its number.
function signalNumber(signal: NodeJS.Signals | number): number {
  return typeof signal === 'number' ? signal : constants.signals[signal];
}

// The exit code of a process that a signal ended, from the signal's name or
// number, as a shell gives it. It is also the code for a process that ends
// itself after a stop signal.
export function signalExitCode(signal: NodeJS.Signals | number): number {
  return signalBase + signalNumber(signal);
}

// How a program ended with status, or ended by signal.
export function programEnd(status: number, signal: EndSignal): ProgramEnd {
  if (signal !== null) {
    const number = signalNumber(signal);
    return { status: signalExitCode(number), problem: `ended by ${signalName(number)}` };
  }
  return { status, problem: status === 0 ? undefined : `exit status ${status}` };
}

// The exit code for the process from a program run with the terminal's output,
// as runInherited returns its end, reporting the problem of one that could not
// start.
export function exitCodeOf(end: InheritedEnd, report: (problem: string) => void): number {
  switch (end.kind) {
    case 'ended': {
      return end.exitCode;
    }
    case 'not-started': {
      report(end.problem);
      return end.status;
    }
    default: {
      return ensureNever(end);
    }
  }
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

// The end that a runner gives for a program that ran and ended with status,
// or ended by signal: its exit code, and its problem as programEnd words it.
export function endedEnd(status: number, signal: EndSignal): InheritedEndEnded {
  const end = programEnd(status, signal);
  return { kind: 'ended', exitCode: end.status, problem: end.problem };
}

// The end that a runner gives for a program that could not be started.
export function notStartedEnd(end: NotStarted): InheritedEndNotStarted & CapturedEndNotStarted {
  return { kind: 'not-started', status: end.status, problem: end.problem };
}
