# Design: logged runs in the template (proposal, not yet agreed)

Request: the coordinating session's message of 2026-12-03. The owner decided that
logged runs become owned template code and that each project only declares which of
its commands are logged (none is valid). A shared library for running programs is a
later step.

## The two copies

Read at trading-app `c9d4e6b` and trading-lab `17106ca`, `tools/src/run-log.ts` in each.

| | trading-app | trading-lab |
| --- | --- | --- |
| Which commands | those declaring `fullOption` | the set `LOGGED_COMMANDS` |
| Log name, kept logs, folder | same: start in UTC, copy, branch; 20; `.scratch/temp/logs/<command>/` | same |
| Message to the parent | `{ stream: 'out' \| 'err', text }`, through its own `reporter` | `{ text }`, always to standard output |
| `--full` | shows the whole output too; then no IPC channel | none |
| Child's words | the restart, the command and the words after it | the restart and all the words |
| Stop signals | passes SIGINT, SIGTERM and SIGHUP on to the child | ignores SIGINT only |
| A failed run | "<command> failed with status N; its output is in the log." | the status and the last 20 lines of its standard error |
| Extras | none | parts: `runPart`, `partLog`, `partReport`, `tail` |

## Proposal

- A new owned folder, `template/tools/src/logged-runs/`, listed in `sync.json`'s
  folders, with its tests in `template/tools/test/logged-runs/`. It is separate from
  `bootstrap/`, which is the start-up, and like `bootstrap/` it imports nothing from
  the tools' packages.
- It holds:
  - `loggedRunVariable` (`DEV_LOGGED_RUN`) and `isLoggedRun(environment)`, which is true
    inside a logged run's child.
  - `Report` (`{ stream, text }`) and `reporter(output, sendToParent)`, the child's side:
    messages go to the parent when there is a channel, else to the output.
  - `runLogged(run, input)`, the parent's side. `run` is the command's name and whether
    it is `full`. `input` is the part of `DevInput` it uses (restart, words,
    projectFolder, environment, output, events). It finds the branch, picks the log
    name, starts the child with all of bin/dev's words, writes the log, prints reports
    (or with `full` the whole output), prunes to 20 logs, reports a failure, and
    prints the log's path. It returns the exit status.
  - The pure parts: `logFileName`, `logsToRemove`, `tail`, and the failure message.
- Merged behavior:
  - Messages carry their stream (trading-app's shape).
  - `--full` is supported, added by the template: the project says once whether its
    logged commands offer `--full`, and `withLoggedRuns(program, loggedCommands, { full })`
    in `logged-runs/` returns the program's declaration with a `--full` flag added to
    each listed command (typed, so `Values<>` sees it). Projects never declare `--full`
    per command. This module may import `@mrzli-jslib/cli`'s types, since only
    `run-dev.ts` and `commands.ts` use it, after the install. The cost, which the owner
    accepted: the shared code adds an option to the project's declarations, and a
    project can't offer `--full` on only some of its logged commands.
  - A failure reports the status and the last 20 lines of standard error (trading-lab's).
  - Stop signals: SIGINT is ignored (the terminal already sends it to the child, as in
    trading-lab), and SIGTERM and SIGHUP are passed on to the child (as in trading-app),
    so the child cleans up and bin/dev waits for it.
- The project declares its logged commands as `loggedCommands`, a list of command
  names in the starting `commands.ts` (empty in the template), and the starting
  `run-dev.ts` sends a parsed command that is listed, outside a logged run, to
  `runLogged`. Every project declares them this way, trading-app too, which stops
  deriving its list from the commands that declare `fullOption`: one way to declare a
  logged command, and whether a command is logged stays separate from whether it
  offers `--full`, which the template adds (above).
- Parts stay trading-lab's own, on top of the shared `tail`. Only trading-lab has
  them, and trading-app's verify reports its steps differently. Revisit when a second
  project wants them.

## Effect on the projects

- The sync adds the folder and breaks no project's verify.
- trading-app: deletes `run-log.ts`, its `Report` and `reporter`, and uses the shared ones;
  lists its logged commands in `loggedCommands` instead of deriving them.
- trading-lab: deletes all of `run-log.ts` but the parts, sends `{ stream: 'out', text }`
  through the shared `reporter`, and calls `runLogged` with `full: false`.
- .meta: nothing.
