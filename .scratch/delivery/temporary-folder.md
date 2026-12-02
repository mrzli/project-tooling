# Queue: the system's temporary folder in DevInput

From the handoff of .meta of 2026-12-02 (`/tmp/handoff-project-tooling-from-.meta-temporary-folder.md`).

## 1. `temporaryFolder` in `DevInput`

- Status: integrated
- Commits: f949aa2, 92725e9, 73f48b3
- Times: implementer 1m51s; integrated the same session, about 5 minutes from start
- Measurements: Haiku, no restarts or takeovers; its Opus review found nothing; first verify failed at the type check (own run-dev test lacked the field), then passed
- Depends on: none
- Model: Haiku (contained change across a few files, no open design question); review on Opus.
- Footprint: `template/tools/src/bootstrap/dev-input.ts`, `template/tools/src/dev.ts`,
  `template/tools/AGENTS.md`, `template/tools/test/run-dev.test.ts`, their synced copies in
  `tools/`, `tools/src/effects.ts`, `tools/src/run-dev.ts`, `tools/test/run-dev.test.ts`,
  `tools/project-tooling.json`, and any test of `makeTemporaryFolder` or `withScratchFolder`.

Decision:

- Add `readonly temporaryFolder: string;` to `DevInput` in
  `template/tools/src/bootstrap/dev-input.ts`, after `workingFolder`, with the comment
  `// The system's folder for temporary files: TMPDIR, or the system's default.`
- `template/tools/src/dev.ts` imports `tmpdir` from `node:os`, reads it once at module
  level (`const temporaryFolder = tmpdir();`, beside `workingFolder`) and passes
  `temporaryFolder` to `runDev`.
- `template/tools/AGENTS.md`, rule "Only `src/dev.ts` reads process state": add the
  system's temporary folder to the list, and name it `temporaryFolder` with the others
  passed in `runDev`'s input.
- The starting `template/tools/test/run-dev.test.ts`: add `temporaryFolder: '/tmp'` to the
  `DevInput` it builds.
- Commit the template change, then copy the owned files to this repository's `tools/`
  with `bin/dev sync .` (its own commit, as the repository's `AGENTS.md` says).
- This repository's own tools: `makeTemporaryFolder(folder, prefix)` and
  `withScratchFolder(folder, use)` in `tools/src/effects.ts` take the folder as their
  first parameter and stop importing `tmpdir`. `runDev` in `tools/src/run-dev.ts` binds
  them to `input.temporaryFolder`, so the effect interfaces (`SyncEffects` and the
  others) stay as they are. Add `temporaryFolder` to the `DevInput` in
  `tools/test/run-dev.test.ts`. Update the comments.
- Tests that build their own temporary folders with `tmpdir()` (such as
  `test/bootstrap/effects.test.ts`) stay as they are: tests may read process state.
