# The project's tools

This project's own rules for its tools, beside the general ones in
`../../AGENTS.md`. A rule here may override a general or shared one, with the
reason stated.

## Commands

- `bin/dev verify` runs `git diff --check` on the worktree and the index, the
  format check, lint, the type check and the tests. It stops at the first
  that fails and exits with its status.

## Modules

- `src/commands.ts`: the declaration of the commands.
- `src/run-dev.ts`: `runDev`, which reads the words and runs a command.
- `src/dispatch.ts`: `runParsed`, which runs the command the words name,
  as a logged run for a logged command.
- `src/verify.ts`: the steps of `verify`, and running steps.
- `src/effects.ts`: the real effects that `runDev` passes to the commands.
