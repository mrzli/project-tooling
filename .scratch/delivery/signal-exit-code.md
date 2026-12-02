# Queue: the exit code of a process that a signal ended

From the coordinating session's message of 2026-12-03, relaying trading-app's two
hand-written copies (`tools/src/xvfb.ts:136`, `tools/src/tooling.ts:799`).

## 1. `signalExitCode` in `bootstrap/program-end.ts`

- Status: integrated
- Commits: 633d603, afc1bcf, 35d0bb4, 4c8efb0
- Times: implementer 1m16s; about 8 minutes from start to integration
- Measurements: Haiku, no restarts or takeovers; Opus review: 0 blocking, 0 major, 1 minor (NaN for a signal name Linux lacks, as before in programEnd; left), 2 nits (one fixed as suggested in 35d0bb4, one left); first verify passed
- Depends on: none
- Model: Haiku (contained: one pure function in one module and its use there); review
  on Opus.
- Footprint: `template/tools/src/bootstrap/{program-end,index}.ts`,
  `template/tools/test/bootstrap/program-end.test.ts`, their synced copies in `tools/`,
  `tools/project-tooling.json`.

Decision:

- `signalExitCode(signal: NodeJS.Signals | number): number` in
  `bootstrap/program-end.ts`: `signalBase` (128) plus the signal's number, the number
  of a name from `constants.signals` of `node:os`, as a shell gives a process that a
  signal ended. Comment along those lines.
- `programEnd` uses it for its status, so the 128 + number rule lives in one place;
  `signalBase` stays private.
- Export it from `bootstrap/index.ts`. Tests: a name (`SIGTERM` gives 143), a number
  (9 gives 137), and `programEnd`'s statuses unchanged.
- Commit the template, then `bin/dev sync .` (its own commit).
