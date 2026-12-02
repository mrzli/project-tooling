// Copied from mrzli/project-tooling by its sync. Edit it there.
import type { Installed } from './install';
import { ensureNever } from './never';
import type { Environment } from './steps';

// What bin/dev does after the install check. Bun does not always find
// packages that were installed after the process started, so after an install
// the same words run again in a new process, which finds them installed.

// The environment variable that marks the new process. Its value is the
// project's folder, so that bin/dev of another project, run from a command,
// does not take the mark as its own.
export const RESTART_VARIABLE = 'PROJECT_TOOLING_RESTARTED';

export const START_ACTION_KINDS = ['run', 'restart', 'fail'] as const;
export type StartActionKind = (typeof START_ACTION_KINDS)[number];

export interface StartActionBase {
  readonly kind: StartActionKind;
}

// Run the command in this process.
export interface StartActionRun extends StartActionBase {
  readonly kind: 'run';
}

// Run the same words again in a new process.
export interface StartActionRestart extends StartActionBase {
  readonly kind: 'restart';
}

// Stop with the problem.
export interface StartActionFail extends StartActionBase {
  readonly kind: 'fail';
  readonly problem: string;
}

export type StartAction = StartActionRun | StartActionRestart | StartActionFail;

// What to do after the install check ended with installed. restarted says
// whether this process is the new one that an install started. The new
// process finds the packages installed, so a second install there means that
// starting again would not end, and it stops instead.
export function startAction(installed: Installed, restarted: boolean): StartAction {
  switch (installed.kind) {
    case 'unchanged': {
      return { kind: 'run' };
    }
    case 'installed': {
      return restarted
        ? {
            kind: 'fail',
            problem:
              "the tools' packages were installed again after bin/dev restarted to load them; stopping instead of restarting again",
          }
        : { kind: 'restart' };
    }
    case 'failed': {
      return { kind: 'fail', problem: installed.problem };
    }
    default: {
      return ensureNever(installed);
    }
  }
}

// Whether the environment marks this process as the new one that an install
// in projectFolder started.
export function isRestarted(environment: Environment, projectFolder: string): boolean {
  return environment[RESTART_VARIABLE] === projectFolder;
}

// The environment of the new process: the environment, with the mark.
export function restartEnvironment(environment: Environment, projectFolder: string): Environment {
  return { ...environment, [RESTART_VARIABLE]: projectFolder };
}

// The environment without the mark, for every program that bin/dev runs
// other than the new process, so that no program inherits the mark, such as
// another bin/dev of this project that a command runs.
export function withoutRestartMark(environment: Environment): Environment {
  const { [RESTART_VARIABLE]: _mark, ...rest } = environment;
  return rest;
}
