# Queue: a program that wasn't found ends with status 127

Source: the handoff "a program that wasn't found ends with status 127", from
`.meta` (2026-12-02).

## Items

### 1. couldNotStart gives a status as well as the message

- Decision: `couldNotStart(step, error)` in the owned
  `template/tools/src/bootstrap/program-end.ts` returns a `NotStarted`
  (`ProgramEnd` whose `problem` is always a string, in `bootstrap/steps.ts`):
  status 127 when the program was not found (error code `ENOENT`), as a
  shell does, and 1 for any other failure to start. The not-found message
  names the program, such as `could not start bun for install: bun was not
  found`; other failures keep the raw error. Callers take its status where
  they report one: the starting `effects.ts` `runStep`, bootstrap's
  `runInherited` not-started result (and `dev.ts` exits with that status
  instead of 1), and the captured runners keep using only the problem. The
  `ProgramEnd.status` comment says 127 or 1. Rely on `code === 'ENOENT'` only
  as Bun's documentation states it; if it doesn't, stop and report. Tests in
  `program-end.test.ts`. Then `bin/dev sync .` brings this repository's own
  `tools/` in line, including its own starting `effects.ts` by hand (sync
  doesn't touch starting files).
- Model: fork of the main session (contained, the shape settled here).
- Footprint: `template/tools/src/bootstrap/`, `template/tools/src/effects.ts`,
  `template/tools/src/dev.ts`, their tests, the copies under `tools/`,
  `tools/project-tooling.json`.
- Depends on: none.
- Status: in progress.
