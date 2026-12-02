import type { Command } from '@mrzli-jslib/cli';

// The declaration of bin/dev: its commands, their options and arguments, and
// the texts of their help, as @mrzli-jslib/cli reads them. run-dev.ts maps
// each command to the code that runs it. Declarations only: building one runs
// nothing.

const verify = {
  name: 'verify',
  summary: 'Run all the required checks',
  description:
    "Run, in order, the check that this repository's copies of the template's owned files, folders and package.json parts equal the template's, git diff --check on the worktree and the index, the format check, lint, the type check, the tests, and the template's own verify in a new project copied from the template under .scratch/temp/template-check/. Stops at the first that fails, and exits with its status.",
  options: {},
  arguments: { kind: 'positionals', positionals: [] },
} as const satisfies Command;

export const devProgram = {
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

export type DevProgram = typeof devProgram;
