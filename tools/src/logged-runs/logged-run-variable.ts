// Copied from mrzli/project-tooling by its sync. Edit it there.
import type { Environment } from '../bootstrap';

// The environment variable that marks a logged run's child process. The
// programs that child runs inherit it, so they write no log of their own.
export const loggedRunVariable = 'DEV_LOGGED_RUN';

// Whether the environment is that of a logged run's child, which runs the
// command itself instead of starting another logged run.
export function isLoggedRun(environment: Environment): boolean {
  return environment[loggedRunVariable] !== undefined;
}
