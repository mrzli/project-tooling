# Queue: the rest of the process state in DevInput

From trading-app's handoff of 2026-12-02
(`/tmp/handoff-project-tooling-from-trading-app-process-state-in-devinput.md`). The owner
agreed on 2026-12-02 to the processor count, process events in place of the
`ignoringInterrupts` field, ending the process, and `writeOut` with `writeErr`.

## 1. Processors, process events, exit and raw output in `DevInput`

- Status: integrated
- Commits: 7c94d93, 2556775, 90bdfda, e6f8230, 1283a50, 9362c94
- Times: implementer 2m06s, fixes 2m44s; about 15 minutes from start to integration
- Measurements: Sonnet, no restarts or takeovers; Opus review: 0 blocking, 0 major, 1 minor, 1 nit, fixed in one round on Sonnet; first full verify passed (the sync commit alone fails the type check until the own code follows)
- Depends on: none
- Model: Sonnet (one interface change carried through the template, its starting files,
  its tests and this repository's own tools, with type-level judgment); review on Opus.
- Footprint: `template/tools/src/bootstrap/{dev-input,interrupts,index}.ts`,
  `template/tools/src/dev.ts`, `template/tools/AGENTS.md`,
  `template/tools/test/bootstrap/interrupts.test.ts`, the starting
  `template/tools/src/run-dev.ts` and `template/tools/test/run-dev.test.ts`, their synced
  copies in `tools/`, `tools/src/run-dev.ts`, `tools/test/run-dev.test.ts`,
  `tools/project-tooling.json`, and any other test that builds a `DevOutput` or `DevInput`.

Decision:

- **Processors.** `DevInput` gets `readonly processors: number`, which `dev.ts` fills
  once from `availableParallelism()` of `node:os`. Comment along the lines of: the number
  of processors this process may use, such as for how many jobs run at once.
- **Process events.** In `bootstrap/dev-input.ts` (types only), define
  `type StopSignal = 'SIGINT' | 'SIGTERM' | 'SIGHUP'` and an interface `ProcessEvents`
  with readonly `on` and `off`, each `(event: StopSignal | 'exit', listener: () => void)
  => unknown`, in the style of today's `InterruptEvents`, documented as Node's process
  events. `DevInput` gets `readonly events: ProcessEvents` (comment: the stop signals and
  the process's exit, for cleaning up) and loses the `ignoringInterrupts` field.
  `InterruptEvents` is removed: `ignoringInterrupts(events, action)` in
  `bootstrap/interrupts.ts` takes `ProcessEvents` and stays exported from
  `bootstrap/index.ts`, which also exports the types `ProcessEvents` and `StopSignal`.
  `dev.ts` passes `events: process` and keeps calling `ignoringInterrupts(process, …)` for
  the restart. Projects call `ignoringInterrupts(input.events, action)`.
- **Exit.** `DevInput` gets `readonly exit: (code: number) => never`, which `dev.ts` fills
  with `(code) => process.exit(code)`. Comment: ends the process with the exit code at
  once, such as from a stop signal's listener after cleaning up; code that returns
  normally returns its exit code from `runDev` instead.
- **Raw output.** `DevOutput.write` is renamed `writeOut`, and `writeErr` is added. Both
  take `Uint8Array | string` and write it as it is, without a newline, to the standard
  output and the standard error. `out` and `err` stay as they are. `dev.ts` writes with
  `process.stdout.write(chunk)` and `process.stderr.write(chunk)`. Update every caller:
  the starting `run-dev.ts` (the completion) and `run-dev.test.ts`, and this repository's
  own `tools/src/run-dev.ts` (its `DevEffects`' `write` becomes `writeOut` too) and tests.
- **The rule.** The owned `template/tools/AGENTS.md` rule "Only `src/dev.ts` reads process
  state" names the processor count, the stop signals and the exit event, and ending the
  process, with the field names `processors`, `events` and `exit`, and says that
  `ignoringInterrupts` from `bootstrap` takes `input.events`.
- **Tests.** Update `test/bootstrap/interrupts.test.ts` to the new type. In the `DevInput`
  that tests build, add `processors: 1`, `events` as a fake whose `on` and `off` do
  nothing, and `exit` that throws. Add no test-only code to the code under test.
- Commit the template first, then `bin/dev sync .` (its own commit), then this
  repository's own code, as `AGENTS.md` says.
