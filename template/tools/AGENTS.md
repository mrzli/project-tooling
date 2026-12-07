# The tools

`bin/dev` is the project's one command for its development tasks, and `tools/`
is its own package. Read `docs/conventions/project.md` before changing the
tools: it holds this project's commands, checks and exceptions to the rules
below.

## Owned files

The template in `mrzli/project-tooling` owns some of the files in `tools/`
and `../bin/dev`: those that `project-tooling`'s `template/sync.json` lists
as owned files and folders, and the `package.json` fields and entries it
names. They include
this file, `../bin/dev`, the configuration files, `src/dev.ts`,
`src/bootstrap/`, `src/logged-runs/` and `docs/conventions/shared/`. A sync from
`project-tooling` overwrites them. Do not edit them here. Change them in
`project-tooling` and sync.

Everything else is the project's own, such as `package.json`'s `name` and
`dependencies`, `bun.lock`, the program in `src/`, its tests, and
`docs/conventions/project.md`. `project-tooling.json` records the
`project-tooling` commit that the tools were set up or last synced from. Only
`project-tooling` writes it.

## How bin/dev starts

1. `bin/dev` runs `src/dev.ts` with Bun, without loading a `.env`, and with
   the `@mrzli-jslib/source` condition, so linked libraries resolve to their
   TypeScript source and need no build.
2. `src/dev.ts` finds the main checkout through Git's common folder, so a
   worktree finds it too, and the owner folder: `mrzli-jslib` two levels
   above the main checkout.
3. Except for the shell's completion, `src/bootstrap/` checks the install. It
   makes `.links/mrzli-jslib` a real folder that holds one symbolic link to
   each library linked as `link:.links/mrzli-jslib/<name>`, each to
   `<owner folder>/<name>`, and nothing else, after checking that each of
   those libraries exists and is set up. An old link at that path to the
   whole owner folder is replaced by the folder. The check deletes nothing
   but symbolic links, and reports a problem when the folder holds anything
   else. A package that links no library gets no folder and needs no owner
   folder. `src/bootstrap/links.ts` decides what to do in a pure function
   from what it finds, and does it through the effects. Then it runs
   `bun install --frozen-lockfile` when the packages are missing or came from
   another lockfile, manifest or checkout.
4. After an install, `src/dev.ts` runs the same words again in a new process,
   because Bun does not always find packages installed after it started. The
   new process finds them installed. If it would install again, it stops
   instead of looping. When `bin/dev` runs as the child of another with an
   IPC channel, the new process's messages go on to that parent.
5. `src/dev.ts` imports `src/run-dev.ts`, the project's program, only then,
   and calls its `runDev(input)`. The input holds all the process state that
   the commands may use (`src/bootstrap/dev-input.ts`) and the output.

`src/dev.ts` and `src/bootstrap/` import no package and nothing of the
project's code, because they run before the install. `test/dev.test.ts`
checks this.

## Commands

- `src/commands.ts` declares the commands once, for `@mrzli-jslib/cli`, which
  reads the words, writes the help and usage errors, and answers the
  completion. Declarations run nothing.
- `src/run-dev.ts` maps each command to the code that runs it, in the
  template through `runParsed` in `src/dispatch.ts`. Load a command's code
  only when it runs, so help and completion stay fast.
- Commands get typed values from `cli`. Never read the words by hand.
- A usage error, including a bare `bin/dev`, exits 2. Report a usage problem
  that the declaration cannot express with `cli`'s `usageError`.
- `bin/dev` declares `archon-completion: __complete` in its first 1,024
  bytes. Archon's completion runs `bin/dev __complete <words>`, discards
  standard error, and completes nothing on a nonzero exit.
- Never declare a command named `__complete`.
- A command whose full output goes to a log is a logged command. List its
  name in `loggedCommands` in `src/commands.ts`, written as const. `runParsed`
  then runs it in a child process (`src/logged-runs/`), with its output in
  `.scratch/temp/logs/<command>/`, the newest 20 kept, and the terminal shows
  only what the command reports and the log's path. A logged command prints
  its messages for the terminal through `reporter` from `logged-runs`, not
  through `console`, so that they reach the terminal in a logged run. Build
  the program with `withLoggedRuns(program, loggedCommands, { full: true })`
  to give each logged command a `--full` flag, which shows the whole output
  on the terminal too, and `runParsed` passes its value on.

