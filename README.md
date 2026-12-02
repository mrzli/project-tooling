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
records this repository's commit in `tools/project-tooling.json`, installs
the packages and runs the new project's `bin/dev verify`. It commits nothing,
and refuses a repository that has `bin/dev` or `tools/`, or uncommitted
changes in the paths it writes.

It needs Bun, Git, and the `@mrzli-jslib` libraries checked out at
`~/projects/personal/mrzli-jslib`.
