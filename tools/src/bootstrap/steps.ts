// Copied from mrzli/project-tooling by its sync. Edit it there.
// The programs that the start-up runs, and how they ended. Types only.

// A program to run, without a shell: what it is called in a message, where it
// runs and its words.
export interface Step {
  readonly name: string;
  readonly cwd: string;
  readonly argv: readonly string[];
}

// How a step ended: what went wrong, or undefined when it succeeded, and what
// it printed on its standard output.
export interface StepEnd {
  readonly problem: string | undefined;
  readonly stdout: string;
}
