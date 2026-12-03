# The project's tools

This repository's own rules for its tools, beside the general ones in
`../../AGENTS.md`. This repository is itself a project of the template in
`template/`, so its owned files are copies of the template's.

## Commands

- `bin/dev verify` runs, in order:
  1. `sync --check` on this repository: its owned files, owned folders and
     owned `package.json` parts equal the template's (with
     `tools/docs/conventions/shared/` compared to `.meta`'s), the template's
     own `tools/docs/conventions/shared/` equals `.meta`'s, and
     `template/sync.json` lists every file of `template/` that exists. It
     does not need `template/` to be committed;
  2. `git diff --check` on the worktree and the index, the format check,
     lint, the type check and the tests;
  3. the template's own verify, in a new project copied from the template
     into `.scratch/temp/template-check/owner/project/`, beside a link
     `.scratch/temp/template-check/mrzli-jslib` to the owner folder, as
     `init` would set it up. It plans the copy as `init` does, so it fails
     where `init` would refuse the template.

  It stops at the first that fails and exits with its status.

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

  Otherwise it copies the manifest's owned and starting files (with their
  modes as Git stores them, 0o644 or 0o755, so `bin/dev` stays executable),
  fills `{{name}}` with
  the target's folder name, writes `tools/project-tooling.json` with the
  template commit (below), and runs the target's `bin/dev verify`, whose
  start-up installs from the lockfile first. It exits with verify's status
  and commits nothing.

