# project-tooling

A template for a project's development tooling: `bin/dev`, one command for a
project's development tasks, and `tools/`, the Bun package behind it. The
commands are declared once with `@mrzli-jslib/cli`, which reads them, writes
their help and completes them in the shell through Archon.

`template/` holds the files a project gets. `template/sync.json` lists which
of them the template keeps owning and which ones the project owns after
setup.

This repository's own `bin/dev` is a project of the template. Run
`bin/dev verify` to check it and the template.

Run `bin/dev init <path>` to set the template up in an existing Git
repository: it copies the template's files, fills in the project's name,
records the newest commit of this repository that changed `template/` in
`tools/project-tooling.json`, installs the packages and runs the new
project's `bin/dev verify`. It commits nothing, and refuses a repository that
has `bin/dev` or `tools/`, or uncommitted changes in the paths it writes.

After `init`, commit the result on a branch, add the project's own commands,
write its specifics in `tools/docs/conventions/project.md`, and make
`bin/dev verify` the project's required check. When the project runs Oxlint
or oxfmt from its root, also leave `tools/` out of those runs, and add that
rule to the project's root `AGENTS.md`, where an agent changing the root's
lint or format configuration reads it. A project moved onto the template by
hand does the same. The owned `tools/.oxlintrc.json` is type-aware, and an
Oxlint run from the root fails on a type-aware configuration nested in
`tools/`. A root oxfmt run leaves `tools/` out so that only the owned
`.oxfmtrc.json` formats it. `bin/dev verify` lints and formats `tools/` with
the owned configurations.

Run `bin/dev sync [paths...] [--only <names>] [--check]` to bring the
template's later changes into the projects that use it. It finds them through
Archon's `arc projects local`, keeping those with the marker file
`tools/project-tooling.json`, or takes the folders you give, with or without a
marker. It overwrites the files that `template/sync.json` lists as owned, takes
the owned fields of `tools/package.json` and keeps the project's own, copies
`tools/docs/conventions/shared/` from `.meta`'s library template, and never
touches the starting files. Each changed project is synced in a new Git
worktree in a temporary folder, on its own branch
`sync-project-tooling-<commit>` from its `main` or `master` branch, with its
`bin/dev verify` and a commit. The project's own checkout stays untouched: the
branch is left in the project for you to merge, and the worktree is removed.
When a step fails, the worktree stays with the synced files uncommitted, and
sync prints its path. This repository is a project too: it is synced on its
current branch, never on `main` or `master`. `--check` writes nothing, checks
each other project's main branch as a sync would, and exits 1 when a project
differs.

Run `bin/dev update-deps [--only <names>] [--check]` to move the template's
pinned dev dependencies to the newest versions that its three-day
`minimumReleaseAge` allows. It updates `template/tools/package.json`,
regenerates `template/tools/bun.lock`, commits both on the current branch
(never `main` or `master`), then syncs the projects, always this repository
among them, which takes the new pins into each one.

It needs Bun, Git, and the `@mrzli-jslib` libraries and `.meta` checked out at
`~/projects/personal/mrzli-jslib`. `sync` and `update-deps` also need `arc`.
