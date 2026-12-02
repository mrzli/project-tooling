// Copied from mrzli/project-tooling by its sync. Edit it there.
// What src/dev.ts passes to the project's runDev in src/run-dev.ts. Types
// only.
import type { Environment } from './steps';

// Writing to the terminal, which every command needs.
export interface DevOutput {
  // Writes text to the standard output as it is, without adding a newline, as
  // the shell's completion needs it.
  readonly write: (text: string) => void;
  // Writes a line to the standard output.
  readonly out: (line: string) => void;
  // Writes a line to the standard error output.
  readonly err: (line: string) => void;
}

// The process state that the project's commands may use, read once by
// src/dev.ts, and the output.
export interface DevInput {
  // The words after bin/dev.
  readonly words: readonly string[];
  // The width that help and usage text wrap at: the terminal's, or 80.
  readonly width: number;
  // The checkout that runs, the main one or a worktree.
  readonly projectFolder: string;
  // ~/projects/personal/mrzli-jslib, which holds the linked libraries.
  readonly ownerFolder: string;
  // The folder bin/dev started in, for relative paths in the arguments.
  readonly workingFolder: string;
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
}
