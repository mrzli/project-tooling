// Copied from mrzli/project-tooling by its sync. Edit it there.
// The programs that the start-up and the commands run, and how they ended.
// Types, and the kinds of their unions.

// An environment to run programs in.
export type Environment = Readonly<Record<string, string | undefined>>;

// A program to run, without a shell: what it is called in a message, where it
// runs and its words, the program first.
export interface Step {
  readonly name: string;
  readonly cwd: string;
  readonly argv: readonly [string, ...string[]];
}

// How a program ended.
export interface ProgramEnd {
  // Its exit code: 128 plus the signal's number when a signal ended it, 127
  // when it was not found, or 1 when it could not be started otherwise.
  readonly status: number;
  // What went wrong, such as "exit status 2" or "ended by SIGTERM", or
  // undefined when it succeeded.
  readonly problem: string | undefined;
}

// How a program that could not be started ended: always with a problem.
export interface NotStarted extends ProgramEnd {
  readonly problem: string;
}

export const START_FAILURE_KINDS = ['not-found', 'error'] as const;
export type StartFailureKind = (typeof START_FAILURE_KINDS)[number];

export interface StartFailureBase {
  readonly kind: StartFailureKind;
}

// No program to start was found where it was looked for: nothing there, or
// nothing executable.
export interface StartFailureNotFound extends StartFailureBase {
  readonly kind: 'not-found';
}

// Starting the program failed with error.
export interface StartFailureError extends StartFailureBase {
  readonly kind: 'error';
  readonly error: unknown;
}

// Why a program could not be started.
export type StartFailure = StartFailureNotFound | StartFailureError;

// How a step of the start-up ended: what went wrong, or undefined when it
// succeeded, and what it printed on its standard output.
export interface StepEnd {
  readonly problem: string | undefined;
  readonly stdout: string;
}

export const INHERITED_END_KINDS = ['ended', 'not-started'] as const;
export type InheritedEndKind = (typeof INHERITED_END_KINDS)[number];

export interface InheritedEndBase {
  readonly kind: InheritedEndKind;
}

// The program ran with the terminal's output, so it has shown its own
// problems, and ended with the exit code. problem says how it went wrong, as
// programEnd words it, such as "exit status 2" or "ended by SIGTERM", or is
// undefined when it succeeded.
export interface InheritedEndEnded extends InheritedEndBase {
  readonly kind: 'ended';
  readonly exitCode: number;
  readonly problem: string | undefined;
}

// The program could not be started, for the reason in problem, and ends
// with status.
export interface InheritedEndNotStarted extends InheritedEndBase, NotStarted {
  readonly kind: 'not-started';
}

// How a program that ran with the terminal's input and output, or with its
// output in a file, ended.
export type InheritedEnd = InheritedEndEnded | InheritedEndNotStarted;

export const CAPTURED_END_KINDS = ['ended', 'not-started'] as const;
export type CapturedEndKind = (typeof CAPTURED_END_KINDS)[number];

export interface CapturedEndBase {
  readonly kind: CapturedEndKind;
}

// The program ended with the exit code, and wrote the output and the errors.
// problem says how it went wrong, as programEnd words it, such as
// "exit status 2" or "ended by SIGTERM", or is undefined when it succeeded.
export interface CapturedEndEnded extends CapturedEndBase {
  readonly kind: 'ended';
  readonly exitCode: number;
  readonly problem: string | undefined;
  readonly output: string;
  readonly errors: string;
}

// The program could not be started, for the reason in problem, and ends
// with status.
export interface CapturedEndNotStarted extends CapturedEndBase, NotStarted {
  readonly kind: 'not-started';
}

// How a program whose standard output and error were captured ended.
export type CapturedEnd = CapturedEndEnded | CapturedEndNotStarted;
