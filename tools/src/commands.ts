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

const init = {
  name: 'init',
  summary: "Set up the template's tooling in an existing Git repository",
  description:
    "Set up bin/dev and tools/ from the template in this repository in the Git repository at <path>, which must be an existing folder with a .git, with neither bin/dev nor tools/, and with no uncommitted changes in the paths init writes. The folder name is the project's name: lowercase letters, digits, dots, hyphens and underscores, at most 206 characters. Refuses, and writes nothing, when this repository has uncommitted or ignored files under template/.\n\n" +
    "Copies the template's owned and starting files, fills in the project's name, writes tools/project-tooling.json with this repository's commit, then runs the new project's bin/dev verify, which installs the packages from the lockfile first, and exits with its status. Commits nothing in the project.",
  options: {},
  arguments: {
    kind: 'positionals',
    positionals: [
      {
        name: 'path',
        description: 'The project, an existing Git repository.',
        value: { kind: 'text' },
        required: true,
      },
    ],
  },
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
    commands: [verify, init],
  },
} as const satisfies Command;

export type DevProgram = typeof devProgram;
