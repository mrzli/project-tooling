# Queue: a program's problem in the runners' ended results

From `.meta`'s handoff "keep a signal's name in the runners' results",
2026-12-04. Base: `master` at `8cdde5d`.

## 1. Ended results carry programEnd's problem

- **Decision:**
  - `InheritedEndEnded` and `CapturedEndEnded` (`template/tools/src/bootstrap/steps.ts`)
    get a required `problem: string | undefined`, `programEnd`'s problem:
    undefined for status 0, `exit status N`, or `ended by SIGTERM`. They keep
    `exitCode`. `runInherited` (`effects.ts`) and `runCaptured`, `runPiped`
    and `runToFile` (`runners.ts`) fill it from the one `programEnd` call.
  - `exitCodeOf` keeps its behavior.
  - Tests: a program a signal ends gives `ended by SIGTERM` and 143 for each
    runner; `runCaptured` runs the program in the environment it is given.
  - Update the comments and `template/tools/AGENTS.md` where they describe
    the results.
- **Effect on projects:** code that builds an ended result by hand
  (trading-app `tools/src/tooling.ts` and its test, trading-lab
  `tools/src/effects.ts` and its tests, `.meta`'s `run-dev` and `libs`
  tests) must add `problem`; tell them through handoffs.
- **Model:** a fork of the main session (small, settled).
- **Footprint:** `template/tools/src/bootstrap/{steps,effects,runners}.ts`,
  their tests, `template/tools/AGENTS.md`, this repository's own fakes; then
  `bin/dev sync .`.
- **Depends on:** nothing.
- **Status:** integrated (master 6cd316a, pushed). Commits 8a0e025
  (template), 6cd316a (sync); a helper `endedEnd` builds the ended result.
- **Times:** started and integrated 2026-12-04; fork about 1.7 minutes.
- **Measurements:** fork on the session's model; Opus review found no
  blocking, major or minor, 2 nits left; the first two syncs failed on
  format and lint.