- `bin/dev sync [paths...] [--only <names>] [--check]` brings the owned files
  of the projects equal to the template's:
  - Projects: the folders given, each the top folder of a Git repository,
    with or without the marker file (so that a project moved onto the
    template by hand gets its first marker, and nothing else changes). With
    none, the local repositories that `arc projects local` lists and that
    have `tools/project-tooling.json`. `--only` takes comma-separated folder
    names and limits either list; a name no project has is a usage error
    (exit 2).
  - What it writes: the manifest's owned files, the files of its owned
    folders (and removes the files of those folders that the template
    lacks), and the owned fields and entries of `tools/package.json`, merged
    into the project's own as `.meta`'s `libs sync` merges them. Files are
    compared and copied as bytes with their modes as Git stores them: 0o755
    when any execute bit is set, otherwise 0o644, so the umask makes no
    difference. The template's
    `tools/docs/conventions/shared/` is not the source of that folder:
    `.meta`'s `templates/base/docs/conventions/shared/` is, found in the
    owner folder, and sync fails with a message when it is missing. It never
    touches starting files.
  - The marker records the template commit: the newest commit of this
    repository that changed `template/` (`git log -1 --format=%H --
    template/`). Its template equals the one copied, because sync refuses,
    as `init` does, when `template/` has uncommitted or ignored files. A
    commit outside `template/`, such as a sync of this repository, does not
    move it, so a sync settles. The marker is written whenever it is
    missing, invalid or records another commit, and the run's other changes
    do not decide it.
  - Every other project is synced without touching its checkout, which may
    hold uncommitted work and any branch. Per changed project, in order:
    1. its main branch is the local `main` or `master`; it fails when it has
       both or neither, or when the branch
       `sync-project-tooling-<7-character commit>` exists already;
    2. `git worktree add --detach` of the main branch, by its full name
       `refs/heads/<name>` so that no tag can stand for it, in a new folder
       in the system's temporary folder (`sync-<name>-<random>/<name>`),
       where the sync is planned; with no change, the worktree is removed
       and no branch is made;
    3. `git switch -c` of the sync branch in the worktree; the files
       written; the folder `tools/.links/mrzli-jslib` with a link to each
       library that the written `package.json` links, which the worktree
       lacks, made by the bootstrap's `linkManifestLibraries`; `bun install` in
       `tools/` when `package.json` changed, to bring `bun.lock` in line; the project's
       `bin/dev verify`; `git add` and `git commit` of the paths written;
    4. on success, `git worktree remove` and the temporary folder's removal.
       The branch stays in the project, for someone to merge.

    When a step of 3 fails or throws, the worktree stays with the synced
    files uncommitted on the branch, and sync reports its path. Clearing
    the system's temporary folder loses those files, and `git worktree
    prune` in the project then removes the stale worktree entry. A failure
    does not stop the other projects, and makes sync exit 1.

  - This repository is one of them (its main checkout in the list, or any
    path to it). It is synced in the checkout that runs, on its current
    branch, with no new branch or worktree, and its own uncommitted work
    stays: only the paths that sync writes must be clean, ignored files
    included. It refuses to commit on `main`, `master` or a detached `HEAD`.
    When the template's `tools/docs/conventions/shared/` differs from
    `.meta`'s, sync first makes it equal and commits it on that branch, and
    the projects record that commit. Sync refuses that case when this
    repository is not among its projects.
  - `--check` writes nothing, runs only Git's reading steps and `arc
    projects local`, reports the projects that differ, and exits 1 when any
    differs. It predicts a sync: for every other project it reads the files
    committed on the main branch (`git ls-tree`, and `git cat-file
    --filters`, which converts them as a checkout would), not the
    checkout, and fails the project that a sync would refuse (both main
    branches or neither, or an existing sync branch). It does not need
    `template/` to be committed. This repository is checked in the checkout
    that runs, as `verify` needs, and there the template's copy of the
    shared conventions differing from `.meta`'s is a difference too. A
    marker that is only behind the template commit is no difference; a
    missing or invalid one is.
  - Choice taken: `.meta`'s `libs sync` neither branches, verifies nor
    commits, so the worktree, the branch name and what a failed verify
    leaves behind are this repository's own.

- `bin/dev update-deps [--only <names>] [--check]`:
  1. resolves the newest versions of `template/tools/package.json`'s
     registry dev dependencies with `bun update --latest --lockfile-only` in
     a throwaway folder that holds only those pins and the template's
     `bunfig.toml`, so exact pins and the three-day `minimumReleaseAge`
     apply (`link:` entries stay);
  2. with `--check`, reports `pkg: old → new` and exits 1 when any is newer;
  3. otherwise, runs every check that can refuse the sync first: the
     projects, the template and `.meta`, `template/` committed and clean,
     this repository on a branch other than `main` or `master`, and no
     uncommitted or ignored changes in the paths that this repository's sync
     of the new pins would write;
  4. writes the new pins, regenerates `template/tools/bun.lock` with `bun
     install --lockfile-only` in a throwaway folder (the stand-in project
     name `template` stands for `{{name}}` while Bun runs, and goes back),
     and commits both on the current branch;
  5. then runs `sync` on the projects, `--only` limiting them, and always on
     this repository, so that its own verify keeps passing. That takes the
     pins into each project with its own `bun install`, verify and commit.

  A project's own dependencies are left as they are, as the decision for the
  template says.

## Changing an owned file

Change it in `template/`, commit it, and run `bin/dev sync` here (or copy it
by hand), or `sync --check` in `verify` fails. The template's TypeScript is
linted, type-checked and tested only through the copy check, so run `bin/dev
verify` after changing it.

## Modules

- `src/commands.ts`: the declaration of the commands.
- `src/run-dev.ts`: `runDev`, which reads the words and runs a command.
- `src/run-verify.ts`: the order of `verify`'s checks.
- `src/verify.ts`: the steps that the template's verify also runs, and
  running steps.
- `src/init.ts`: the policy of `init`: the target checks.
- `src/run-init.ts`: the order of `init`'s steps.
- `src/sync.ts`: the policy of `sync`: choosing projects, the branches it
  starts from and commits on, the branch and commit names, the reports.
- `src/run-sync.ts`: the order of `sync`'s steps, for one project and for all.
- `src/update-deps.ts`: the policy of `update-deps`: the pins, the changes, the
  lockfile's name.
- `src/run-update-deps.ts`: the order of `update-deps`' steps.
- `src/template-commit.ts`: the marker file and the template commit it
  records, shared by `init` and `sync`.
- `src/merge.ts`: the merge of the owned `package.json` parts.
- `src/manifest.ts`: reading `template/sync.json`.
- `src/project-files.ts`: the files a new project gets from the template,
  which `init`, `sync` and the template copy all read.
- `src/owned-copies.ts`: the comparison of a project's owned copies with the
  template's, and the check that the manifest lists every template file.
- `src/template-copy.ts`: the template's verify in a copy.
- `src/effects.ts`: the real effects that `runDev` passes to the commands.
