# project-tooling

The template for a project's development tooling: `bin/dev`, one command for
the project's tasks, and `tools/`, the Bun package that implements it with
`@mrzli-jslib/cli`. Any project can use it. The `@mrzli-jslib/*` libraries
do not: their tooling lives in `~/projects/personal/mrzli-jslib/.meta`.

## Layout

- `template/` holds every file a project gets, at the path it has in the
  project, such as `template/bin/dev` and `template/tools/src/dev.ts`.
- `template/sync.json` lists them:
  - `files` and `folders` are owned. The template keeps owning them, and a
    sync overwrites them in each project.
  - `package` names the owned fields and object entries of
    `tools/package.json`.
  - `starting` files are copied once, then the project owns them. Their
    `{{name}}` placeholder is the project's repository name.
- `bin/dev` and `tools/` are this repository's own tooling, itself a project
  of the template. Its owned files are copies of `template/`'s, and
  `tools/project-tooling.json` is its marker. Read `tools/AGENTS.md` before
  changing them.

## Rules

- Change an owned file in `template/` first, commit it, then copy it to this
  repository's own `bin/dev` or `tools/` with `bin/dev sync` (or copy it by
  hand and check with `bin/dev sync --check`). Never change only the copy.
- A file added to `template/` goes into `template/sync.json` in the same
  change.
- `template/tools/docs/conventions/shared/` is a copy of `.meta`'s
  `templates/library/docs/conventions/shared/`. Edit it there, then
  `bin/dev sync .` refreshes the copy.
- A marker records the newest commit of this repository that changed
  `template/`, which may sit on a branch other than the main one. Bring a
  branch whose commits were synced into other projects into the main branch
  by fast-forwarding, so that those commits keep their hashes. If it must be
  rebased, run `bin/dev sync` on those projects again afterward.
- Work in progress goes in `.scratch/`. Transient files go in
  `.scratch/temp/`, which Git ignores.

## Checks

- `bin/dev verify` for every change. It also runs `sync --check` on this
  repository, which checks that the owned copies equal the template and
  that the template's shared conventions equal `.meta`'s, and runs the
  template's own verify in a new project copied from it under
  `.scratch/temp/template-check/`.
