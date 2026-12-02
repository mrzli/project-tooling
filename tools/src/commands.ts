import type { Command } from '@mrzli-jslib/cli';

// The declaration of bin/dev: its commands, their options and arguments, and
// the texts of their help, as @mrzli-jslib/cli reads them. run-dev.ts maps
// each command to the code that runs it. Declarations only: building one runs
// nothing.

const verify = {
  name: 'verify',
  summary: 'Run all the required checks',
  description:
    "Run, in order, sync --check on this repository, which checks that its copies of the template's owned files, folders and package.json parts equal the template's, git diff --check on the worktree and the index, the format check, lint, the type check, the tests, and the template's own verify in a new project copied from the template under .scratch/temp/template-check/. Stops at the first that fails, and exits with its status.",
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

const onlyOption = {
  long: 'only',
  description:
    'Comma-separated project folder names, such as trading-app,trading-lab, instead of all of them.',
  value: { kind: 'text' },
  placeholder: 'names',
  required: false,
} as const;

export const sync = {
  name: 'sync',
  summary: 'Sync what the template owns into each project',
  description:
    "Make each project's files that the template owns equal to the template's, as template/sync.json says: the owned files and folders, such as the configuration, tools/AGENTS.md, src/dev.ts and src/bootstrap/, and the owned fields and entries of tools/package.json. The project keeps its own name, dependencies and other scripts and dev dependencies, and its starting files, which sync never touches. tools/docs/conventions/shared/ comes from .meta's library template in the owner folder, so sync fails with a message when .meta is missing. It removes the files of an owned folder that the template lacks.\n\n" +
    'Projects are the local repositories that arc projects local lists and that have the marker file tools/project-tooling.json: all of them, or those that --only names. Folders given as arguments are synced instead, with or without a marker, so that a project moved onto the template by hand gets its first one.\n\n' +
    'Each other project is synced without touching its checkout: in a new Git worktree in a temporary folder, on a new branch sync-project-tooling-<commit> from its main branch (main or master), with the files written, its lockfile updated by bun install when package.json changed, the marker file recording the newest commit of this repository that changed template/, its bin/dev verify, and a commit. On success the worktree is removed and the branch stays in the project. When a step fails, the worktree stays with the synced files uncommitted, and sync reports its path; clearing the temporary folder loses them, and git worktree prune in the project then removes the stale entry. A project whose sync branch exists already, or that has both main and master or neither, is refused.\n\n' +
    'This repository is a project too. It is synced in the checkout that runs, on its current branch, which must not be main or master, and only the paths that sync writes must be clean. Its sync first refreshes template/tools/docs/conventions/shared/ from .meta and commits it, when they differ.\n\n' +
    'Refuses, and writes nothing, when this repository has uncommitted or ignored files under template/. A failing project does not stop the others, and makes sync exit 1.',
  options: {
    only: onlyOption,
    check: {
      long: 'check',
      description:
        "Write nothing, run only Git's reading steps and arc projects local, list the projects that differ, and exit 1 when any does. Another project is checked as a sync would find it: on its main branch's commit, not its checkout, and it fails when a sync would refuse it. This repository is checked in the checkout that runs, and there a template copy of the shared conventions that differs from .meta's is a difference too. A marker file behind the template's newest commit is not.",
    },
  },
  arguments: {
    kind: 'positionals',
    positionals: [
      {
        name: 'path',
        description: 'A project folder, instead of the projects that arc finds.',
        value: { kind: 'path' },
        required: false,
        repeating: true,
      },
    ],
  },
} as const satisfies Command;

export const updateDeps = {
  name: 'update-deps',
  summary: "Update the template's pins and sync the projects",
  description:
    "Move the template's pinned dev dependencies to the newest versions that the template's bunfig.toml allows: exact pins and its minimum release age. Updates template/tools/package.json, regenerates template/tools/bun.lock with Bun, and commits both on the current branch, which must not be main or master. Then syncs the projects as sync does, always this repository among them, which takes the new pins into each project with its bun install, its verify, and its own branch and commit. A project's own dependencies stay as they are.\n\n" +
    'Refuses, and changes nothing, when any check that the sync needs fails first, such as when this repository has uncommitted or ignored files under template/ or .meta is missing. A failing project, including a failed verify, is reported at the end without stopping the rest, and makes it exit 1.',
  options: {
    only: {
      ...onlyOption,
      description: `${onlyOption.description} It limits the projects that are synced, not the template, and this repository is always synced.`,
    },
    check: {
      long: 'check',
      description: 'Change nothing, list the newer versions, and exit 1 when any exists.',
    },
  },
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
    commands: [verify, init, sync, updateDeps],
  },
} as const satisfies Command;

export type DevProgram = typeof devProgram;
