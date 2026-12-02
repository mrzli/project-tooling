# Queue: a program that wasn't found ends with status 127

Source: the handoff "a program that wasn't found ends with status 127", from
`.meta` (2026-12-02).

## Items

### 1. couldNotStart gives a status as well as the message

- Decision: `couldNotStart(step, error)` in the owned
  `template/tools/src/bootstrap/program-end.ts` returns a `NotStarted`
  (`ProgramEnd` whose `problem` is always a string, in `bootstrap/steps.ts`):
  status 127 when the program was not found, as a shell does, and 1 for any
  other failure to start. The effects find a missing program with Bun's
  documented `Bun.which(argv[0], { PATH, cwd })`, using the step's
  environment's `PATH` and the step's folder, before spawning (`null` means
  not found); `couldNotStart` takes that as a kind, not by reading the
  error, because Bun does not document the error `Bun.spawn` throws. The not-found message
  names the program, such as `could not start bun for install: bun was not
  found`; other failures keep the raw error. Callers take its status where
  they report one: the starting `effects.ts` `runStep`, bootstrap's
  `runInherited` not-started result (and `dev.ts` exits with that status
  instead of 1), and the captured runners keep using only the problem. The
  `ProgramEnd.status` comment says 127 or 1. Tests in
  `program-end.test.ts`. Then `bin/dev sync .` brings this repository's own
  `tools/` in line, including its own starting `effects.ts` by hand (sync
  doesn't touch starting files).
- Model: fork of the main session (contained, the shape settled here).
- Footprint: `template/tools/src/bootstrap/`, `template/tools/src/effects.ts`,
  `template/tools/src/dev.ts`, their tests, the copies under `tools/`,
  `tools/project-tooling.json`.
- Depends on: none.
- Status: integrated.
- Commits: 800b6de, 41bf419, ae513d8, 7af6c2c, 4788bce, 9376e58.
- Times: about 25 min from start to integration; fork 0.8 min (stopped on
  undocumented behavior), then 4.3, 1.5 and 0.4 min; reviews 1.8 and 0.5 min.
- Measurements: fork on the session's model; first stop asked for a
  documented way (Bun.which); Opus review 1 major, 3 minor; follow-up 1
  minor, 3 nits (three applied as suggested); first run of the checks failed
  (types, format).
