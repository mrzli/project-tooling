// Copied from mrzli/project-tooling by its sync. Edit it there.
// Logged runs: a command whose full output goes to a log in
// .scratch/temp/logs/<command>/. bin/dev runs it as a child process, and the
// terminal shows only what the command reports, then the log's path. The
// project lists its logged commands in src/commands.ts. This folder imports
// only from ../bootstrap and the types of @mrzli-jslib/cli, which
// with-logged-runs.ts needs, so that it adds nothing to what src/dev.ts runs
// before the install: only commands.ts and run-dev.ts import this folder.
export { failureMessage, failureTailLines, tail } from './failure';
export { keptLogs, logFileName, logsToRemove } from './log-files';
export { isLoggedRun, loggedRunVariable } from './logged-run-variable';
export { isReport, reporter } from './report';
export type { Report, Reporter } from './report';
export { runLogged } from './run-logged';
export type { LoggedRun, LoggedRunInput } from './run-logged';
export { passingOnStops, stopAction } from './stops';
export type { StopAction } from './stops';
export { withLoggedRuns } from './with-logged-runs';
export type { Program, ProgramWithFull } from './with-logged-runs';
