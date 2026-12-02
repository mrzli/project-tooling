# Queue: two shared helpers for a program's end

From the coordinating session's handoff of 2026-12-02
(`/tmp/handoff-project-tooling-from-personal-program-end-helpers.md`), relaying
trading-app's request. The owner approved both helpers on 2026-12-02.

## 1. `exitCodeOf` and `signalName` in `bootstrap/program-end.ts`

- Status: integrated
- Commits: 1ab6a7c, 05fb746, bdaeb11
- Times: implementer 2m09s; about 10 minutes from start to integration
- Measurements: Haiku, no restarts or takeovers; Opus review: 1 nit (a parameter named `number`), left; first sync failed the format check on one import, fixed in the template
- Depends on: none
- Model: Haiku (contained: two small pure functions in one module, their use in
  two places, tests); review on Opus.
- Footprint: `template/tools/src/bootstrap/{program-end,index,steps}.ts`,
  `template/tools/src/dev.ts`, `template/tools/test/bootstrap/program-end.test.ts`,
  their synced copies in `tools/`, `tools/project-tooling.json`.

Decision:

- `signalName(signal: number): string` in `bootstrap/program-end.ts`: the name in
  `constants.signals` of `node:os` whose number is `signal`, such as `SIGSEGV` for 11,
  or `signal <number>` when none has it. `constants.signals` is a platform constant,
  not process state; `program-end.ts` already reads it.
- `programEnd` names a signal with it: the problem reads `ended by SIGSEGV` for a
  number or a name Bun reports, and `ended by signal 99` for an unknown number.
  Update the comment in `steps.ts` that quotes "ended by signal SIGTERM".
- `exitCodeOf(end: InheritedEnd, report: (problem: string) => void): number` in
  `bootstrap/program-end.ts`: for `ended`, returns its `exitCode`; for `not-started`,
  calls `report(end.problem)` and returns `end.status`. Comment: the exit code for the
  process from a program run with the terminal's output, as `runInherited` returns its
  end, reporting the problem of one that could not start.
- `restartWith` in `template/tools/src/dev.ts` returns
  `exitCodeOf(end, (problem) => { output.err(\`bin/dev: ${problem}\`); })` in place of
  its switch.
- Export both from `bootstrap/index.ts`. Tests for both in
  `test/bootstrap/program-end.test.ts`.
- Commit the template, then `bin/dev sync .` (its own commit).
