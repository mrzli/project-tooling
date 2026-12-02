import type { Command } from '@mrzli-jslib/cli';

import { withLoggedRuns } from './logged-runs';

// The declaration of bin/dev: its commands, their options and arguments, and
// the texts of their help, as @mrzli-jslib/cli reads them. run-dev.ts maps
// each command to the code that runs it. Declarations only: building one runs
// nothing.

// The commands whose full output goes to a log in
// .scratch/temp/logs/<command>/ (see logged-runs/): the terminal shows only
// what the command reports, then the log's path. List a command's name here to
// log it. Write it as const, so that the types know which commands are logged.
export const loggedCommands = [] as const;

const verify = {
  name: 'verify',
  summary: 'Run all the required checks',
  description:
    'Run, in order, git diff --check on the worktree and the index, the format check, lint, the type check and the tests. Stops at the first that fails, and exits with its status.',
  options: {},
  arguments: { kind: 'positionals', positionals: [] },
} as const satisfies Command;

const program = {
  name: 'bin/dev',
  summary: "The project's commands",
  description: "The project's commands.",
  epilogue: 'bin/dev <command> --help describes a command.',
  options: {},
  arguments: {
    kind: 'subcommands',
    placeholder: 'command',
    heading: 'Commands',
    commands: [verify],
  },
} as const satisfies Command;

// The program with its logged commands. With full true, each of them also
// takes a --full flag, which shows the whole output on the terminal too; its
// value is in the command's parsed options, for run-dev.ts to pass on.
export const devProgram = withLoggedRuns(program, loggedCommands, { full: false });

export type DevProgram = typeof devProgram;