## Rules

- Read `docs/conventions/shared/` before changing code, tests or docs. It is
  written for the libraries. In the tools, Bun's test runner replaces Vitest,
  and tests sit in `test/`, one `<module>.test.ts` per module at the same
  path as under `src/`, not in `test/unit/`. The tools are one Bun program,
  checked by one `tsconfig.json` with Bun's types, so the code style's "Where
  the code runs" does not apply.
- Only `src/dev.ts` reads process state: the arguments, the environment, the
  working folder, the system's temporary folder, the processor count, the
  script's location, the clock, the channel to a parent `bin/dev`, the stop
  signals and the exit event, and ending the process. It passes them down in
  `runDev`'s input: the main checkout, found through Git, as `mainCheckout`,
  and the owner folder derived from it as `ownerFolder`, the temporary
  folder as `temporaryFolder`, the processor count as `processors`, the
  clock and the channel as `now` and `sendToParent`, the signals and the
  exit event as `events`, and ending the process as `exit`.
  `ignoringInterrupts` from `bootstrap` takes `input.events`.
- `runDev` builds the project's effects, such as running programs. Policy is
  pure: it takes values and returns values, and receives its effects as
  functions.
- Run programs with the bootstrap's runners, not `Bun.spawn`, so that a
  missing program gives a problem and status 127 instead of a thrown error.
  `runInherited` uses the terminal's input and output and gives
  `InheritedEnd`. `runCaptured(step, environment)` and
  `runPiped(step, environment, input)` give `CapturedEnd`: the exit code,
  the output and the errors, or the problem of a program that could not start.
  The ended form of both ends also holds the program's problem, such as
  `exit status 2` or `ended by SIGTERM`, or undefined when it succeeded, so
  report that rather than wording the exit code again.
  `runToFile(step, environment, file)` writes the output and the errors to
  the file, which it replaces, with the problem there when the program could
  not start, and gives `InheritedEnd`. It throws when it cannot open the
  file. `startProgram` is the base for other needs. A runner built on it
  makes its ended form with `endedEnd(status, signal)`, from the child's exit
  status and `signalCode`, and its not-started form with
  `notStartedEnd(end)`, from the `NotStarted` that `startProgram` gives,
  rather than by hand.
- `parseWorktreeList` from `bootstrap` parses the output of
  `git worktree list --porcelain -z` into `Worktree`s, the main worktree
  first. The project runs Git itself, with `--porcelain -z`, so that a path
  or a lock reason with a newline parses and a lock reason is not quoted.
- Import modules without `.ts` extensions. Oxlint checks this.
- When the project runs Oxlint or oxfmt from its root, leave `tools/` out of
  those runs. The owned `.oxlintrc.json` is type-aware, and an Oxlint run from
  the root fails on a type-aware configuration nested in `tools/`. A root
  oxfmt run leaves `tools/` out so that only the owned `.oxfmtrc.json` formats
  it.
  `bin/dev verify` lints and formats `tools/` with the owned configurations.
- Pin dependencies exactly. `bunfig.toml` adds exact versions and admits only
  versions at least three days old. Commit `bun.lock`.
- Link a `@mrzli-jslib/*` library as
  `"@mrzli-jslib/<name>": "link:.links/mrzli-jslib/<name>"`. The bootstrap
  exports `linksFolder` and `libraryLink(name)`, which returns that link form,
  so project code names the folder and the form through them, not by hand or
  by importing `./bootstrap/links`. Never link the whole owner folder, because
  it holds the libraries, and a walk that follows symbolic links would never
  end.
- `bun test` needs `--conditions=@mrzli-jslib/source`, as the `test` script
  passes it.

## Testing a change

- Run a changed command through `bin/dev`, and check its forwarded words,
  exit codes and failure paths.
- Test reading through `bin/dev` too: `--help`, an unknown option, an option
  given twice, and passed-on words. Usage errors exit 2.
- Run `bin/dev verify` before every commit.
