# Project Tooling

A template for a project's development tooling. A project that uses it gets:

- `bin/dev`, one command for the project's development tasks.
- `tools/`, the Bun package behind `bin/dev`.

The commands are declared once with `@mrzli-jslib/cli`. It reads them, writes
their help, and completes them in the shell through Archon.

## Requirements

- Bun and Git.
- The `@mrzli-jslib` libraries and `.meta`, checked out at
  `~/projects/personal/mrzli-jslib`.
- `arc` (Archon's command), for `sync` and `update-deps` only.

## Repository layout

| Path                  | Contents                                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------------- |
| `template/`           | The files a project gets.                                                                       |
| `template/sync.json`  | Which of those files the template keeps owning, and which ones the project owns after setup.    |
| `bin/dev`, `tools/`   | This repository's own tooling, itself a project of the template.                                |

Run `bin/dev verify` to check this repository and the template.

## Commands

### `bin/dev init <path>`

Sets the template up in an existing Git repository. It:

1. Copies the template's files.
2. Fills in the project's name.
3. Records the newest commit of this repository that changed `template/` in
   `tools/project-tooling.json`, the marker file.
4. Installs the packages.
5. Runs the new project's `bin/dev verify`.

It commits nothing. It refuses a repository that has `bin/dev` or `tools/`,
or that has uncommitted changes in the paths it writes.

### `bin/dev sync [paths...] [--only <names>] [--check]`

Brings the template's later changes into the projects that use it.

Which projects it syncs:

- Without paths, the projects from Archon's `arc projects local` that have the
  marker file `tools/project-tooling.json`.
- With paths, the folders given, with or without a marker.

What it changes in each project:

- It overwrites the files that `template/sync.json` lists as owned.
- In `tools/package.json`, it takes the owned fields and keeps the project's
  own.
- It copies `tools/docs/conventions/shared/` from `.meta`'s base template.
- It never touches the starting files.

How it commits:

- Each changed project is synced in a new Git worktree in a temporary folder.
  The worktree is on a new branch `sync-project-tooling-<commit>`, made from
  the project's `main` or `master` branch.
- In the worktree, sync runs the project's `bin/dev verify` and commits.
- The project's own checkout stays untouched. Sync leaves the branch in the
  project for you to merge, and removes the worktree.
- When a step fails, the worktree stays with the synced files uncommitted,
  and sync prints its path.
- This repository is a project too. Sync applies to it on its current branch,
  never on `main` or `master`.

With `--check`, sync writes nothing. It checks each other project's main
branch as a sync would, and exits with code 1 when a project differs.

### `bin/dev update-deps [--only <names>] [--check]`

Moves the template's pinned dev dependencies to the newest versions that its
three-day `minimumReleaseAge` allows. It:

1. Updates `template/tools/package.json`.
2. Regenerates `template/tools/bun.lock`.
3. Commits both on the current branch, which must not be `main` or `master`.
4. Syncs the projects, always including this repository, so each one takes
   the new pins.

## After `init`

In the project:

1. Commit the result on a branch.
2. Add the project's own commands.
3. Write the project's specifics in `tools/docs/conventions/project.md`.
4. Make `bin/dev verify` the project's required check.
5. If the project runs Oxlint or oxfmt from its root, leave `tools/` out of
   those runs. Add that rule to the project's root `AGENTS.md`, where an agent
   that changes the root's lint or format configuration reads it.

A project moved onto the template by hand follows the same steps.

Why `tools/` stays out of root runs:

- The owned `tools/.oxlintrc.json` is type-aware. An Oxlint run from the root
  fails on a type-aware configuration nested in `tools/`.
- A root oxfmt run leaves `tools/` out so that only the owned `.oxfmtrc.json`
  formats it.
- `bin/dev verify` lints and formats `tools/` with the owned configurations.
