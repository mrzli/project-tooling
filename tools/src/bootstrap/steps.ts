// Copied from mrzli/project-tooling by its sync. Edit it there.
// The programs that the start-up and the commands run, and how the start-up's
// ended. Types only.

// A program to run, without a shell: what it is called in a message, where it
// runs and its words, the program first.
export interface Step {
  readonly name: string;
  readonly cwd: string;
  readonly argv: readonly [string, ...string[]];
}

// How a step ended: what went wrong, or undefined when it succeeded, and what
// it printed on its standard output.
export interface StepEnd {
  readonly problem: string | undefined;
  readonly stdout: string;
}
