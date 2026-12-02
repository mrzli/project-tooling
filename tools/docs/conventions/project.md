# The project's tools

This repository's own rules for its tools, beside the general ones in
`../../AGENTS.md`. This repository is itself a project of the template in
`template/`, so its owned files are copies of the template's.

## Commands

- `bin/dev verify` runs, in order:
  1. the owned-copies check: this repository's owned files, owned folders and
     owned `package.json` parts equal the template's, and
     `template/sync.json` lists every file of `template/` that exists;
  2. `git diff --check` on the worktree and the index, the format check,
     lint, the type check and the tests;
  3. the template's own verify, in a new project copied from the template
     into `.scratch/temp/template-check/owner/project/`, beside a link
     `.scratch/temp/template-check/mrzli-jslib` to the owner folder, as
     `init` would set it up. It plans the copy as `init` does, so it fails
     where `init` would refuse the template.

  It stops at the first that fails and exits with its status. A later `sync
  --check` on this repository replaces the owned-copies check.

- `bin/dev init <path>` sets up the template's tooling in the existing Git
  repository at `<path>`. It refuses, and writes nothing, when:
  - the manifest is missing or invalid;
  - a file that the manifest lists is missing from the template, or a
    starting file holds a placeholder other than `{{name}}`;
  - the path is not an existing folder, its name cannot be part of a package
    name (lowercase letters, digits, dots, hyphens, underscores, at most 206
    characters, so that `<name>-tooling` fits npm's 214), it has no `.git`,
    or it has `bin/dev` or `tools/` already;
  - the target has uncommitted changes in the paths init would write;
  - this repository has uncommitted or ignored files under `template/`,
    because the commit init records would not describe what it copies.

  Otherwise it copies the manifest's owned and starting files (keeping
  their permissions, so `bin/dev` stays executable), fills `{{name}}` with
  the target's folder name, writes `tools/project-tooling.json` with this
  repository's `HEAD`, and runs the target's `bin/dev verify`, whose
  start-up installs from the lockfile first. It exits with verify's status
  and commits nothing.

## Changing an owned file

Change it in `template/` and copy it here, or the owned-copies check fails.
The template's TypeScript is linted, type-checked and tested only through the
copy check, so run `bin/dev verify` after changing it.

## Modules

- `src/commands.ts`: the declaration of the commands.
- `src/run-dev.ts`: `runDev`, which reads the words and runs a command.
- `src/run-verify.ts`: the order of `verify`'s checks.
- `src/verify.ts`: the steps that the template's verify also runs, and
  running steps.
- `src/init.ts`: the policy of `init`: the target checks, the marker text.
- `src/run-init.ts`: the order of `init`'s steps.
- `src/manifest.ts`: reading `template/sync.json`.
- `src/project-files.ts`: the files a new project gets from the template,
  which `init` and the template copy both write.
- `src/owned-copies.ts`: the owned-copies check.
- `src/template-copy.ts`: the template's verify in a copy.
- `src/effects.ts`: the real effects that `runDev` passes to the commands.
