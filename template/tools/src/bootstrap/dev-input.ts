// Copied from mrzli/project-tooling by its sync. Edit it there.
// What src/dev.ts passes to the project's runDev in src/run-dev.ts. Types
// only.
import type { Environment } from './steps';

// Writing to the terminal, which every command needs.
export interface DevOutput {
  // Writes the chunk to the standard output as it is, without adding a
  // newline, as the shell's completion needs it.
  readonly writeOut: (chunk: Uint8Array | string) => void;
  // Writes the chunk to the standard error output as it is, without adding a
  // newline.
  readonly writeErr: (chunk: Uint8Array | string) => void;
  // Writes a line to the standard output.
  readonly out: (line: string) => void;
  // Writes a line to the standard error output.
  readonly err: (line: string) => void;
}

// The stop signals that bin/dev listens to.
export type StopSignal = 'SIGINT' | 'SIGTERM' | 'SIGHUP';

// The part of the process that the stop signals and its exit reach: listening
// and stopping to listen, as Node's process events are documented.
export interface ProcessEvents {
  readonly on: (event: StopSignal | 'exit', listener: () => void) => unknown;
  readonly off: (event: StopSignal | 'exit', listener: () => void) => unknown;
}

// The process state that the project's commands may use, read once by
// src/dev.ts, and the output.
export interface DevInput {
  // The words after bin/dev.
  readonly words: readonly string[];
  // The width that help and usage text wrap at: the terminal's, or 80.
  readonly width: number;
  // The number of processors this process may use, such as for how many jobs
  // run at once.
  readonly processors: number;
  // The checkout that runs, the main one or a worktree.
  readonly projectFolder: string;
  // The folder of the project's main checkout, the same in a worktree.
  readonly mainCheckout: string;
  // ~/projects/personal/mrzli-jslib, which holds the linked libraries.
  readonly ownerFolder: string;
  // The folder bin/dev started in, for relative paths in the arguments.
  readonly workingFolder: string;
  // The system's folder for temporary files: TMPDIR, or the system's default.
  readonly temporaryFolder: string;
  // The environment, without the mark of a restart after an install. Pass it
  // as the environment of every program that a command runs.
  readonly environment: Environment;
  // The path of the Bun that runs bin/dev, for the programs that need Bun,
  // so that they use the same version.
  readonly bun: string;
  // Whether the standard input is a terminal, for questions.
  readonly interactive: boolean;
  // The words that start src/dev.ts again with the same Bun and its options,
  // for a command that runs bin/dev in a child process.
  readonly restart: readonly [string, ...string[]];
  readonly output: DevOutput;
  // The time now, in milliseconds since the epoch.
  readonly now: () => number;
  // Sends a message to the bin/dev that started this one as its child with an
  // IPC channel, or undefined when no process did.
  readonly sendToParent: ((message: unknown) => void) | undefined;
  // The stop signals and the process's exit, for cleaning up. Pass it to
  // ignoringInterrupts from bootstrap to ignore Ctrl+C while a program runs.
  readonly events: ProcessEvents;
  // Ends the process with the exit code at once, such as from a stop signal's
  // listener after cleaning up. Code that returns normally returns its exit
  // code from runDev instead.
  readonly exit: (code: number) => never;
}
